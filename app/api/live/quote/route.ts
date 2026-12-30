import { NextResponse } from "next/server";
import { formatUnits, getAddress, isAddress, parseUnits } from "viem";
import { createGiwaPublicClient, GIWA_CHAIN_ID, LIVE_ERC20_ABI } from "../../../../lib/live/giwa";
import { resolveTokenCurve } from "../../../../lib/live/indexer";
import { reservePrice } from "../../../../lib/live/market";
import { BondingCurveAdapter, loadMarket, type TokenTradingState } from "../../../../lib/live/trading";
import type { CurveSnapshot } from "../../../../lib/live/market";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Price impact above this value shows a warning in the terminal. */
const IMPACT_WARNING_PCT = 5;

type MarketCache = { snapshot: CurveSnapshot; state: TokenTradingState; storedAt: number };
const markets = new Map<string, MarketCache>();
const MARKET_TTL_MS = 15_000;

async function loadCachedMarket(token: `0x${string}`, curve: `0x${string}`) {
  const key = token.toLowerCase();
  const cached = markets.get(key);
  if (cached && Date.now() - cached.storedAt < MARKET_TTL_MS) return cached;
  const market = await loadMarket(curve, token);
  const entry = { ...market, storedAt: Date.now() };
  markets.set(key, entry);
  return entry;
}

