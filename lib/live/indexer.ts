import { getAddress, parseAbiItem, type Address, type Hash } from "viem";
import {
  createGiwaPublicClient,
  GIWA_DEPLOYMENTS,
  GIWA_LAUNCH_FACTORY,
} from "./giwa";

/**
 * Chain-log launch index.
 *
 * GIWA's public RPC limits `eth_getLogs` to 10 000 blocks per call, so the index
 * is built in windows. A window is never larger than LOG_WINDOW.
 *
 * The index is deliberately honest about coverage: it starts at the newest block
 * and walks backwards, a few windows per request, until it reaches the factory
 * deploy block. Until then `coverage.complete` is false and the API says so.
 */

/** First block at which the GIWA V4 launch factory has code (binary search, 2026-12-29). */
export const LAUNCH_FACTORY_DEPLOY_BLOCK = BigInt(33189037);
export const LOG_WINDOW = BigInt(9000);
const WINDOWS_PER_REFRESH = 8;
const REFRESH_MS = 15_000;
let backfilling = false;

export const LAUNCH_CREATED_EVENT = parseAbiItem(
  "event LaunchCreated(address indexed token, address indexed curve, address indexed creator, uint256 configId, bytes32 configHash, uint16 protocolVersion, string metadataURI)",
);

export const CURVE_SWAP_EVENT = parseAbiItem(
  "event Swap(address indexed trader, bool indexed baseForQuote, bool exactInput, uint256 amountIn, uint256 amountOut, uint256 fee, uint256 amountLeft, uint128 nextSqrtPrice, address recipient)",
);

export type IndexedLaunch = {
  token: Address;
  curve: Address;
  creator: Address;
  configId: string;
  configHash: Hash;
  protocolVersion: number;
  metadataURI: string;
  blockNumber: string;
  transactionHash: Hash;
  logIndex: number;
};

export type IndexCoverage = {
  fromBlock: string;
  toBlock: string;
  factoryDeployBlock: string;
  complete: boolean;
  scannedWindows: number;
};

type IndexState = {
  launches: Map<string, IndexedLaunch>;
  lowestBlock: bigint | null;
  highestBlock: bigint | null;
  refreshedAt: number;
  windows: number;
};

const state: IndexState = {
  launches: new Map(),
  lowestBlock: null,
  highestBlock: null,
  refreshedAt: 0,
  windows: 0,
};

type LaunchLog = {
  blockNumber: bigint | null;
  transactionHash: Hash | null;
  logIndex: number | null;
  args: {
    token: Address;
    curve: Address;
    creator: Address;
    configId: bigint;
    configHash: Hash;
    protocolVersion: number;
    metadataURI: string;
  };
};

function remember(log: LaunchLog) {
  if (log.blockNumber === null || log.transactionHash === null || log.logIndex === null) return;
  const record: IndexedLaunch = {
    token: getAddress(log.args.token.toLowerCase()),
    curve: getAddress(log.args.curve.toLowerCase()),
    creator: getAddress(log.args.creator.toLowerCase()),
    configId: log.args.configId.toString(),
    configHash: log.args.configHash,
    protocolVersion: Number(log.args.protocolVersion),
    metadataURI: log.args.metadataURI,
    blockNumber: log.blockNumber.toString(),
    transactionHash: log.transactionHash,
    logIndex: log.logIndex,
  };
  state.launches.set(record.token.toLowerCase(), record);
}

async function scanWindow(from: bigint, to: bigint) {
  const client = createGiwaPublicClient();
  const logs = await client.getLogs({
    address: GIWA_LAUNCH_FACTORY,
    fromBlock: from,
    toBlock: to,
    event: LAUNCH_CREATED_EVENT,
  });
  for (const log of logs) remember(log as unknown as LaunchLog);
  state.windows += 1;
}

/**
 * Refresh the index: first the newest window, then a bounded backward backfill.
 * The function is idempotent (launches are keyed by token address) and safe to
 * call on every request; the cache bounds the RPC cost.
 */
