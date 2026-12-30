import { NextResponse } from "next/server";
import { ammoraLaunchPoolV4Abi } from "@ammora-protocol/sdk";
import { createGiwaPublicClient, GIWA_CHAIN_ID, LIVE_ERC20_ABI } from "../../../../lib/live/giwa";
import { listIndexedLaunches, type IndexedLaunch } from "../../../../lib/live/indexer";
import { reservePrice } from "../../../../lib/live/market";
import { CURVE_STATUS_LABELS, describeCurveStatus } from "../../../../lib/live/trading";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

type Summary = {
  status: string;
  curveStatus: number | null;
  curveStatusLabel: string;
  venue: string;
  tradeable: boolean;
  baseReserve: string | null;
  quoteReserve: string | null;
  migrationQuoteThreshold: string | null;
  spotPrice: string | null;
};

const summaries = new Map<string, { value: Summary; storedAt: number }>();
const SUMMARY_MS = 60_000;
// Curve summaries are read for the newest launches only. Older rows stay listed
// with status INDEXED until the scan budget reaches them.
const SUMMARY_LIMIT = 24;

/**
 * Curve status and reserves for the list.
 *
 * These are plain curve getters (no authentication), sent in small groups so
 * the transport can batch them into a few HTTP requests. Trading itself still
 * needs the token page's full curve authentication.
 */
async function readSummaries(launches: IndexedLaunch[], tokenDecimals: Map<string, number>) {
  const results = new Map<string, Summary>();
  const now = Date.now();
  const queue: IndexedLaunch[] = [];
  for (const launch of launches.slice(0, SUMMARY_LIMIT)) {
    const cached = summaries.get(launch.token.toLowerCase());
    if (cached && now - cached.storedAt < SUMMARY_MS) results.set(launch.token.toLowerCase(), cached.value);
    else queue.push(launch);
  }

  const client = createGiwaPublicClient();
  const groups: IndexedLaunch[][] = [];
  for (let index = 0; index < queue.length; index += 4) groups.push(queue.slice(index, index + 4));

  for (const group of groups) {
    try {
      const reads = await Promise.all(group.map(async (launch) => {
        const [status, baseReserve, quoteReserve, threshold, quoteToken] = await Promise.all([
          client.readContract({ address: launch.curve, abi: ammoraLaunchPoolV4Abi, functionName: "status" }),
          client.readContract({ address: launch.curve, abi: ammoraLaunchPoolV4Abi, functionName: "baseReserve" }),
          client.readContract({ address: launch.curve, abi: ammoraLaunchPoolV4Abi, functionName: "quoteReserve" }),
          client.readContract({ address: launch.curve, abi: ammoraLaunchPoolV4Abi, functionName: "migrationQuoteThreshold" }),
          client.readContract({ address: launch.curve, abi: ammoraLaunchPoolV4Abi, functionName: "quoteToken" }),
        ]);
        return { launch, status, baseReserve, quoteReserve, threshold, quoteToken };
      }));
      const quoteTokens = Array.from(new Set(reads.map((read) => read.quoteToken.toLowerCase())));
      const quoteDecimals = new Map<string, number>();
      await Promise.all(quoteTokens.map(async (quoteToken) => {
        const decimals = await client.readContract({
          address: quoteToken as `0x${string}`,
          abi: LIVE_ERC20_ABI,
          functionName: "decimals",
        });
        quoteDecimals.set(quoteToken, decimals);
      }));

      for (const read of reads) {
        const curveStatus = Number(read.status);
        const label = CURVE_STATUS_LABELS[curveStatus] ?? "Unknown";
        const state = describeCurveStatus(curveStatus, "0x0000000000000000000000000000000000000000");
        const decimals = tokenDecimals.get(read.launch.token.toLowerCase()) ?? 18;
        const price = reservePrice(read.baseReserve, read.quoteReserve, decimals, quoteDecimals.get(read.quoteToken.toLowerCase()) ?? 18);
        const value: Summary = {
          status: state.tradeable ? "ACTIVE" : label.toUpperCase().replace(/\s+/g, "_"),
          curveStatus,
          curveStatusLabel: label,
          venue: state.venue,
          tradeable: state.tradeable,
          baseReserve: read.baseReserve.toString(),
          quoteReserve: read.quoteReserve.toString(),
          migrationQuoteThreshold: read.threshold.toString(),
          spotPrice: price > 0 ? price.toString() : null,
        };
        summaries.set(read.launch.token.toLowerCase(), { value, storedAt: Date.now() });
        results.set(read.launch.token.toLowerCase(), value);
      }
    } catch (error) {
      console.warn("Launch curve summary read failed", {
        curves: group.map((launch) => launch.curve),
        message: error instanceof Error ? error.message.slice(0, 200) : "unknown",
      });
    }
  }
  return results;
}

