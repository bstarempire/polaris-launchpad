import { NextResponse } from "next/server";
import {
  getAmmoraV4ConfigAtBlock,
  planCreateAmmoraV4Config,
  parseAmmoraV4ConfigCreatedReceipt,
  giwaSepoliaPermissionless,
} from "@ammora-protocol/sdk";
import { getAddress, isAddress, type Address, type Hex } from "viem";
import { prisma } from "../../../../../lib/db/prisma";
import {
  createGiwaPublicClient,
  GIWA_CHAIN_ID,
  GIWA_CONFIG_REGISTRY,
} from "../../../../../lib/live/giwa";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const sourceConfigId = BigInt(7);
const targetRaw = BigInt("6500000000000000000");
const reviewScope = "live-standard-config";

type RequestBody = {
  action?: "prepare" | "confirm";
  address?: string;
  transactionHash?: string;
  expectedConfigId?: string;
  expectedConfigHash?: string;
  sourceConfigHash?: string;
};

function serialize(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value, (_key, item: unknown) =>
    typeof item === "bigint" ? item.toString() : item,
  )) as unknown;
}

function unavailableDatabase() {
  return NextResponse.json(
    { status: "blocked", error: "Production Config registration requires Supabase PostgreSQL." },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}

export async function GET() {
  if (!process.env.DATABASE_URL?.trim()) return unavailableDatabase();
  try {
    const saved = await prisma.operatorPolicyReview.findFirst({
      where: { chainId: GIWA_CHAIN_ID, scope: reviewScope },
      orderBy: { reviewedAt: "desc" },
    });
    if (!saved) {
      return NextResponse.json({ status: "not-registered" }, { headers: { "Cache-Control": "no-store" } });
    }

    const terms = saved.terms;
    if (!terms || typeof terms !== "object" || Array.isArray(terms)) {
      throw new Error("Stored Config registration terms are malformed.");
    }
    const configIdValue = terms.configId;
    const configHashValue = terms.configHash;
    if (typeof configIdValue !== "string" || typeof configHashValue !== "string") {
      throw new Error("Stored Config registration identity is incomplete.");
    }

    const client = createGiwaPublicClient();
    const [chainId, blockNumber] = await Promise.all([client.getChainId(), client.getBlockNumber()]);
    if (chainId !== GIWA_CHAIN_ID) throw new Error("GIWA RPC chain ID mismatch.");
    const snapshot = await getAmmoraV4ConfigAtBlock(
      client,
      GIWA_CONFIG_REGISTRY,
      BigInt(configIdValue),
      blockNumber,
    );
    if (
      snapshot.configId === BigInt(6) ||
      snapshot.configHash.toLowerCase() !== configHashValue.toLowerCase() ||
      snapshot.config.quoteToken.toLowerCase() !== giwaSepoliaPermissionless.contracts.tokens.wrappedNative.toLowerCase() ||
      snapshot.config.migrationQuoteThreshold !== targetRaw ||
      snapshot.config.partnerRecipient.toLowerCase() !== saved.reviewerAddress.toLowerCase()
    ) {
      throw new Error("Saved Config identity or Standard policy does not match the live registry.");
    }

    return NextResponse.json({
      status: snapshot.enabled ? "ready" : "blocked",
      configId: snapshot.configId.toString(),
      configHash: snapshot.configHash,
      sourceConfigId: sourceConfigId.toString(),
      feeClaimer: saved.reviewerAddress,
      partnerRecipient: snapshot.config.partnerRecipient,
      targetRaw: targetRaw.toString(),
      enabled: snapshot.enabled,
      blockNumber: blockNumber.toString(),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("GIWA Standard Config readiness check failed", error);
    return NextResponse.json({
      status: "blocked",
      error: error instanceof Error ? error.message : "Could not verify the registered Config.",
    }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}

export async function POST(request: Request) {
  if (!process.env.DATABASE_URL?.trim()) return unavailableDatabase();

  let body: RequestBody;
  try {
    body = await request.json() as RequestBody;
  } catch {
    return NextResponse.json({ status: "blocked", error: "Invalid Config registration request." }, { status: 400 });
  }
  if (!body.address || !isAddress(body.address)) {
    return NextResponse.json({ status: "blocked", error: "A connected operator wallet is required." }, { status: 400 });
  }
  const address = getAddress(body.address) as Address;

  try {
    const client = createGiwaPublicClient();
    const chainId = await client.getChainId();
    if (chainId !== GIWA_CHAIN_ID) throw new Error("GIWA RPC chain ID mismatch.");

    if (body.action === "prepare") {
      const blockNumber = await client.getBlockNumber();
      const previous = await prisma.operatorPolicyReview.findFirst({
        where: { chainId: GIWA_CHAIN_ID, scope: reviewScope },
        orderBy: { reviewedAt: "desc" },
      });
      if (previous?.terms && typeof previous.terms === "object" && !Array.isArray(previous.terms)) {
        const previousId = previous.terms.configId;
        const previousHash = previous.terms.configHash;
        if (typeof previousId === "string" && /^\d+$/.test(previousId) && typeof previousHash === "string") {
          const previousSnapshot = await getAmmoraV4ConfigAtBlock(
            client,
            GIWA_CONFIG_REGISTRY,
            BigInt(previousId),
            blockNumber,
          );
          if (
            previousSnapshot.enabled &&
            previousSnapshot.configHash.toLowerCase() === previousHash.toLowerCase() &&
            previousSnapshot.config.migrationQuoteThreshold === targetRaw &&
            previousSnapshot.config.partnerRecipient.toLowerCase() === previous.reviewerAddress.toLowerCase()
          ) {
            throw new Error(`Standard Config #${previousId} is already registered and enabled; refusing to create a duplicate.`);
          }
        }
      }

      const source = await getAmmoraV4ConfigAtBlock(
        client,
        GIWA_CONFIG_REGISTRY,
        sourceConfigId,
        blockNumber,
      );
      if (!source.enabled) throw new Error("Source Config #7 is not enabled on the selected registry.");
      if (
        source.config.quoteToken.toLowerCase() !== giwaSepoliaPermissionless.contracts.tokens.wrappedNative.toLowerCase()
      ) {
        throw new Error("Source Config #7 does not use GIWA WETH.");
      }

      const config = {
        ...source.config,
        migrationQuoteThreshold: targetRaw,
        partnerRecipient: address,
      };
      const plan = await planCreateAmmoraV4Config(
        client,
        GIWA_CONFIG_REGISTRY,
        config,
        source.segments,
        address,
        address,
      );
      if (plan.expectedConfigId === BigInt(6)) throw new Error("Config #6 is quarantined and cannot be registered.");
      return NextResponse.json({
        status: "ready",
        chainId,
        blockNumber: plan.asOfBlock.toString(),
        sourceConfigId: sourceConfigId.toString(),
        sourceConfigHash: source.configHash,
        expectedConfigId: plan.expectedConfigId.toString(),
        expectedConfigHash: plan.simulatedConfigHash,
        feeClaimer: address,
        config: serialize(config),
        segments: serialize(source.segments),
        transaction: plan.transaction,
      }, { headers: { "Cache-Control": "no-store" } });
    }

    if (
      body.action !== "confirm" ||
      !body.transactionHash ||
      !/^0x[0-9a-fA-F]{64}$/.test(body.transactionHash) ||
      !body.expectedConfigId ||
      !/^\d+$/.test(body.expectedConfigId) ||
      !body.expectedConfigHash ||
      !/^0x[0-9a-fA-F]{64}$/.test(body.expectedConfigHash) ||
      !body.sourceConfigHash ||
      !/^0x[0-9a-fA-F]{64}$/.test(body.sourceConfigHash)
    ) {
      return NextResponse.json({ status: "blocked", error: "Config receipt reconciliation details are invalid." }, { status: 400 });
    }

    const receipt = await client.waitForTransactionReceipt({
      hash: body.transactionHash as Hex,
      timeout: 60_000,
    });
    const registration = parseAmmoraV4ConfigCreatedReceipt(receipt, GIWA_CONFIG_REGISTRY);
    if (
      registration.configId.toString() !== body.expectedConfigId ||
      registration.configHash.toLowerCase() !== body.expectedConfigHash.toLowerCase() ||
      registration.owner.toLowerCase() !== address.toLowerCase() ||
      registration.feeClaimer.toLowerCase() !== address.toLowerCase() ||
      registration.quoteToken.toLowerCase() !== giwaSepoliaPermissionless.contracts.tokens.wrappedNative.toLowerCase() ||
      registration.configId === BigInt(6)
    ) {
      throw new Error("Confirmed ConfigCreatedV4 does not match the reviewed wallet, ID, hash, and quote token.");
    }
    const snapshot = await getAmmoraV4ConfigAtBlock(
      client,
      GIWA_CONFIG_REGISTRY,
      registration.configId,
      receipt.blockNumber,
    );
    if (
      snapshot.configHash.toLowerCase() !== registration.configHash.toLowerCase() ||
      snapshot.config.migrationQuoteThreshold !== targetRaw ||
      snapshot.config.partnerRecipient.toLowerCase() !== address.toLowerCase()
    ) {
      throw new Error("Registered Config does not match the reviewed 6.5 WETH Standard terms.");
    }

    try {
      await prisma.operatorPolicyReview.create({
        data: {
          chainId: GIWA_CHAIN_ID,
          reviewerAddress: address,
          scope: reviewScope,
          terms: {
            configId: registration.configId.toString(),
            configHash: registration.configHash,
            sourceConfigId: sourceConfigId.toString(),
            sourceConfigHash: body.sourceConfigHash,
            feeClaimer: registration.feeClaimer,
            quoteToken: registration.quoteToken,
            targetRaw: targetRaw.toString(),
            enabled: snapshot.enabled,
            transactionHash: receipt.transactionHash,
            receiptBlockNumber: receipt.blockNumber.toString(),
          },
        },
      });
    } catch (error) {
      console.error("Confirmed Config could not be saved to Supabase PostgreSQL", error);
      return NextResponse.json({
        status: "registered-unpersisted",
        configId: registration.configId.toString(),
        configHash: registration.configHash,
        transactionHash: receipt.transactionHash,
        error: "The Config transaction is confirmed on-chain, but its identity could not be saved to Supabase. Do not register it again.",
      }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }

    return NextResponse.json({
      status: snapshot.enabled ? "ready" : "registered-disabled",
      configId: registration.configId.toString(),
      configHash: registration.configHash,
      feeClaimer: registration.feeClaimer,
      partnerRecipient: snapshot.config.partnerRecipient,
      targetRaw: targetRaw.toString(),
      enabled: snapshot.enabled,
      transactionHash: receipt.transactionHash,
      blockNumber: receipt.blockNumber.toString(),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("GIWA Standard Config registration failed or did not reconcile", error);
    return NextResponse.json({
      status: "blocked",
      error: error instanceof Error ? error.message : "Could not register or reconcile the Config.",
    }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