export async function refreshLaunchIndex(): Promise<{ coverage: IndexCoverage; head: string }> {
  const client = createGiwaPublicClient();
  const head = await client.getBlockNumber();
  const fresh = Date.now() - state.refreshedAt < REFRESH_MS;

  if (!fresh) {
    if (state.highestBlock === null) {
      const from = head > LOG_WINDOW ? head - LOG_WINDOW + BigInt(1) : BigInt(0);
      await scanWindow(from, head);
      state.lowestBlock = from;
      state.highestBlock = head;
    } else if (head > state.highestBlock) {
      let from = state.highestBlock + BigInt(1);
      while (from <= head) {
        const to = from + LOG_WINDOW - BigInt(1) > head ? head : from + LOG_WINDOW - BigInt(1);
        await scanWindow(from, to);
        from = to + BigInt(1);
      }
      state.highestBlock = head;
    }

    state.refreshedAt = Date.now();

    // Backfill older windows in the background. A page request waits only for
    // the newest window, so the Trade list and charts are never held behind
    // dozens of historical log scans.
    if (!backfilling && state.lowestBlock !== null && state.lowestBlock > LAUNCH_FACTORY_DEPLOY_BLOCK) {
      backfilling = true;
      void (async () => {
        try {
          let budget = WINDOWS_PER_REFRESH;
          while (state.lowestBlock !== null && state.lowestBlock > LAUNCH_FACTORY_DEPLOY_BLOCK && budget > 0) {
            const to = state.lowestBlock - BigInt(1);
            const from = to - LOG_WINDOW + BigInt(1) < LAUNCH_FACTORY_DEPLOY_BLOCK
              ? LAUNCH_FACTORY_DEPLOY_BLOCK
              : to - LOG_WINDOW + BigInt(1);
            await scanWindow(from, to);
            state.lowestBlock = from;
            budget -= 1;
          }
        } catch {
          // Keep the progress already made; the next refresh tries again.
        } finally {
          backfilling = false;
        }
      })();
    }
  }

  return {
    coverage: {
      fromBlock: (state.lowestBlock ?? LAUNCH_FACTORY_DEPLOY_BLOCK).toString(),
      toBlock: (state.highestBlock ?? head).toString(),
      factoryDeployBlock: LAUNCH_FACTORY_DEPLOY_BLOCK.toString(),
      complete: state.lowestBlock !== null && state.lowestBlock <= LAUNCH_FACTORY_DEPLOY_BLOCK,
      scannedWindows: state.windows,
    },
    head: head.toString(),
  };
}

/** All indexed launches, newest first. */
export async function listIndexedLaunches(): Promise<{ items: IndexedLaunch[]; coverage: IndexCoverage; head: string }> {
  const { coverage, head } = await refreshLaunchIndex();
  const items = Array.from(state.launches.values()).sort((left, right) => {
    const diff = BigInt(right.blockNumber) - BigInt(left.blockNumber);
    if (diff !== BigInt(0)) return diff > BigInt(0) ? 1 : -1;
    return right.logIndex - left.logIndex;
  });
  return { items, coverage, head };
}

export function findIndexedLaunch(token: string): IndexedLaunch | undefined {
  return state.launches.get(token.toLowerCase());
}

/**
 * Find the first block at which a contract has code: its deploy block.
 * Each round checks several probe blocks in one batched request, so a cold
 * lookup takes a few round trips instead of about 26. The result is cached,
 * so an unindexed launch can still be scanned from its own launch block.
 */
const deployBlocks = new Map<string, bigint>();
const DEPLOY_SEARCH_PROBES = 8;

async function readCodeAt(
  client: ReturnType<typeof createGiwaPublicClient>,
  address: Address,
  blocks: bigint[],
): Promise<boolean[]> {
  const codes = await Promise.all(blocks.map((blockNumber) => client.getCode({ address, blockNumber })));
  return codes.map((code) => Boolean(code && code !== "0x"));
}

