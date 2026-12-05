import {
  getAmmoraV4ConfigAtBlock,
  parseAmmoraV4ConfigCreatedReceipt,
  giwaSepoliaPermissionless,
} from "@ammora-protocol/sdk";
import {
  createGiwaPublicClient,
  GIWA_CHAIN_ID,
  GIWA_CONFIG_REGISTRY,
} from "./giwa";

export const CONFIRMED_STANDARD_CONFIG_TX =
  "0x2577b01d82f3461460e3b09b027a6db559a065c7e6558ea8b901e1cb7edf2df4";

const preferredConfigId = BigInt(17);
const fallbackConfigId = BigInt(7);
const quarantinedConfigId = BigInt(6);
const standardTarget = BigInt("6500000000000000000");
const wrappedNative = giwaSepoliaPermissionless.contracts.tokens.wrappedNative;

export async function resolveLiveStandardConfig(
  client = createGiwaPublicClient(),
) {
  const [chainId, blockNumber] = await Promise.all([
    client.getChainId(),
    client.getBlockNumber(),
  ]);
  if (chainId !== GIWA_CHAIN_ID) throw new Error("GIWA RPC chain ID mismatch.");

  let registration: ReturnType<typeof parseAmmoraV4ConfigCreatedReceipt> | null = null;
  let receiptError = "";
  try {
    const receipt = await client.getTransactionReceipt({
      hash: CONFIRMED_STANDARD_CONFIG_TX,
    });
    registration = parseAmmoraV4ConfigCreatedReceipt(receipt, GIWA_CONFIG_REGISTRY);
    if (
      registration.quoteToken.toLowerCase() !== wrappedNative.toLowerCase()
    ) {
      throw new Error("The confirmed Config receipt does not use GIWA WETH.");
    }
  } catch (error) {
    registration = null;
    receiptError = error instanceof Error ? error.message : "Config receipt verification failed.";
  }

  // This deployment's creation event ID is one less than its SDK-readable registry slot.
  const receiptConfigId = registration ? registration.configId + BigInt(1) : null;
  const candidateIds = [...new Set(
    [preferredConfigId, receiptConfigId, fallbackConfigId]
      .filter((id): id is bigint => id !== null && id !== quarantinedConfigId)
      .map((id) => id.toString()),
  )].map((id) => BigInt(id));
  const failures: string[] = [];

  for (const configId of candidateIds) {
    let snapshot;
    try {
      snapshot = await getAmmoraV4ConfigAtBlock(
        client,
        GIWA_CONFIG_REGISTRY,
        configId,
        blockNumber,
      );
    } catch (error) {
      failures.push(`Config #${configId}: ${error instanceof Error ? error.message : "registry read failed"}`);
      continue;
    }

    if (snapshot.configId === quarantinedConfigId) {
      failures.push("Config #6 is quarantined and cannot be used.");
      continue;
    }
    if (!snapshot.enabled) {
      failures.push(`Config #${configId} is disabled.`);
      continue;
    }
    if (
      snapshot.config.quoteToken.toLowerCase() !== wrappedNative.toLowerCase() ||
      snapshot.config.migrationQuoteThreshold !== standardTarget
    ) {
      failures.push(`Config #${configId} does not match the enabled 6.5 WETH policy.`);
      continue;
    }

    const matchesReceipt = registration !== null
      && receiptConfigId === configId
      && registration.configHash.toLowerCase() === snapshot.configHash.toLowerCase();
    if (configId !== fallbackConfigId && !matchesReceipt) {
      failures.push(`Config #${configId} does not match the confirmed Config receipt.`);
      continue;
    }

    return {
      snapshot,
      blockNumber,
      source: matchesReceipt ? "receipt-confirmed" as const : "fallback-config-7" as const,
      transactionHash: matchesReceipt ? CONFIRMED_STANDARD_CONFIG_TX : undefined,
      receiptEventConfigId: matchesReceipt && registration ? registration.configId.toString() : undefined,
      receiptError: receiptError || undefined,
      failures,
    };
  }

  throw new Error([
    "No directly verified, enabled 6.5 WETH Standard Config is available.",
    receiptError,
    ...failures,
  ].filter(Boolean).join(" "));
}
