import { createPublicClient, defineChain, http } from "viem";
import {
  giwaSepoliaPermissionless,
  giwaSepoliaAutoRouteDeployment,
} from "@ammora-protocol/sdk";

export const GIWA_CHAIN_ID = 91342;
export const GIWA_RPC = "https://sepolia-rpc.giwa.io";
/** Keyless backup endpoints. Read-only calls fail over to these when the primary is slow or rate-limited. */
export const GIWA_RPC_FALLBACKS = ["https://giwa-sepolia-testnet.api.pocket.network"] as const;
export const GIWA_RPC_ENDPOINTS = [GIWA_RPC, ...GIWA_RPC_FALLBACKS] as const;
export const GIWA_DATA_API = process.env.GIWA_DATA_API?.trim() || "https://ammora-giwa-sepolia-data.fly.dev";
export const GIWA_LAUNCH_FACTORY = giwaSepoliaPermissionless.contracts.launch.factory;
export const GIWA_FEE_POLICY = giwaSepoliaPermissionless.contracts.launch.feePolicy;
export const GIWA_CONFIG_REGISTRY = giwaSepoliaPermissionless.contracts.launch.configRegistry;
export const GIWA_LEGACY_DEPLOYMENT = {
  factory: giwaSepoliaAutoRouteDeployment.contracts.launch.factory,
  feePolicy: giwaSepoliaAutoRouteDeployment.contracts.launch.feePolicy,
  configRegistry: giwaSepoliaAutoRouteDeployment.contracts.launch.configRegistry,
};
export const GIWA_DEPLOYMENTS = [
  {
    factory: GIWA_LAUNCH_FACTORY,
    feePolicy: GIWA_FEE_POLICY,
    configRegistry: GIWA_CONFIG_REGISTRY,
  },
  GIWA_LEGACY_DEPLOYMENT,
] as const;

export const GIWA_CHAIN = defineChain({
  id: GIWA_CHAIN_ID,
  name: "GIWA Sepolia",
  nativeCurrency: giwaSepoliaAutoRouteDeployment.chain.nativeCurrency,
  rpcUrls: { default: { http: [GIWA_RPC] } },
  blockExplorers: {
    default: { name: "GIWA Explorer", url: giwaSepoliaAutoRouteDeployment.chain.blockExplorerUrl },
  },
  testnet: true,
});

export const LIVE_ERC20_ABI = [
  {
    type: "function",
    name: "name",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "string" }],
  },
  {
    type: "function",
    name: "symbol",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "string" }],
  },
  {
    type: "function",
    name: "decimals",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint8" }],
  },
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "totalSupply",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;

/**
 * The public GIWA Sepolia RPC answers 429 "over rate limit" to bursts of
 * eth_call requests. Every read goes through one gate and a failover fetch:
 * the primary is tried first, and a slow, rate-limited or failed request moves
 * to the backup endpoint without waiting for a long retry loop.
 */
const MAX_CONCURRENT_RPC = 3;
const RPC_RETRY_ATTEMPTS = 3;
const RPC_FETCH_TIMEOUT_MS = 8_000;
// GIWA returns an HTTP 200 with this JSON-RPC error when a burst hits the limit.
const RPC_RATE_LIMIT_PATTERN = /over rate limit|rate limit|too many requests|"code"\s*:\s*-32016/i;

let activeRequests = 0;
const waiting: (() => void)[] = [];

function acquireSlot(): Promise<void> {
  if (activeRequests < MAX_CONCURRENT_RPC) {
    activeRequests += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    waiting.push(() => {
      activeRequests += 1;
      resolve();
    });
  });
}

function releaseSlot() {
  activeRequests -= 1;
  const next = waiting.shift();
  if (next) next();
}

function sleep(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function fetchWithTimeout(url: RequestInfo | URL, init: RequestInit | undefined, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const callerSignal = init?.signal;
  const onAbort = () => controller.abort();
  if (callerSignal) {
    if (callerSignal.aborted) controller.abort();
    else callerSignal.addEventListener("abort", onAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener("abort", onAbort);
  }
}

const limitedFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  await acquireSlot();
  try {
    const batchRequest = typeof init?.body === "string" && init.body.trimStart().startsWith("[");
    let lastError: unknown = null;
    for (let attempt = 0; attempt < RPC_RETRY_ATTEMPTS; attempt += 1) {
      for (const endpoint of GIWA_RPC_ENDPOINTS) {
        if (init?.signal?.aborted) throw new DOMException("The RPC request was aborted.", "AbortError");
        const target = typeof input === "string" ? endpoint : input;
        try {
          const response = await fetchWithTimeout(target, init, RPC_FETCH_TIMEOUT_MS);
          if (response.status === 429 || response.status >= 500) {
            lastError = new Error(`GIWA RPC ${endpoint} returned HTTP ${response.status}.`);
            await response.body?.cancel().catch(() => undefined);
            continue;
          }
          if (response.ok) {
            // Read the small JSON body so a rate-limit error inside HTTP 200 can fail over.
            let text = await response.text();
            if (RPC_RATE_LIMIT_PATTERN.test(text)) {
              lastError = new Error(`GIWA RPC ${endpoint} rate-limited the request.`);
              continue;
            }
            // A single-call batch must still answer with an array.
            if (batchRequest && text.trimStart().startsWith("{")) text = `[${text}]`;
            return new Response(text, {
              status: response.status,
              statusText: response.statusText,
              headers: { "content-type": response.headers.get("content-type") ?? "application/json" },
            });
          }
          return response;
        } catch (error) {
          if (init?.signal?.aborted) throw error;
          lastError = error;
        }
      }
      if (attempt + 1 < RPC_RETRY_ATTEMPTS) {
        await sleep(150 * (attempt + 1) + Math.floor(Math.random() * 100));
      }
    }
    throw lastError instanceof Error ? lastError : new Error("All GIWA Sepolia RPC endpoints failed.");
  } finally {
    releaseSlot();
  }
};

export function createGiwaPublicClient() {
  return createPublicClient({
    chain: GIWA_CHAIN,
    transport: http(GIWA_RPC, {
      timeout: 20_000,
      retryCount: 1,
      retryDelay: 200,
      fetchFn: limitedFetch,
      // One HTTP request carries several JSON-RPC calls. This keeps the number
      // of requests inside the public rate limit without slowing the page.
      batch: { wait: 5 },
    }),
  });
}
