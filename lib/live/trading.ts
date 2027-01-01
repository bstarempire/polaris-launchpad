import { AmmoraV4LaunchCurveClient, classifyAmmoraV4ExactInputFill } from "@ammora-protocol/sdk";
import type { Address } from "viem";
import { authenticateCurve, type CurveSnapshot } from "./market";

/**
 * Trading engine.
 *
 * One adapter per venue. A token is read on the venue that actually holds it:
 * a V4 launch curve while the curve trades, and the migrated canonical pool
 * after graduation. The two venues are not merged into one generic swap call.
 */

export type Venue = "bonding-curve" | "graduated-pool";

export type TokenTradingState = {
  venue: Venue;
  curveStatus: number;
  curveStatusLabel: string;
  tradeable: boolean;
  reason: string | null;
  canonicalPool: Address;
};

export const CURVE_STATUS_LABELS: Record<number, string> = {
  1: "Trading",
  2: "Ready to migrate",
  3: "Migrated",
};

/** Classify the venue and the executable state of one authenticated curve. */
export function describeTokenState(snapshot: CurveSnapshot): TokenTradingState {
  return describeCurveStatus(snapshot.state.status, snapshot.state.canonicalPool);
}

/** The same classification from a raw curve status read (used by list views). */
export function describeCurveStatus(status: number, canonicalPool: Address): TokenTradingState {
  const label = CURVE_STATUS_LABELS[status] ?? "Unknown";
  if (status === 3) {
    return {
      venue: "graduated-pool",
      curveStatus: status,
      curveStatusLabel: label,
      tradeable: false,
      reason:
        "This launch has graduated: the curve is closed and liquidity moved to the canonical V4 pool. Pool swaps are not enabled in Polaris yet, so no trade can be sent for this token.",
      canonicalPool,
    };
  }
  if (status === 2) {
    return {
      venue: "bonding-curve",
      curveStatus: status,
      curveStatusLabel: label,
      tradeable: false,
      reason: "The curve reached its migration target. A permissionless migrate() transaction must run before any further trade.",
      canonicalPool,
    };
  }
  if (status === 1) {
    return {
      venue: "bonding-curve",
      curveStatus: status,
      curveStatusLabel: label,
      tradeable: true,
      reason: null,
      canonicalPool,
    };
  }
  return {
    venue: "bonding-curve",
    curveStatus: status,
    curveStatusLabel: label,
    tradeable: false,
    reason: `Curve status ${status} is not a trading state. Live trading is disabled.`,
    canonicalPool,
  };
}

export type TradeQuote = {
  direction: "Buy" | "Sell";
  amountIn: bigint;
  amountOut: bigint;
  fee: bigint;
  minimumAmountOut: bigint;
  amountLeft: bigint;
  asOfBlock: string;
  fill: string;
  executable: boolean;
  note: string | null;
};

/** Read-only exact-input quote on the V4 launch curve. No wallet action, no signature. */
export class BondingCurveAdapter {
  private readonly snapshot: CurveSnapshot;

  constructor(snapshot: CurveSnapshot) {
    this.snapshot = snapshot;
  }

  get curve(): Address {
    return this.snapshot.client.curve;
  }

  async quote(amountIn: bigint, baseForQuote: boolean, slippageBps = 100): Promise<TradeQuote> {
    if (amountIn <= BigInt(0)) throw new Error("Enter an amount greater than zero.");
    const quote = await this.snapshot.client.quoteExactInput(amountIn, baseForQuote);
    const fill = classifyAmmoraV4ExactInputFill(quote, baseForQuote);
    const minimumAmountOut = (quote.amountOut * BigInt(10_000 - slippageBps)) / BigInt(10_000);
    return {
      direction: baseForQuote ? "Sell" : "Buy",
      amountIn: quote.amountIn,
      amountOut: quote.amountOut,
      fee: quote.fee,
      minimumAmountOut,
      amountLeft: quote.amountLeft,
      asOfBlock: quote.asOfBlock.toString(),
      fill: fill.kind,
      executable: fill.kind === "full" && quote.amountOut > BigInt(0),
      note: fill.kind === "full"
        ? null
        : `This curve would fill this order as "${fill.kind}". Polaris only signs a full, non-zero fill.`,
    };
  }
}

/** The graduated pool is read-only in Polaris until a reviewed pool router is integrated. */
export const graduatedPoolAdapter = {
  supported: false,
  reason:
    "Post-graduation trades run on the canonical V4 pool. Polaris has no reviewed pool-router integration on GIWA Sepolia yet, so it shows pool data and sends no pool trade.",
} as const;

export type ResolvedMarket = {
  snapshot: CurveSnapshot;
  state: TokenTradingState;
};

/** Authenticate one token address against the curve that the factory reports for it. */
export async function loadMarket(curve: Address, token: Address): Promise<ResolvedMarket> {
  const snapshot = await authenticateCurve(curve, token);
  return { snapshot, state: describeTokenState(snapshot) };
}

const marketCache = new Map<string, { market: ResolvedMarket; storedAt: number }>();
const MARKET_CACHE_TTL_MS = 15_000;

/** Short display cache so the chart, token page and quote share one curve authentication. */
export async function loadCachedMarket(curve: Address, token: Address): Promise<ResolvedMarket> {
  const key = `${token.toLowerCase()}:${curve.toLowerCase()}`;
  const cached = marketCache.get(key);
  if (cached && Date.now() - cached.storedAt < MARKET_CACHE_TTL_MS) return cached.market;
  const market = await loadMarket(curve, token);
  marketCache.set(key, { market, storedAt: Date.now() });
  if (marketCache.size > 200) {
    const oldest = marketCache.keys().next().value;
    if (oldest) marketCache.delete(oldest);
  }
  return market;
}

export type CurveClient = AmmoraV4LaunchCurveClient;
