import { NextResponse } from "next/server";
import { createGiwaPublicClient, GIWA_CHAIN_ID, LIVE_ERC20_ABI } from "../../../../lib/live/giwa";
import { listIndexedLaunches, type IndexedLaunch } from "../../../../lib/live/indexer";
import { authenticateCurve, reservePrice } from "../../../../lib/live/market";
import { describeTokenState } from "../../../../lib/live/trading";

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
const SUMMARY_MS = 20_000;

/** Read one curve summary per launch, with a small concurrency and a short cache. */
async function readSummaries(launches: IndexedLaunch[]) {
  const results = new Map<string, Summary>();
  const now = Date.now();
  const queue: IndexedLaunch[] = [];
  for (const launch of launches) {
    const cached = summaries.get(launch.token.toLowerCase());
    if (cached && now - cached.storedAt < SUMMARY_MS) results.set(launch.token.toLowerCase(), cached.value);
    else queue.push(launch);
  }

  const client = createGiwaPublicClient();
  const workers = Array.from({ length: 2 }, async () => {
    while (queue.length > 0) {
      const launch = queue.shift();
      if (!launch) return;
      try {
        const snapshot = await authenticateCurve(launch.curve, launch.token);
        const state = describeTokenState(snapshot);
        const quoteDecimals = await client.readContract({
          address: snapshot.state.quoteToken,
          abi: LIVE_ERC20_ABI,
          functionName: "decimals",
        });
        const price = reservePrice(
          snapshot.state.baseReserve,
          snapshot.state.quoteReserve,
          snapshot.config.config.tokenDecimals,
          quoteDecimals,
        );
        const value: Summary = {
          status: state.tradeable ? "ACTIVE" : state.curveStatusLabel.toUpperCase().replace(/\s+/g, "_"),
          curveStatus: state.curveStatus,
          curveStatusLabel: state.curveStatusLabel,
          venue: state.venue,
          tradeable: state.tradeable,
          baseReserve: snapshot.state.baseReserve.toString(),
          quoteReserve: snapshot.state.quoteReserve.toString(),
          migrationQuoteThreshold: snapshot.config.config.migrationQuoteThreshold.toString(),
          spotPrice: price > 0 ? price.toString() : null,
        };
        summaries.set(launch.token.toLowerCase(), { value, storedAt: Date.now() });
        results.set(launch.token.toLowerCase(), value);
      } catch {
        // A failed read leaves the launch listed without market numbers.
      }
    }
  });
  await Promise.all(workers);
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
    const summariesByToken = await readSummaries(items);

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
