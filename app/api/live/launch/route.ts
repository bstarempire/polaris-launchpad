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
  GIWA_CONFIG_REGISTRY,
  GIWA_DATA_API,
  GIWA_FEE_POLICY,
  GIWA_LAUNCH_FACTORY,
  LIVE_ERC20_ABI,
} from "../../../../lib/live/giwa";

export const dynamic = "force-dynamic";

const curveStatusLabels: Record<number, string> = {
  1: "Trading",
  2: "Ready to migrate",
  3: "Migrated",
};
const LEGACY_CONFIG_6_HASH = "0x6048908774397e0691bb0e19f72dabb790eb0d892d6081d3622b39e7f738e667";
const LEGACY_CONFIG_6_REGISTRY = "0x6d043014972b87406C4757a5f2d655A24e0b0aF9";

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
        AbortSignal.timeout(10_000),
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

    const curveClient = new AmmoraV4LaunchCurveClient(publicClient, launch.curveAddress, {
      launchFactory: GIWA_LAUNCH_FACTORY,
      feePolicy: GIWA_FEE_POLICY,
    });
    const state = await curveClient.getState();
    if (state.baseToken.toLowerCase() !== token.toLowerCase()) {
      throw new Error("The on-chain curve state does not match the indexed token.");
    }
    if (state.configId.toString() !== launch.configId) {
      throw new Error("The indexed Config ID does not match the authenticated on-chain curve.");
    }
    const config = await getAmmoraV4ConfigAtBlock(
      publicClient,
      GIWA_CONFIG_REGISTRY,
      state.configId,
      state.asOfBlock,
    );
    if (config.configHash.toLowerCase() !== launch.configHash.toLowerCase()
      || config.config.quoteToken.toLowerCase() !== state.quoteToken.toLowerCase()) {
      throw new Error("The indexed Config identity does not match the on-chain Config snapshot.");
    }
    if (GIWA_CONFIG_REGISTRY.toLowerCase() === LEGACY_CONFIG_6_REGISTRY.toLowerCase()
      && state.configId === BigInt(6)
      && config.configHash.toLowerCase() === LEGACY_CONFIG_6_HASH.toLowerCase()) {
      return NextResponse.json({
        status: "blocked",
        reason: "This exact legacy Config #6 identity is quarantined. Live trading is disabled.",
      }, { status: 422, headers: { "Cache-Control": "no-store" } });
    }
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
      indexedStatus: launch.status,
      curveStatus: state.status,
      curveStatusLabel: curveStatusLabels[state.status] ?? "Unknown",
      baseReserve: state.baseReserve.toString(),
      quoteReserve: state.quoteReserve.toString(),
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