export async function GET() {
  try {
    const { items, coverage, head } = await listIndexedLaunches();
    const client = createGiwaPublicClient();
    const chainId = await client.getChainId();
    if (chainId !== GIWA_CHAIN_ID) {
      throw new Error(`GIWA RPC chain mismatch: expected ${GIWA_CHAIN_ID}, received ${chainId}.`);
    }

    // GIWA Sepolia has no multicall3 deployment, so each token is read directly.
    const metadata = new Map<string, { name: string | null; symbol: string | null; decimals: number | null }>();
    const queue = [...items];
    await Promise.all(Array.from({ length: 3 }, async () => {
      while (queue.length > 0) {
        const item = queue.shift();
        if (!item) return;
        try {
          const [name, symbol, decimals] = await Promise.all([
            client.readContract({ address: item.token, abi: LIVE_ERC20_ABI, functionName: "name" }),
            client.readContract({ address: item.token, abi: LIVE_ERC20_ABI, functionName: "symbol" }),
            client.readContract({ address: item.token, abi: LIVE_ERC20_ABI, functionName: "decimals" }),
          ]);
          metadata.set(item.token.toLowerCase(), { name, symbol, decimals });
        } catch {
          metadata.set(item.token.toLowerCase(), { name: null, symbol: null, decimals: null });
        }
      }
    }));
    const decimalsByToken = new Map<string, number>();
    for (const [token, meta] of metadata.entries()) {
      if (meta.decimals !== null) decimalsByToken.set(token, meta.decimals);
    }
    const summariesByToken = await readSummaries(items, decimalsByToken);

    const rows = items.map((item) => {
      const meta = metadata.get(item.token.toLowerCase());
      const summary = summariesByToken.get(item.token.toLowerCase());
      return {
        address: item.token,
        curveAddress: item.curve,
        creatorAddress: item.creator,
        protocolVersion: item.protocolVersion,
        configId: item.configId,
        status: summary?.status ?? "INDEXED",
        createdBlock: item.blockNumber,
        createdTxHash: item.transactionHash,
        canonicalPool: null,
        name: meta?.name ?? null,
        symbol: meta?.symbol ?? null,
        decimals: meta?.decimals ?? null,
        metadataURI: item.metadataURI,
        // Verified = factory indexed this launch, token metadata read, and the curve getter summary read succeeded.
        verified: Boolean(meta?.name && meta?.symbol && meta?.decimals !== null && summary),
        curveStatus: summary?.curveStatus ?? null,
        curveStatusLabel: summary?.curveStatusLabel ?? "Not read",
        venue: summary?.venue ?? null,
        tradeable: summary?.tradeable ?? false,
        spotPrice: summary?.spotPrice ?? null,
        baseReserve: summary?.baseReserve ?? null,
        quoteReserve: summary?.quoteReserve ?? null,
        migrationQuoteThreshold: summary?.migrationQuoteThreshold ?? null,
      };
    });

    return NextResponse.json({
      status: "ready",
      mode: "LIVE",
      chainId,
      blockNumber: head,
      verifiedNote: "Verified means the factory index, token metadata and curve getters all read on GIWA Sepolia. It is not an audit.",
      source: "GIWA Sepolia launch-factory logs",
      items: rows,
      nextCursor: null,
      coverage,
      executionNote: coverage.complete
        ? "Every launch factory event was scanned from the deploy block to the head block."
        : `The log scan has covered blocks ${coverage.fromBlock}–${coverage.toBlock}. Older launches appear as the backfill advances.`,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown launch index error";
    console.error("GIWA launch factory index read failed", { message });
    return NextResponse.json({
      status: "blocked",
      mode: "LIVE",
      chainId: GIWA_CHAIN_ID,
      reason: "The GIWA Sepolia launch factory could not be read. No sample records were substituted.",
      error: message,
    }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
