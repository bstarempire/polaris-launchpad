import { NextResponse } from "next/server";
import {
  buildCreateAmmoraV4Launch,
  getAmmoraV4ConfigAtBlock,
  parseAmmoraV4LaunchCreatedReceipt,
  giwaSepoliaPermissionless,
} from "@ammora-protocol/sdk";
import { formatUnits, getAddress, isAddress, type Address, type Hex } from "viem";
import { prisma } from "../../../../lib/db/prisma";
import { resolveLiveStandardConfig } from "../../../../lib/live/standard-config";
import {
  createGiwaPublicClient,
  GIWA_CHAIN_ID,
  GIWA_CONFIG_REGISTRY,
  GIWA_LAUNCH_FACTORY,
} from "../../../../lib/live/giwa";
import { jsonResponse, jsonText } from "../../../../lib/live/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Receipt waiting is the slow part. Leave room for the RPC to answer.
export const maxDuration = 60;

const targetRaw = BigInt("6500000000000000000");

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



/**
 * Real network numbers for the review screen: the pool creation fee comes from
 * the verified Standard Config and the gas price comes from the GIWA Sepolia RPC.
 * Gas used is left to the wallet simulation; this route invents no gas limit.
 */
export async function GET() {
  try {
    const client = createGiwaPublicClient();
    if (await client.getChainId() !== GIWA_CHAIN_ID) {
      throw new Error("GIWA RPC chain ID mismatch.");
    }
    const [standard, gasPrice] = await Promise.all([
      resolveLiveStandardConfig(client),
      client.getGasPrice(),
    ]);
    const fee = standard.snapshot.config.poolCreationFee;
    return NextResponse.json({
      status: "ready",
      chainId: GIWA_CHAIN_ID,
      configId: standard.snapshot.configId.toString(),
      configSource: standard.source,
      poolCreationFee: fee.toString(),
      poolCreationFeeFormatted: formatUnits(fee, 18),
      gasPrice: gasPrice.toString(),
      gasPriceGwei: Number(formatUnits(gasPrice, 9)).toFixed(4),
      note: "Pool creation fee comes from the verified Standard Config. Gas price is the current GIWA Sepolia RPC value. The wallet sets the final gas cost before you sign.",
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({
      status: "blocked",
      chainId: GIWA_CHAIN_ID,
      reason: "Fee and gas data could not be read from GIWA Sepolia.",
      error: error instanceof Error ? error.message : "Unknown read error",
    }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}

export async function POST(request: Request) {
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

      const standard = await resolveLiveStandardConfig(client);
      const { snapshot } = standard;
      const configId = snapshot.configId;
      const configIdValue = configId.toString();
      if (
        configId === BigInt(6) ||
        !snapshot.enabled ||
        snapshot.config.quoteToken.toLowerCase() !== giwaSepoliaPermissionless.contracts.tokens.wrappedNative.toLowerCase() ||
        snapshot.config.migrationQuoteThreshold !== targetRaw
      ) {
        throw new Error("The directly read Standard Config is disabled or does not match the verified 6.5 WETH policy.");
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
        configSource: standard.source,
        configTransactionHash: standard.transactionHash,
        configBlockNumber: standard.blockNumber.toString(),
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
    const configId = BigInt(body.configId);
    if (configId === BigInt(6)) throw new Error("Config #6 is quarantined and cannot be used for creation.");
    const configSnapshot = await getAmmoraV4ConfigAtBlock(
      client,
      GIWA_CONFIG_REGISTRY,
      configId,
      await client.getBlockNumber(),
    );
    if (
      launch.creator.toLowerCase() !== creator.toLowerCase() ||
      launch.configId.toString() !== body.configId ||
      launch.configHash.toLowerCase() !== body.configHash.toLowerCase() ||
      launch.metadataURI !== body.metadataURI ||
      launch.protocolVersion !== 4 ||
      !configSnapshot.enabled ||
      configSnapshot.configId === BigInt(6) ||
      configSnapshot.configHash.toLowerCase() !== body.configHash.toLowerCase() ||
      configSnapshot.config.quoteToken.toLowerCase() !== giwaSepoliaPermissionless.contracts.tokens.wrappedNative.toLowerCase() ||
      configSnapshot.config.migrationQuoteThreshold !== targetRaw
    ) {
      throw new Error("LaunchCreated receipt does not match the reviewed wallet, Config, and metadata.");
    }

    if (!process.env.DATABASE_URL?.trim()) {
      return serverUnavailable("Launch confirmed on-chain, but Supabase PostgreSQL is required to persist its receipt.", 503);
    }

    // Receipt and event values hold BigInt. Convert them once, here, so the
    // database and the JSON answer never receive a raw BigInt.
    const receiptRecord = {
      blockNumber: receipt.blockNumber.toString(),
      token: launch.token,
      curve: launch.curve,
      creator: launch.creator,
      configId: launch.configId.toString(),
      configHash: launch.configHash,
      metadataURI: launch.metadataURI,
      protocolVersion: launch.protocolVersion,
    };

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
        receipt: JSON.parse(jsonText(receiptRecord)),
        settledAt: new Date(),
      },
      update: {
        status: "confirmed",
        receipt: JSON.parse(jsonText(receiptRecord)),
        settledAt: new Date(),
      },
    });

    return jsonResponse({
      status: "ready",
      chainId: GIWA_CHAIN_ID,
      ...receiptRecord,
      transactionHash: receipt.transactionHash,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("GIWA live launch creation failed or did not reconcile", error);
    return serverUnavailable(
      error instanceof Error ? error.message : "Could not prepare or reconcile the live launch.",
      502,
    );
  }
}
