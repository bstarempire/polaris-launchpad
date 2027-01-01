import { AmmoraV4LaunchCurveClient, getAmmoraV4ConfigAtBlock } from "@ammora-protocol/sdk";
import { getAddress, type Address, type Hash } from "viem";
import { createGiwaPublicClient, GIWA_CHAIN_ID, GIWA_DEPLOYMENTS } from "./giwa";
import { CURVE_SWAP_EVENT, LOG_WINDOW } from "./indexer";

/**
 * Curve market-data layer.
 *
 * Every number here comes from a GIWA Sepolia read: the V4 curve state, the
 * curve `Swap` logs, or the Config snapshot. Nothing is estimated or simulated
 * with random data.
 */

export type CurveStatus = 1 | 2 | 3;

export type CurveSnapshot = {
  state: Awaited<ReturnType<AmmoraV4LaunchCurveClient["getState"]>>;
  config: Awaited<ReturnType<typeof getAmmoraV4ConfigAtBlock>>;
  deployment: (typeof GIWA_DEPLOYMENTS)[number];
  client: AmmoraV4LaunchCurveClient;
};

/**
 * Authenticate a curve against each supported GIWA V4 deployment.
 * The base token, Config ID, Config hash and quote token must all agree.
 */
export async function authenticateCurve(curve: Address, baseToken: Address): Promise<CurveSnapshot> {
  const publicClient = createGiwaPublicClient();
  const chainId = await publicClient.getChainId();
  if (chainId !== GIWA_CHAIN_ID) {
    throw new Error(`GIWA RPC chain mismatch: expected ${GIWA_CHAIN_ID}, received ${chainId}.`);
  }
  const errors: string[] = [];
  for (const deployment of GIWA_DEPLOYMENTS) {
    try {
      const client = new AmmoraV4LaunchCurveClient(publicClient, curve, {
        launchFactory: deployment.factory,
        feePolicy: deployment.feePolicy,
      });
      const state = await client.getState();
      if (state.baseToken.toLowerCase() !== baseToken.toLowerCase()) {
        throw new Error("Curve base token does not match the requested token.");
      }
      const config = await getAmmoraV4ConfigAtBlock(
        publicClient,
        deployment.configRegistry,
        state.configId,
        state.asOfBlock,
      );
      if (config.config.quoteToken.toLowerCase() !== state.quoteToken.toLowerCase()) {
        throw new Error("Config quote token does not match the curve quote token.");
      }
      if (config.config.tokenDecimals !== undefined && state.status === undefined) {
        throw new Error("Curve state is incomplete.");
      }
      return { state, config, deployment, client };
    } catch (error) {
      errors.push(error instanceof Error ? error.message : "Unknown curve verification error");
    }
  }
  throw new Error(`No supported GIWA V4 deployment authenticated this curve: ${errors.join(" | ")}`);
}

export type IndexedTrade = {
  isBuy: boolean;
  baseAmount: string;
  quoteAmount: string;
  feeAmount: string;
  blockNumber: string;
  blockTimestamp: string | null;
  transactionHash: Hash;
  logIndex: number;
  traderAddress: Address;
};

type BlockTime = { timestamp: bigint | null; storedAt: number };
const blockTimes = new Map<string, BlockTime>();
const BLOCK_TIME_TTL_MS = 10 * 60_000;

/** Read many block timestamps in one batched round trip instead of one call per trade. */
async function readBlockTimes(blockNumbers: bigint[]): Promise<Map<bigint, bigint | null>> {
  const result = new Map<bigint, bigint | null>();
  const missing: bigint[] = [];
  const now = Date.now();
  for (const blockNumber of new Set(blockNumbers)) {
    const cached = blockTimes.get(blockNumber.toString());
    if (cached && now - cached.storedAt < BLOCK_TIME_TTL_MS) result.set(blockNumber, cached.timestamp);
    else missing.push(blockNumber);
  }
  if (missing.length > 0) {
    const client = createGiwaPublicClient();
    await Promise.all(missing.map(async (blockNumber) => {
      try {
        const block = await client.getBlock({ blockNumber });
        blockTimes.set(blockNumber.toString(), { timestamp: block.timestamp, storedAt: Date.now() });
        result.set(blockNumber, block.timestamp);
      } catch {
        result.set(blockNumber, null);
      }
    }));
  }
  return result;
}

/**
 * Read the curve `Swap` logs forward from the launch block in RPC-sized windows.
 * Trades cluster near the launch, so a forward scan finds them inside a small
 * RPC budget. `windows` bounds the cost of one request and `complete` says
 * whether the scan reached the head block.
 */
type CurveTradeRead = { trades: IndexedTrade[]; coveredFromBlock: string; coveredToBlock: string; complete: boolean };
const tradeReads = new Map<string, { value: CurveTradeRead; storedAt: number }>();
const TRADE_READ_TTL_MS = 8_000;

