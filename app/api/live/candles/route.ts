import { NextResponse } from "next/server";
import { getAddress, isAddress } from "viem";
import { createGiwaPublicClient, GIWA_CHAIN_ID, LIVE_ERC20_ABI } from "../../../../lib/live/giwa";
import { findContractDeployBlock, findIndexedLaunch, resolveTokenCurve } from "../../../../lib/live/indexer";
import { buildCandles, readCurveTrades, reservePrice, type CandleInterval } from "../../../../lib/live/market";
import { loadCachedMarket } from "../../../../lib/live/trading";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const INTERVALS: CandleInterval[] = ["1m", "5m", "15m", "1h", "4h", "1d", "24h"];

/**
 * OHLCV candles and recent trades for one launch curve.
 * Candles are bucketed from real `Swap` logs only. No candle is generated when
 * no trade exists inside its bucket, and no price is invented.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const tokenText = url.searchParams.get("token");
  const intervalText = (url.searchParams.get("interval") ?? "5m") as CandleInterval;
  const windows = Math.min(Math.max(Number(url.searchParams.get("windows") ?? "3") || 3, 1), 10);

  if (!tokenText || !isAddress(tokenText, { strict: false })) {
    return NextResponse.json({ status: "blocked", reason: "A valid token address is required." }, { status: 400 });
  }
  if (!INTERVALS.includes(intervalText)) {
    return NextResponse.json({ status: "blocked", reason: `Interval must be one of ${INTERVALS.join(", ")}.` }, { status: 400 });
  }

  try {
    const token = getAddress(tokenText.toLowerCase());
    const resolved = await resolveTokenCurve(token);
    if (!resolved) {
      return NextResponse.json({ status: "blocked", reason: "The GIWA launch factory has no curve for this token address." }, { status: 404 });
    }
    const publicClient = createGiwaPublicClient();
    const chainId = await publicClient.getChainId();
    if (chainId !== GIWA_CHAIN_ID) {
      throw new Error(`GIWA RPC chain mismatch: expected ${GIWA_CHAIN_ID}, received ${chainId}.`);
    }

    const { snapshot } = await loadCachedMarket(resolved.curve, token);
    const [baseDecimals, quoteDecimals, quoteSymbol, baseSymbol] = await Promise.all([
      publicClient.readContract({ address: token, abi: LIVE_ERC20_ABI, functionName: "decimals" }),
      publicClient.readContract({ address: snapshot.state.quoteToken, abi: LIVE_ERC20_ABI, functionName: "decimals" }),
      publicClient.readContract({ address: snapshot.state.quoteToken, abi: LIVE_ERC20_ABI, functionName: "symbol" }),
      publicClient.readContract({ address: token, abi: LIVE_ERC20_ABI, functionName: "symbol" }),
    ]);

    const indexed = findIndexedLaunch(token);
    const launchBlock = indexed ? BigInt(indexed.blockNumber) : await findContractDeployBlock(resolved.curve);
    const read = launchBlock === null
      ? { trades: [], coveredFromBlock: "unknown", coveredToBlock: "unknown", complete: false }
      : await readCurveTrades(resolved.curve, launchBlock, windows);
    const { candles, undatedTrades } = buildCandles(read.trades, intervalText, baseDecimals, quoteDecimals);
    const spot = reservePrice(snapshot.state.baseReserve, snapshot.state.quoteReserve, baseDecimals, quoteDecimals);

    return NextResponse.json({
      status: "ready",
      chainId: GIWA_CHAIN_ID,
      token: token,
      curveAddress: resolved.curve,
      symbol: baseSymbol,
      quoteSymbol,
      baseDecimals,
      quoteDecimals,
      interval: intervalText,
      candles,
      trades: read.trades,
      tradeCount: read.trades.length,
      undatedTrades,
      coveredFromBlock: read.coveredFromBlock,
      coveredToBlock: read.coveredToBlock,
      complete: read.complete,
      headBlock: snapshot.state.asOfBlock.toString(),
      spotPrice: spot > 0 ? spot : null,
      emptyReason: read.trades.length === 0
        ? "No Swap event exists on this curve in the scanned block range. Polaris draws no candle instead of a sample one."
        : candles.length === 0
          ? "Trades exist in this range, but their block timestamps could not be read, so no candle is drawn."
          : null,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown candle read error";
    console.error("GIWA candle read failed", { message });
    return NextResponse.json({
      status: "blocked",
      chainId: GIWA_CHAIN_ID,
      reason: "Candles could not be read from the GIWA Sepolia curve. No sample candles were substituted.",
      error: message,
    }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
