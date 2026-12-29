import { NextResponse } from "next/server";
import {
  AmmoraDataApiClient,
  AmmoraV4LaunchCurveClient,
  getAmmoraV4ConfigAtBlock,
} from "@ammora-protocol/sdk";
import { getAddress, isAddress } from "viem";
import {
  createGiwaPublicClient,
  GIWA_CHAIN_ID,
  GIWA_DEPLOYMENTS,
  GIWA_DATA_API,
  LIVE_ERC20_ABI,
} from "../../../../lib/live/giwa";

export const dynamic = "force-dynamic";
// Bound the whole read so a slow index or RPC cannot reach the platform limit.
export const maxDuration = 15;
// The index answered slowly in production. Fail early and answer cleanly.
const INDEX_TIMEOUT_MS = 4_000;

const curveStatusLabels: Record<number, string> = {
  1: "Trading",
  2: "Ready to migrate",
  3: "Migrated",
};
export async function GET(request: Request) {
  const tokenText = new URL(request.url).searchParams.get("token");
  if (!tokenText || !isAddress(tokenText, { strict: false })) {
    return NextResponse.json({ status: "blocked", reason: "A valid token address is required." }, { status: 400 });
  }

  try {
    const token = getAddress(tokenText.toLowerCase());
    const publicClient = createGiwaPublicClient();
    const [chainId, launch] = await Promise.all([
      publicClient.getChainId(),
      new AmmoraDataApiClient(GIWA_DATA_API).getLaunch(
        BigInt(GIWA_CHAIN_ID),
        token,
        AbortSignal.timeout(INDEX_TIMEOUT_MS),
      ),
    ]);
    if (chainId !== GIWA_CHAIN_ID) {
      throw new Error(`GIWA RPC chain mismatch: expected ${GIWA_CHAIN_ID}, received ${chainId}.`);
    }
    if (launch.chainId !== String(GIWA_CHAIN_ID) || launch.address.toLowerCase() !== token.toLowerCase()) {
      throw new Error("The indexed launch identity does not match the requested token and chain.");
    }
    if (launch.protocolVersion !== 4) {
      return NextResponse.json({
        status: "blocked",
        reason: "This launch is not an SDK-supported V4 curve. Live trading is disabled.",
      }, { status: 422, headers: { "Cache-Control": "no-store" } });
    }

    let authenticated:
      | {
          state: Awaited<ReturnType<AmmoraV4LaunchCurveClient["getState"]>>;
          config: Awaited<ReturnType<typeof getAmmoraV4ConfigAtBlock>>;
          deployment: (typeof GIWA_DEPLOYMENTS)[number];
        }
      | undefined;
    const deploymentErrors: string[] = [];
    for (const deployment of GIWA_DEPLOYMENTS) {
      try {
        const curveClient = new AmmoraV4LaunchCurveClient(publicClient, launch.curveAddress, {
          launchFactory: deployment.factory,
          feePolicy: deployment.feePolicy,
        });
        const state = await curveClient.getState();
        if (state.baseToken.toLowerCase() !== token.toLowerCase()) {
          throw new Error("Curve base token does not match the indexed token.");
        }
        if (state.configId.toString() !== launch.configId) {
          throw new Error("Indexed Config ID does not match the curve.");
        }
        const config = await getAmmoraV4ConfigAtBlock(
          publicClient,
          deployment.configRegistry,
          state.configId,
          state.asOfBlock,
        );
        if (config.configHash.toLowerCase() !== launch.configHash.toLowerCase()
          || config.config.quoteToken.toLowerCase() !== state.quoteToken.toLowerCase()) {
          throw new Error("Indexed Config identity does not match the on-chain Config snapshot.");
        }
        if (state.configId === BigInt(6)) {
          return NextResponse.json({
            status: "blocked",
            reason: "Config #6 is quarantined. Live trading is disabled for this identity.",
          }, { status: 422, headers: { "Cache-Control": "no-store" } });
        }
        authenticated = { state, config, deployment };
        break;
      } catch (error) {
        deploymentErrors.push(error instanceof Error ? error.message : "Unknown deployment verification error");
      }
    }
    if (!authenticated) {
      throw new Error(`No supported GIWA V4 deployment authenticated this launch: ${deploymentErrors.join(" | ")}`);
    }
    const { state, config, deployment } = authenticated;
    const [name, symbol, decimals, quoteName, quoteSymbol, quoteDecimals] = await Promise.all([
      publicClient.readContract({ address: token, abi: LIVE_ERC20_ABI, functionName: "name" }),
      publicClient.readContract({ address: token, abi: LIVE_ERC20_ABI, functionName: "symbol" }),
      publicClient.readContract({ address: token, abi: LIVE_ERC20_ABI, functionName: "decimals" }),
      publicClient.readContract({ address: state.quoteToken, abi: LIVE_ERC20_ABI, functionName: "name" }),
      publicClient.readContract({ address: state.quoteToken, abi: LIVE_ERC20_ABI, functionName: "symbol" }),
      publicClient.readContract({ address: state.quoteToken, abi: LIVE_ERC20_ABI, functionName: "decimals" }),
    ]);
    if (config.config.tokenDecimals !== decimals) {
      throw new Error("The token decimals do not match the authenticated on-chain Config.");
    }
    const tradeCandidate = !launch.blacklisted
      && launch.status === "ACTIVE"
      && config.enabled
      && state.status === 1;
    // Indexed swaps for this exact token and curve, oldest first, capped for payload size.
    const recentTrades = launch.recentTrades
      .filter((trade) => trade.tokenAddress.toLowerCase() === token.toLowerCase()
        && trade.curveAddress.toLowerCase() === launch.curveAddress.toLowerCase())
      .sort((a, b) => {
        const byBlock = BigInt(a.blockNumber) - BigInt(b.blockNumber);
        if (byBlock !== BigInt(0)) return byBlock > BigInt(0) ? 1 : -1;
        return a.logIndex - b.logIndex;
      })
      .slice(-100)
      .map((trade) => ({
        isBuy: trade.isBuy,
        baseAmount: trade.baseAmount,
        quoteAmount: trade.quoteAmount,
        feeAmount: trade.feeAmount,
        blockNumber: trade.blockNumber,
        transactionHash: trade.transactionHash,
        logIndex: trade.logIndex,
        traderAddress: trade.traderAddress,
      }));

    return NextResponse.json({
      status: "ready",
      mode: "LIVE",
      chainId,
      blockNumber: state.asOfBlock.toString(),
      token: {
        address: launch.address,
        name,
        symbol,
        decimals,
      },
      curveAddress: launch.curveAddress,
      creatorAddress: launch.creatorAddress,
      protocolVersion: launch.protocolVersion,
      configId: launch.configId,
      factoryAddress: deployment.factory,
      feePolicyAddress: deployment.feePolicy,
      configRegistryAddress: deployment.configRegistry,
      indexedStatus: launch.status,
      curveStatus: state.status,
      curveStatusLabel: curveStatusLabels[state.status] ?? "Unknown",
      baseReserve: state.baseReserve.toString(),
      quoteReserve: state.quoteReserve.toString(),
      migrationQuoteThreshold: config.config.migrationQuoteThreshold.toString(),
      quoteToken: {
        address: state.quoteToken,
        name: quoteName,
        symbol: quoteSymbol,
        decimals: quoteDecimals,
      },
      canonicalPool: state.canonicalPool,
      tradeCandidate,
      executionReason: tradeCandidate
        ? null
        : launch.blacklisted
          ? "This launch is flagged by the index and cannot be traded here."
          : launch.status !== "ACTIVE"
            ? `Indexed launch status is ${launch.status}; live trading is disabled.`
            : !config.enabled
              ? "The launch Config is disabled on-chain; live trading is disabled."
              : `Curve status is ${curveStatusLabels[state.status] ?? "unknown"}; only active Trading curves are enabled.`,
      stateBlock: state.asOfBlock.toString(),
      recentTrades,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown GIWA launch read error";
    console.error("GIWA live launch detail read failed", error);
    return NextResponse.json({
      status: "blocked",
      mode: "LIVE",
      chainId: GIWA_CHAIN_ID,
      reason: "The launch could not be authenticated against the GIWA V4 curve. Live actions are disabled.",
      error: message,
    }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