export async function readCurveTrades(
  curve: Address,
  launchBlock: bigint,
  windows = 3,
): Promise<CurveTradeRead> {
  if (launchBlock === null || launchBlock === undefined) {
    throw new Error("A launch block is required to read curve trades.");
  }
  const cacheKey = `${curve.toLowerCase()}:${launchBlock.toString()}:${windows}`;
  const cached = tradeReads.get(cacheKey);
  if (cached && Date.now() - cached.storedAt < TRADE_READ_TTL_MS) return cached.value;

  const client = createGiwaPublicClient();
  const head = await client.getBlockNumber();
  const ranges: { from: bigint; to: bigint }[] = [];
  let from = launchBlock;
  let coveredTo = launchBlock > BigInt(0) ? launchBlock - BigInt(1) : BigInt(0);
  for (let index = 0; index < windows && from <= head; index += 1) {
    const to = from + LOG_WINDOW - BigInt(1) > head ? head : from + LOG_WINDOW - BigInt(1);
    ranges.push({ from, to });
    coveredTo = to;
    from = to + BigInt(1);
  }

  // The transport batches these log reads into one HTTP request.
  const windowLogs = await Promise.all(ranges.map((range) => client.getLogs({
    address: curve,
    fromBlock: range.from,
    toBlock: range.to,
    event: CURVE_SWAP_EVENT,
  })));
  const collected: { blockNumber: bigint | null; transactionHash: Hash | null; logIndex: number | null; args: unknown }[] = [];
  for (const logs of windowLogs) {
    for (const log of logs) {
      collected.push(log as unknown as (typeof collected)[number]);
    }
  }

  const sorted = [...collected].sort((left, right) => {
    const diff = (right.blockNumber ?? BigInt(0)) - (left.blockNumber ?? BigInt(0));
    if (diff !== BigInt(0)) return diff > BigInt(0) ? 1 : -1;
    return (right.logIndex ?? 0) - (left.logIndex ?? 0);
  });

  const blockNumbers = sorted
    .map((log) => log.blockNumber)
    .filter((blockNumber): blockNumber is bigint => blockNumber !== null);
  const timestamps = await readBlockTimes(blockNumbers);

  const trades: IndexedTrade[] = [];
  for (const log of sorted) {
    if (log.blockNumber === null || log.transactionHash === null) continue;
    const args = log.args as unknown as {
      trader: Address;
      baseForQuote: boolean;
      amountIn: bigint;
      amountOut: bigint;
      fee: bigint;
      recipient: Address;
    };
    const isBuy = !args.baseForQuote;
    const timestamp = timestamps.get(log.blockNumber) ?? null;
    trades.push({
      isBuy,
      baseAmount: (isBuy ? args.amountOut : args.amountIn).toString(),
      quoteAmount: (isBuy ? args.amountIn : args.amountOut).toString(),
      feeAmount: args.fee.toString(),
      blockNumber: log.blockNumber.toString(),
      blockTimestamp: timestamp === null ? null : timestamp.toString(),
      transactionHash: log.transactionHash,
      logIndex: log.logIndex ?? 0,
      traderAddress: getAddress(args.trader.toLowerCase()),
    });
  }

  const value: CurveTradeRead = {
    trades,
    coveredFromBlock: launchBlock.toString(),
    coveredToBlock: coveredTo.toString(),
    complete: coveredTo >= head,
  };
  tradeReads.set(cacheKey, { value, storedAt: Date.now() });
  if (tradeReads.size > 200) {
    const oldest = tradeReads.keys().next().value;
    if (oldest) tradeReads.delete(oldest);
  }
  return value;
}

export type CandleInterval = "1m" | "5m" | "15m" | "1h" | "4h" | "1d" | "24h";

export const CANDLE_SECONDS: Record<CandleInterval, number> = {
  "1m": 60,
  "5m": 300,
  "15m": 900,
  "1h": 3_600,
  "4h": 14_400,
  "1d": 86_400,
  "24h": 86_400,
};

export type Candle = {
  /** Bucket start, Unix seconds. */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volumeQuote: number;
  volumeBase: number;
  trades: number;
};

/**
 * Build OHLCV candles from realized trades only.
 * A candle exists only where at least one trade exists; empty buckets are skipped.
 */
export function buildCandles(
  trades: IndexedTrade[],
  interval: CandleInterval,
  baseDecimals: number,
  quoteDecimals: number,
): { candles: Candle[]; undatedTrades: number } {
  const size = CANDLE_SECONDS[interval];
  const buckets = new Map<number, Candle & { firstIndex: number; lastIndex: number }>();
  let undatedTrades = 0;

  // Oldest first so open/close follow time order.
  const ordered = [...trades].reverse();
  ordered.forEach((trade, index) => {
    if (!trade.blockTimestamp) {
      undatedTrades += 1;
      return;
    }
    const base = Number(trade.baseAmount) / 10 ** baseDecimals;
    const quote = Number(trade.quoteAmount) / 10 ** quoteDecimals;
    if (!Number.isFinite(base) || !Number.isFinite(quote) || base <= 0) return;
    const price = quote / base;
    if (!Number.isFinite(price) || price <= 0) return;
    const bucket = Math.floor(Number(trade.blockTimestamp) / size) * size;
    const existing = buckets.get(bucket);
    if (!existing) {
      buckets.set(bucket, {
        time: bucket,
        open: price,
        high: price,
        low: price,
        close: price,
        volumeQuote: quote,
        volumeBase: base,
        trades: 1,
        firstIndex: index,
        lastIndex: index,
      });
      return;
    }
    existing.high = Math.max(existing.high, price);
    existing.low = Math.min(existing.low, price);
    existing.close = price;
    existing.volumeQuote += quote;
    existing.volumeBase += base;
    existing.trades += 1;
    existing.lastIndex = index;
  });

  const candles = Array.from(buckets.values())
    .sort((left, right) => left.time - right.time)
    .map(({ firstIndex: _first, lastIndex: _last, ...candle }) => candle);
  return { candles, undatedTrades };
}

/** Spot price (quote per base) from the curve reserves. Zero when a reserve is zero. */
export function reservePrice(baseReserve: bigint, quoteReserve: bigint, baseDecimals: number, quoteDecimals: number) {
  if (baseReserve <= BigInt(0) || quoteReserve <= BigInt(0)) return 0;
  const base = Number(baseReserve) / 10 ** baseDecimals;
  const quote = Number(quoteReserve) / 10 ** quoteDecimals;
  return base > 0 ? quote / base : 0;
}
