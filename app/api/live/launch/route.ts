import { NextResponse } from "next/server";
import { formatUnits, isAddress, getAddress } from "viem";
import { createGiwaPublicClient, GIWA_CHAIN_ID, GIWA_LAUNCH_FACTORY, LIVE_ERC20_ABI } from "../../../../lib/live/giwa";
import { findContractDeployBlock, findIndexedLaunch, resolveTokenCurve } from "../../../../lib/live/indexer";
import { readCurveTrades, reservePrice } from "../../../../lib/live/market";
import { loadMarket } from "../../../../lib/live/trading";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Token detail read.
 *
 * The curve is resolved from the launch factory view (no external index), then
 * authenticated against the on-chain Config. Trades come from the curve `Swap`
 * logs. Every field is a chain read or a decoded log.
 */
export async function GET(request: Request) {
  const tokenText = new URL(request.url).searchParams.get("token");
  if (!tokenText || !isAddress(tokenText, { strict: false })) {
    return NextResponse.json({ status: "blocked", reason: "A valid token address is required." }, { status: 400 });
  }

  try {
    const token = getAddress(tokenText.toLowerCase());
    const publicClient = createGiwaPublicClient();
    const [chainId, resolved] = await Promise.all([
      publicClient.getChainId(),
      resolveTokenCurve(token),
    ]);
    if (chainId !== GIWA_CHAIN_ID) {
      throw new Error(`GIWA RPC chain mismatch: expected ${GIWA_CHAIN_ID}, received ${chainId}.`);
    }
    if (!resolved) {
      return NextResponse.json({
        status: "blocked",
        mode: "LIVE",
        chainId: GIWA_CHAIN_ID,
        reason: "The GIWA launch factory has no curve for this token address. This token was not launched through the V4 factory, so Polaris cannot trade it.",
      }, { status: 404, headers: { "Cache-Control": "no-store" } });
    }

    const { snapshot, state } = await loadMarket(resolved.curve, token);
    if (snapshot.state.configId === BigInt(6)) {
      return NextResponse.json({
        status: "blocked",
        reason: "Config #6 is quarantined. Live trading is disabled for this identity.",
      }, { status: 422, headers: { "Cache-Control": "no-store" } });
    }

    const [name, symbol, decimals, quoteName, quoteSymbol, quoteDecimals, totalSupply] = await Promise.all([
      publicClient.readContract({ address: token, abi: LIVE_ERC20_ABI, functionName: "name" }),
      publicClient.readContract({ address: token, abi: LIVE_ERC20_ABI, functionName: "symbol" }),
      publicClient.readContract({ address: token, abi: LIVE_ERC20_ABI, functionName: "decimals" }),
      publicClient.readContract({ address: snapshot.state.quoteToken, abi: LIVE_ERC20_ABI, functionName: "name" }),
      publicClient.readContract({ address: snapshot.state.quoteToken, abi: LIVE_ERC20_ABI, functionName: "symbol" }),
      publicClient.readContract({ address: snapshot.state.quoteToken, abi: LIVE_ERC20_ABI, functionName: "decimals" }),
      publicClient.readContract({ address: token, abi: LIVE_ERC20_ABI, functionName: "totalSupply" }),
    ]);
    if (snapshot.config.config.tokenDecimals !== decimals) {
      throw new Error("The token decimals do not match the authenticated on-chain Config.");
    }

    const indexed = findIndexedLaunch(token);
    const launchBlock = indexed ? BigInt(indexed.blockNumber) : await findContractDeployBlock(resolved.curve);
    const tradeRead = launchBlock === null
      ? { trades: [], coveredFromBlock: null, coveredToBlock: null, complete: false }
      : await readCurveTrades(resolved.curve, launchBlock, 3);
    const spot = reservePrice(snapshot.state.baseReserve, snapshot.state.quoteReserve, decimals, quoteDecimals);
    const supply = Number(formatUnits(totalSupply, decimals));
    const marketCapQuote = spot > 0 && Number.isFinite(supply) ? supply * spot : null;
    const volumeQuote = tradeRead.trades.reduce(
      (sum, trade) => sum + Number(formatUnits(BigInt(trade.quoteAmount), quoteDecimals)),
      0,
    );

    return NextResponse.json({
      status: "ready",
      mode: "LIVE",
      chainId,
      blockNumber: snapshot.state.asOfBlock.toString(),
      stateBlock: snapshot.state.asOfBlock.toString(),
      token: { address: token, name, symbol, decimals },
      curveAddress: resolved.curve,
      creatorAddress: snapshot.state.creator,
      protocolVersion: indexed?.protocolVersion ?? 4,
      configId: snapshot.state.configId.toString(),
      configHash: snapshot.config.configHash,
      factoryAddress: snapshot.deployment.factory,
      feePolicyAddress: snapshot.deployment.feePolicy,
      configRegistryAddress: snapshot.deployment.configRegistry,
      indexedStatus: state.tradeable ? "ACTIVE" : state.curveStatusLabel.toUpperCase().replace(/\s+/g, "_"),
      curveStatus: state.curveStatus,
      curveStatusLabel: state.curveStatusLabel,
      venue: state.venue,
      baseReserve: snapshot.state.baseReserve.toString(),
      quoteReserve: snapshot.state.quoteReserve.toString(),
      migrationQuoteThreshold: snapshot.config.config.migrationQuoteThreshold.toString(),
      migrationBaseThreshold: snapshot.state.migrationBaseThreshold.toString(),
      quoteToken: { address: snapshot.state.quoteToken, name: quoteName, symbol: quoteSymbol, decimals: quoteDecimals },
      canonicalPool: state.canonicalPool,
      tradeCandidate: state.tradeable,
      executionReason: state.reason,
      spotPrice: spot > 0 ? spot.toString() : null,
      totalSupply: totalSupply.toString(),
      totalSupplyText: String(supply),
      marketCapQuote: marketCapQuote === null ? null : String(marketCapQuote),
      volumeQuote: volumeQuote > 0 ? String(volumeQuote) : null,
      tradeCount: tradeRead.trades.length,
      resolvedBy: resolved.source,
      recentTrades: tradeRead.trades.slice(0, 100),
      tradesCoveredFromBlock: tradeRead.coveredFromBlock,
      tradesCoveredToBlock: tradeRead.coveredToBlock,
      tradesComplete: tradeRead.complete,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown GIWA launch read error";
    console.error("GIWA live launch detail read failed", error);
    return NextResponse.json({
      status: "blocked",
      mode: "LIVE",
      chainId: GIWA_CHAIN_ID,
      factory: GIWA_LAUNCH_FACTORY,
      reason: "The launch could not be authenticated against the GIWA V4 curve. Live actions are disabled.",
      error: message,
    }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
