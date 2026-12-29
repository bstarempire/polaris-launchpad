import { NextResponse } from "next/server";
import {
  AmmoraDataApiClient,
  AmmoraV4LaunchCurveClient,
  getAmmoraV4ConfigAtBlock,
} from "@ammora-protocol/sdk";
import { formatUnits, getAddress, isAddress } from "viem";
import {
  createGiwaPublicClient,
  GIWA_CHAIN_ID,
  GIWA_DATA_API,
  GIWA_DEPLOYMENTS,
  LIVE_ERC20_ABI,
} from "../../../../lib/live/giwa";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

const INDEX_TIMEOUT_MS = 6_000;
const READ_TIMEOUT_MS = 7_000;
// The page shows a fixed grid, so only the first page is enriched.
const MAX_CARDS = 9;

type LaunchpadCard = {
  address: string;
  curveAddress: string;
  creatorAddress: string;
  configId: string;
  status: string;
  name: string;
  symbol: string;
  quoteSymbol: string;
  /** Raised quote amount, already formatted. Null when the read failed. */
  raised: string | null;
  /** Hard cap (the migration quote threshold). Null when the read failed. */
  hardCap: string | null;
  /** Tokens per one whole quote coin. Null when the read failed. */
  exchangeRate: string | null;
  /** Raised share of the hard cap, 0 to 100. Null when the read failed. */
  percent: number | null;
  verified: boolean;
  reason: string | null;
};

type ReadyBody = {
  status: "ready";
  mode: "LIVE";
  chainId: number;
  source: string;
  items: LaunchpadCard[];
  totals: { launches: number; live: number; featured: number };
  executionNote: string;
};

