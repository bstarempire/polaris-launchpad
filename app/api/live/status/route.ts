import { NextResponse } from "next/server";
import { createPublicClient, http } from "viem";
import {
  getAmmoraV4ConfigAtBlock,
  getAmmoraV4NextConfigId,
  giwaSepoliaPermissionless,
} from "@ammora-protocol/sdk";

const RPC = "https://sepolia-rpc.giwa.io";

export async function GET() {
  try {
    const client = createPublicClient({
      transport: http(RPC, { timeout: 12_000, retryCount: 2 }),
    });
    const [chainId, blockNumber] = await Promise.all([
      client.getChainId(),
      client.getBlockNumber(),
    ]);
    if (chainId !== 91342) {
      return NextResponse.json({ status: "blocked", chainId, blockNumber: blockNumber.toString(), reason: "RPC chain ID mismatch" }, { status: 502 });
    }

    const registry = giwaSepoliaPermissionless.contracts.launch.configRegistry;
    const nextConfigId = await getAmmoraV4NextConfigId(client, registry as `0x${string}`, blockNumber);
    const ids = Array.from({ length: Number(nextConfigId) }, (_, i) => i).slice(0, 20);
    const configs = await Promise.all(
      ids.map(async (configId) => {
        try {
          const config = await getAmmoraV4ConfigAtBlock(
            client,
            registry as `0x${string}`,
            BigInt(configId),
            blockNumber,
          );
          return {
            id: configId,
            enabled: config.enabled,
            hash: config.configHash,
            quoteAsset: config.config.quoteToken,
            migrationQuoteThreshold: config.config.migrationQuoteThreshold.toString(),
            blockNumber: blockNumber.toString(),
          };
        } catch {
          return { id: configId, status: "read-failed", blockNumber: blockNumber.toString() };
        }
      }),
    );

    return NextResponse.json({
      status: "ready",
      mode: "LIVE",
      network: giwaSepoliaPermissionless.chain.name,
      chainId,
      blockNumber: blockNumber.toString(),
      rpc: RPC,
      explorer: giwaSepoliaPermissionless.chain.blockExplorerUrl,
      sourceCommit: giwaSepoliaPermissionless.sourceCommit,
      registry,
      nextConfigId: nextConfigId.toString(),
      configs,
      coreVerified: false,
      quarantinedConfig: {
        id: 6,
        hash: "0x6048908774397e0691bb0e19f72dabb790eb0d892d6081d3622b39e7f738e667",
        blocked: true,
      },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown RPC error";
    return NextResponse.json({
      status: "blocked",
      mode: "LIVE",
      chainId: 91342,
      rpc: RPC,
      reason: "Public RPC read failed",
      error: message,
    }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