export async function findContractDeployBlock(address: Address): Promise<bigint | null> {
  const key = address.toLowerCase();
  const cached = deployBlocks.get(key);
  if (cached !== undefined) return cached;
  const client = createGiwaPublicClient();
  try {
    const head = await client.getBlockNumber();
    const [headHasCode] = await readCodeAt(client, address, [head]);
    if (!headHasCode) return null;
    let low = LAUNCH_FACTORY_DEPLOY_BLOCK;
    let high = head;
    while (low < high) {
      const span = high - low;
      const probes: bigint[] = [];
      if (span <= BigInt(DEPLOY_SEARCH_PROBES)) {
        for (let block = low; block <= high; block += BigInt(1)) probes.push(block);
      } else {
        for (let index = 1; index <= DEPLOY_SEARCH_PROBES; index += 1) {
          const probe = low + (span * BigInt(index)) / BigInt(DEPLOY_SEARCH_PROBES + 1);
          if (probe > low && probe < high && !probes.includes(probe)) probes.push(probe);
        }
      }
      const hasCode = await readCodeAt(client, address, probes);
      const firstIndex = hasCode.findIndex(Boolean);
      if (firstIndex >= 0) {
        const firstWithCode = probes[firstIndex];
        const previousProbe = firstIndex === 0 ? low - BigInt(1) : probes[firstIndex - 1];
        low = previousProbe + BigInt(1);
        high = firstWithCode;
      } else if (span <= BigInt(DEPLOY_SEARCH_PROBES)) {
        return null;
      } else {
        const lastProbe = probes[probes.length - 1] ?? low;
        low = lastProbe + BigInt(1);
      }
    }
    deployBlocks.set(key, low);
    return low;
  } catch {
    return null;
  }
}

export type TokenCurveResolution = {
  curve: Address;
  factory: Address;
  source: "factory-view" | "chain-log-index";
};

const CURVE_FOR_TOKEN_ABI = [
  {
    type: "function",
    name: "curveForToken",
    stateMutability: "view",
    inputs: [{ name: "token", type: "address" }],
    outputs: [{ name: "", type: "address" }],
  },
] as const;

/**
 * Resolve the launch curve for a token address.
 *
 * The factory view `curveForToken` is authoritative and needs no index. The log
 * index is a fallback, so a token still resolves when the view read fails.
 */
const resolvedCurves = new Map<string, TokenCurveResolution>();

export async function resolveTokenCurve(token: Address): Promise<TokenCurveResolution | null> {
  const key = token.toLowerCase();
  const cached = resolvedCurves.get(key);
  if (cached) return cached;
  const client = createGiwaPublicClient();
  for (const deployment of GIWA_DEPLOYMENTS) {
    try {
      const curve = await client.readContract({
        address: deployment.factory,
        abi: CURVE_FOR_TOKEN_ABI,
        functionName: "curveForToken",
        args: [token],
      });
      if (curve && curve !== "0x0000000000000000000000000000000000000000") {
        const resolved: TokenCurveResolution = { curve: getAddress(curve.toLowerCase()), factory: deployment.factory, source: "factory-view" };
        resolvedCurves.set(key, resolved);
        return resolved;
      }
    } catch {
      // Try the next deployment, then the log index.
    }
  }
  try {
    const indexed = findIndexedLaunch(token);
    if (indexed) {
      const resolved: TokenCurveResolution = { curve: indexed.curve, factory: GIWA_LAUNCH_FACTORY, source: "chain-log-index" };
      resolvedCurves.set(key, resolved);
      return resolved;
    }
    await refreshLaunchIndex();
    const afterRefresh = findIndexedLaunch(token);
    if (afterRefresh) {
      const resolved: TokenCurveResolution = { curve: afterRefresh.curve, factory: GIWA_LAUNCH_FACTORY, source: "chain-log-index" };
      resolvedCurves.set(key, resolved);
      return resolved;
    }
  } catch {
    // No resolution.
  }
  return null;
}
