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
] as const;

export function createGiwaPublicClient() {
  return createPublicClient({
    chain: GIWA_CHAIN,
    transport: http(GIWA_RPC, { timeout: 12_000, retryCount: 0 }),
  });
}