/**
 * Read-only trade quote on the authenticated GIWA V4 launch curve.
 *
 * This route never asks for a wallet signature and sends no transaction. It
 * returns the curve `quoteExactInput` result, the reserve spot price and a
 * price-impact figure so the terminal can show an estimate before the user
 * confirms. The guarded sign path on the token page re-quotes before signing.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const tokenText = url.searchParams.get("token");
  const sideText = (url.searchParams.get("side") ?? "buy").toLowerCase();
  const amountText = (url.searchParams.get("amount") ?? "").trim();
  const slippageText = Number(url.searchParams.get("slippageBps") ?? "100");
  const accountText = url.searchParams.get("account") ?? "";

  if (!tokenText || !isAddress(tokenText, { strict: false })) {
    return NextResponse.json({ status: "blocked", reason: "A valid token address is required." }, { status: 400 });
  }
  if (sideText !== "buy" && sideText !== "sell") {
    return NextResponse.json({ status: "blocked", reason: "Side must be buy or sell." }, { status: 400 });
  }
  const slippageBps = Number.isFinite(slippageText) ? Math.min(2000, Math.max(1, Math.round(slippageText))) : 100;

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
    const { snapshot, state } = await loadCachedMarket(token, resolved.curve);
    const baseForQuote = sideText === "sell";
    const inputToken = baseForQuote ? snapshot.state.baseToken : snapshot.state.quoteToken;
    const outputToken = baseForQuote ? snapshot.state.quoteToken : snapshot.state.baseToken;

    const [baseDecimals, quoteDecimals, tokenSymbol, quoteSymbol, inputBalance] = await Promise.all([
      publicClient.readContract({ address: snapshot.state.baseToken, abi: LIVE_ERC20_ABI, functionName: "decimals" }),
      publicClient.readContract({ address: snapshot.state.quoteToken, abi: LIVE_ERC20_ABI, functionName: "decimals" }),
      publicClient.readContract({ address: snapshot.state.baseToken, abi: LIVE_ERC20_ABI, functionName: "symbol" }),
      publicClient.readContract({ address: snapshot.state.quoteToken, abi: LIVE_ERC20_ABI, functionName: "symbol" }),
      accountText && isAddress(accountText, { strict: false })
        ? publicClient.readContract({
          address: inputToken,
          abi: LIVE_ERC20_ABI,
          functionName: "balanceOf",
          args: [getAddress(accountText.toLowerCase())],
        })
        : Promise.resolve(BigInt(0)),
    ]);
    const inputDecimals = baseForQuote ? baseDecimals : quoteDecimals;
    const outputDecimals = baseForQuote ? quoteDecimals : baseDecimals;
    const inputSymbol = baseForQuote ? tokenSymbol : quoteSymbol;
    const outputSymbol = baseForQuote ? quoteSymbol : tokenSymbol;
    const inputBalanceText = formatUnits(inputBalance, inputDecimals);
    const spot = reservePrice(snapshot.state.baseReserve, snapshot.state.quoteReserve, baseDecimals, quoteDecimals);

    const base = {
      status: "ready" as const,
      chainId: GIWA_CHAIN_ID,
      token,
      curveAddress: resolved.curve,
      side: sideText as "buy" | "sell",
      baseForQuote,
      venue: state.venue,
      tradeable: state.tradeable,
      executionReason: state.reason,
      spotPrice: spot > 0 ? spot : null,
      inputToken,
      outputToken,
      inputSymbol,
      outputSymbol,
      inputDecimals,
      outputDecimals,
      inputBalance: inputBalance.toString(),
      inputBalanceText,
      slippageBps,
      impactWarningPct: IMPACT_WARNING_PCT,
      asOfBlock: snapshot.state.asOfBlock.toString(),
      hasAccount: Boolean(accountText && isAddress(accountText, { strict: false })),
    };

    if (!amountText) {
      return NextResponse.json({ ...base, quote: null, emptyAmount: true }, { headers: { "Cache-Control": "no-store" } });
    }
    if (!state.tradeable) {
      return NextResponse.json({
        ...base,
        quote: null,
        blockedReason: state.reason ?? "Live trading is disabled for this curve state.",
      }, { headers: { "Cache-Control": "no-store" } });
    }
    let amountIn: bigint;
    try {
      amountIn = parseUnits(amountText, inputDecimals);
    } catch {
      return NextResponse.json({ ...base, quote: null, blockedReason: "Enter a valid amount." }, { status: 400 });
    }
    if (amountIn <= BigInt(0)) {
      return NextResponse.json({ ...base, quote: null, blockedReason: "Enter an amount greater than zero." }, { status: 400 });
    }

    const adapter = new BondingCurveAdapter(snapshot);
    const quote = await adapter.quote(amountIn, baseForQuote, slippageBps);
    const amountInHuman = Number(formatUnits(quote.amountIn, inputDecimals));
    const amountOutHuman = Number(formatUnits(quote.amountOut, outputDecimals));
    let executablePrice: number | null = null;
    let priceImpactPct: number | null = null;
    if (baseForQuote) {
      // Sell: quote per base token received.
      if (amountInHuman > 0) {
        executablePrice = amountOutHuman / amountInHuman;
        if (spot > 0) priceImpactPct = ((spot - executablePrice) / spot) * 100;
      }
    } else if (amountOutHuman > 0) {
      // Buy: quote per base token paid.
      executablePrice = amountInHuman / amountOutHuman;
      if (spot > 0) priceImpactPct = ((executablePrice - spot) / spot) * 100;
    }

    return NextResponse.json({
      ...base,
      quote: {
        amountIn: quote.amountIn.toString(),
        amountOut: quote.amountOut.toString(),
        minimumAmountOut: quote.minimumAmountOut.toString(),
        fee: quote.fee.toString(),
        amountLeft: quote.amountLeft.toString(),
        executable: quote.executable,
        fill: quote.fill,
        note: quote.note,
        amountInText: formatUnits(quote.amountIn, inputDecimals),
        amountOutText: formatUnits(quote.amountOut, outputDecimals),
        minimumAmountOutText: formatUnits(quote.minimumAmountOut, outputDecimals),
        feeText: formatUnits(quote.fee, inputDecimals),
        asOfBlock: quote.asOfBlock,
      },
      executablePrice,
      priceImpactPct,
      priceImpactWarning: priceImpactPct !== null && priceImpactPct > IMPACT_WARNING_PCT,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown quote read error";
    console.error("GIWA live quote read failed", { message });
    return NextResponse.json({
      status: "blocked",
      chainId: GIWA_CHAIN_ID,
      reason: "A live quote could not be read from the GIWA Sepolia curve. No estimate was invented.",
      error: message,
    }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
