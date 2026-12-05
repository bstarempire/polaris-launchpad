import { NextResponse } from "next/server";
import {
  buildCreateAmmoraV4Launch,
  getAmmoraV4ConfigAtBlock,
  parseAmmoraV4LaunchCreatedReceipt,
  giwaSepoliaPermissionless,
} from "@ammora-protocol/sdk";
import { getAddress, isAddress, type Address, type Hex } from "viem";
import { prisma } from "../../../../lib/db/prisma";
import {
  createGiwaPublicClient,
  GIWA_CHAIN_ID,
  GIWA_CONFIG_REGISTRY,
  GIWA_LAUNCH_FACTORY,
} from "../../../../lib/live/giwa";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const targetRaw = BigInt("6500000000000000000");
const configScope = "live-standard-config";

type RequestBody = {
  action?: "prepare" | "confirm";
  address?: string;
  name?: string;
  symbol?: string;
  metadataURI?: string;
  transactionHash?: string;
  configId?: string;
  configHash?: string;
};

function serverUnavailable(message: string, status = 503) {
  return NextResponse.json(
    { status: "blocked", error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function jsonValue(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) =>
    typeof item === "bigint" ? item.toString() : item,
  );
}

export async function POST(request: Request) {
  if (!process.env.DATABASE_URL?.trim()) {
    return serverUnavailable("Live launch creation requires the registered Config in Supabase PostgreSQL.");
  }

  let body: RequestBody;
  try {
    body = await request.json() as RequestBody;
  } catch {
    return serverUnavailable("Invalid live launch request.", 400);
  }
  if (!body.address || !isAddress(body.address)) {
    return serverUnavailable("A valid connected wallet is required.", 400);
  }
  const creator = getAddress(body.address) as Address;

  try {
    const client = createGiwaPublicClient();
    if (await client.getChainId() !== GIWA_CHAIN_ID) {
      throw new Error("GIWA RPC chain ID mismatch.");
    }

    if (body.action === "prepare") {
      if (
        !body.name?.trim() ||
        body.name.trim().length > 32 ||
        !body.symbol?.trim() ||
        body.symbol.trim().length > 12 ||
        !body.metadataURI?.trim()
      ) {
        return serverUnavailable("Provide a token name (1–32 characters), symbol (1–12 characters), and public metadata URI.", 400);
      }

      const saved = await prisma.operatorPolicyReview.findFirst({
        where: { chainId: GIWA_CHAIN_ID, scope: configScope },
        orderBy: { reviewedAt: "desc" },
      });
      if (!saved) {
        return serverUnavailable("No wallet-registered 6.5 WETH Standard Config is saved. Register it in Operator → Graduation first.", 409);
      }
      if (!saved.terms || typeof saved.terms !== "object" || Array.isArray(saved.terms)) {
        throw new Error("The saved Standard Config record is malformed.");
      }
      const configIdValue = saved.terms.configId;
      const configHashValue = saved.terms.configHash;
      if (
        typeof configIdValue !== "string" ||
        !/^\d+$/.test(configIdValue) ||
        typeof configHashValue !== "string" ||
        !/^0x[0-9a-fA-F]{64}$/.test(configHashValue)
      ) {
        throw new Error("The saved Standard Config identity is incomplete.");
      }
      const configId = BigInt(configIdValue);
      if (configId === BigInt(6)) throw new Error("Config #6 is quarantined and cannot be used for creation.");
      const blockNumber = await client.getBlockNumber();
      const snapshot = await getAmmoraV4ConfigAtBlock(
        client,
        GIWA_CONFIG_REGISTRY,
        configId,
        blockNumber,
      );
      if (
        !snapshot.enabled ||
        snapshot.configHash.toLowerCase() !== configHashValue.toLowerCase() ||
        snapshot.config.quoteToken.toLowerCase() !== giwaSepoliaPermissionless.contracts.tokens.wrappedNative.toLowerCase() ||
        snapshot.config.migrationQuoteThreshold !== targetRaw ||
        snapshot.config.partnerRecipient.toLowerCase() !== saved.reviewerAddress.toLowerCase()
      ) {
        throw new Error("The saved Standard Config is disabled or no longer matches the verified 6.5 WETH policy.");
      }

      const metadataURI = body.metadataURI.trim();
      const transaction = buildCreateAmmoraV4Launch(
        {
          name: body.name.trim(),
          symbol: body.symbol.trim(),
          metadataURI,
          creatorMetadataURI: metadataURI,
          tokenDecimals: snapshot.config.tokenDecimals,
        },
        configId,
        snapshot.config.poolCreationFee,
      );
      await client.call({
        account: creator,
        to: GIWA_LAUNCH_FACTORY,
        data: transaction.data,
        value: transaction.value,
      });

      return NextResponse.json({
        status: "ready",
        chainId: GIWA_CHAIN_ID,
        configId: configIdValue,
        configHash: snapshot.configHash,
        tokenDecimals: snapshot.config.tokenDecimals,
        poolCreationFee: snapshot.config.poolCreationFee.toString(),
        metadataURI,
        transaction: {
          to: GIWA_LAUNCH_FACTORY,
          data: transaction.data,
          value: transaction.value.toString(),
        },
      }, { headers: { "Cache-Control": "no-store" } });
    }

    if (
      body.action !== "confirm" ||
      !body.transactionHash ||
      !/^0x[0-9a-fA-F]{64}$/.test(body.transactionHash) ||
      !body.configId ||
      !/^\d+$/.test(body.configId) ||
      !body.configHash ||
      !/^0x[0-9a-fA-F]{64}$/.test(body.configHash) ||
      !body.name ||
      !body.symbol ||
      !body.metadataURI
    ) {
      return serverUnavailable("Launch receipt reconciliation details are invalid.", 400);
    }

    const hash = body.transactionHash as Hex;
    const receipt = await client.waitForTransactionReceipt({ hash, timeout: 60_000 });
    const launch = parseAmmoraV4LaunchCreatedReceipt(receipt, GIWA_LAUNCH_FACTORY);
    if (
      launch.creator.toLowerCase() !== creator.toLowerCase() ||
      launch.configId.toString() !== body.configId ||
      launch.configHash.toLowerCase() !== body.configHash.toLowerCase() ||
      launch.metadataURI !== body.metadataURI ||
      launch.protocolVersion !== 4
    ) {
      throw new Error("LaunchCreated receipt does not match the reviewed wallet, Config, and metadata.");
    }

    await prisma.transactionJournal.upsert({
      where: {
        chainId_transactionHash: {
          chainId: GIWA_CHAIN_ID,
          transactionHash: hash,
        },
      },
      create: {
        chainId: GIWA_CHAIN_ID,
        transactionHash: hash,
        walletAddress: creator,
        action: "create-launch",
        status: "confirmed",
        request: {
          name: body.name,
          symbol: body.symbol,
          metadataURI: body.metadataURI,
          configId: body.configId,
          configHash: body.configHash,
        },
        receipt: JSON.parse(jsonValue({
          blockNumber: receipt.blockNumber,
          token: launch.token,
          curve: launch.curve,
          creator: launch.creator,
          configId: launch.configId,
          configHash: launch.configHash,
          metadataURI: launch.metadataURI,
        })),
        settledAt: new Date(),
      },
      update: {
        status: "confirmed",
        receipt: JSON.parse(jsonValue({
          blockNumber: receipt.blockNumber,
          token: launch.token,
          curve: launch.curve,
          creator: launch.creator,
          configId: launch.configId,
          configHash: launch.configHash,
          metadataURI: launch.metadataURI,
        })),
        settledAt: new Date(),
      },
    });

    return NextResponse.json({
      status: "ready",
      chainId: GIWA_CHAIN_ID,
      ...launch,
      transactionHash: receipt.transactionHash,
      blockNumber: receipt.blockNumber.toString(),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("GIWA live launch creation failed or did not reconcile", error);
    return serverUnavailable(
      error instanceof Error ? error.message : "Could not prepare or reconcile the live launch.",
      502,
    );
  }
}
