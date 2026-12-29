import { createPublicClient, defineChain, http } from "viem";
import {
  giwaSepoliaPermissionless,
  giwaSepoliaAutoRouteDeployment,
} from "@ammora-protocol/sdk";

export const GIWA_CHAIN_ID = 91342;
export const GIWA_RPC = "https://sepolia-rpc.giwa.io";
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
 * eth_call requests. Every server read goes through one gate: at most two
 * requests in flight, and a bounded retry with backoff on 429 and 5xx.
 */
const MAX_CONCURRENT_RPC = 2;
const RPC_RETRY_ATTEMPTS = 5;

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

const limitedFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  await acquireSlot();
  try {
    let response: Response | null = null;
    for (let attempt = 0; attempt < RPC_RETRY_ATTEMPTS; attempt += 1) {
      response = await fetch(input, init);
      if (response.status !== 429 && response.status < 500) return response;
      const backoff = 250 * (attempt + 1) + Math.floor(Math.random() * 200);
      await sleep(backoff);
    }
    return response as Response;
  } finally {
    releaseSlot();
  }
};

export function createGiwaPublicClient() {
  return createPublicClient({
    chain: GIWA_CHAIN,
    transport: http(GIWA_RPC, {
      timeout: 20_000,
      retryCount: 2,
      retryDelay: 400,
      fetchFn: limitedFetch,
      // One HTTP request carries several JSON-RPC calls. This keeps the number
      // of requests inside the public rate limit without slowing the page.
      batch: { wait: 10 },
    }),
  });
}
