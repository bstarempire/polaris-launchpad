import { createPublicClient, defineChain, http } from "viem";
import {
  giwaSepoliaAutoRouteDeployment,
} from "@ammora-protocol/sdk";

export const GIWA_CHAIN_ID = 91342;
export const GIWA_RPC = giwaSepoliaAutoRouteDeployment.chain.rpcUrls[0];
export const GIWA_DATA_API = "https://ammora-giwa-sepolia-data.fly.dev";
export const GIWA_LAUNCH_FACTORY = giwaSepoliaAutoRouteDeployment.contracts.launch.factory;
export const GIWA_FEE_POLICY = giwaSepoliaAutoRouteDeployment.contracts.launch.feePolicy;
export const GIWA_CONFIG_REGISTRY = giwaSepoliaAutoRouteDeployment.contracts.launch.configRegistry;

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