/** Round a human number to at most four decimal places for display. */
function human(value: number) {
  if (!Number.isFinite(value)) return "—";
  if (value === 0) return "0";
  if (value >= 1_000_000) return value.toLocaleString("en-US", { maximumFractionDigits: 0 });
  if (value >= 1000) return value.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (value >= 1) return value.toLocaleString("en-US", { maximumFractionDigits: 4 });
  return value.toLocaleString("en-US", { maximumFractionDigits: 6 });
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

async function enrich(item: {
  address: string;
  curveAddress: string;
  creatorAddress: string;
  configId: string;
  status: string;
}): Promise<LaunchpadCard> {
  const card: LaunchpadCard = {
    address: item.address,
    curveAddress: item.curveAddress,
    creatorAddress: item.creatorAddress,
    configId: item.configId,
    status: item.status,
    name: "",
    symbol: "",
    quoteSymbol: "",
    raised: null,
    hardCap: null,
    exchangeRate: null,
    percent: null,
    verified: false,
    reason: null,
  };
  if (!isAddress(item.address, { strict: false }) || !isAddress(item.curveAddress, { strict: false })) {
    card.reason = "The index row has no usable token or curve address.";
    return card;
  }
  try {
    const token = getAddress(item.address.toLowerCase());
    const publicClient = createGiwaPublicClient();
    let authenticated: Awaited<ReturnType<AmmoraV4LaunchCurveClient["getState"]>> | null = null;
    let threshold = BigInt(0);
    const errors: string[] = [];
    for (const deployment of GIWA_DEPLOYMENTS) {
      try {
        const curveClient = new AmmoraV4LaunchCurveClient(publicClient, getAddress(item.curveAddress.toLowerCase()), {
          launchFactory: deployment.factory,
          feePolicy: deployment.feePolicy,
        });
        const state = await withTimeout(curveClient.getState(), READ_TIMEOUT_MS, "Curve state read");
        if (state.baseToken.toLowerCase() !== token.toLowerCase()) {
          throw new Error("Curve base token does not match the indexed token.");
        }
        const config = await withTimeout(
          getAmmoraV4ConfigAtBlock(publicClient, deployment.configRegistry, state.configId, state.asOfBlock),
          READ_TIMEOUT_MS,
          "Config read",
        );
        authenticated = state;
        threshold = config.config.migrationQuoteThreshold;
        break;
      } catch (error) {
        errors.push(error instanceof Error ? error.message : "Unknown curve read error");
      }
    }
    if (!authenticated) throw new Error(errors.join(" | ") || "No V4 deployment matched this curve.");

    const state = authenticated;
    const [name, symbol, quoteSymbol, quoteDecimals] = await Promise.all([
      withTimeout(publicClient.readContract({ address: token, abi: LIVE_ERC20_ABI, functionName: "name" }), READ_TIMEOUT_MS, "Token name read"),
      withTimeout(publicClient.readContract({ address: token, abi: LIVE_ERC20_ABI, functionName: "symbol" }), READ_TIMEOUT_MS, "Token symbol read"),
      withTimeout(publicClient.readContract({ address: state.quoteToken, abi: LIVE_ERC20_ABI, functionName: "symbol" }), READ_TIMEOUT_MS, "Quote symbol read"),
      withTimeout(publicClient.readContract({ address: state.quoteToken, abi: LIVE_ERC20_ABI, functionName: "decimals" }), READ_TIMEOUT_MS, "Quote decimals read"),
    ]);
    const quoteValue = Number(formatUnits(state.quoteReserve, quoteDecimals));
    const baseValue = Number(formatUnits(state.baseReserve, 18));
    const capValue = Number(formatUnits(threshold, quoteDecimals));
    card.name = name;
    card.symbol = symbol;
    card.quoteSymbol = quoteSymbol;
    card.raised = human(quoteValue);
    card.hardCap = human(capValue);
    card.exchangeRate = quoteValue > 0 ? human(baseValue / quoteValue) : null;
    card.percent = capValue > 0 ? Math.min(100, Math.round((quoteValue / capValue) * 1000) / 10) : 0;
    card.verified = true;
    return card;
  } catch (error) {
    card.reason = error instanceof Error ? error.message : "Curve read failed.";
    return card;
  }
}

export async function GET() {
  try {
    const data = new AmmoraDataApiClient(GIWA_DATA_API);
    const page = await data.getLaunches({
      chainId: BigInt(GIWA_CHAIN_ID),
      includeBlacklisted: false,
      signal: AbortSignal.timeout(INDEX_TIMEOUT_MS),
    });
    const rows = page.items
      .filter((launch) =>
        launch.chainId === String(GIWA_CHAIN_ID)
        && launch.protocolVersion === 4
        && !launch.blacklisted
        && isAddress(launch.address, { strict: false })
        && isAddress(launch.curveAddress, { strict: false }),
      )
      .slice(0, MAX_CARDS)
      .map((launch) => ({
        address: launch.address,
        curveAddress: launch.curveAddress,
        creatorAddress: launch.creatorAddress,
        configId: launch.configId,
        status: launch.status,
        createdBlock: launch.createdBlock,
      }));

    const items = await Promise.all(rows.map((row) => enrich(row)));
    const newestFirst = [...rows].sort((a, b) => {
      const left = BigInt(a.createdBlock || "0");
      const right = BigInt(b.createdBlock || "0");
      if (left === right) return 0;
      return left > right ? -1 : 1;
    });
    const featured = newestFirst.slice(0, 3).map((row) => row.address.toLowerCase());

    const body: ReadyBody = {
      status: "ready",
      mode: "LIVE",
      chainId: GIWA_CHAIN_ID,
      source: "Ammora SDK indexed launches with on-chain curve reads",
      items,
      totals: {
        launches: page.items.length,
        live: rows.filter((row) => row.status === "ACTIVE").length,
        featured: featured.length,
      },
      executionNote: "Hard cap is the on-chain migration quote threshold. Raised is the current quote reserve of the bonded curve. A card without a curve read shows no amounts.",
    };
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown launchpad read error";
    console.error("GIWA launchpad read failed", { message });
    return NextResponse.json({
      status: "blocked",
      mode: "LIVE",
      chainId: GIWA_CHAIN_ID,
      reason: "The GIWA launch index did not answer. No sample launches are shown.",
      error: message,
    }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
