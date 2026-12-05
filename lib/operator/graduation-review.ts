import { randomBytes } from "node:crypto";
import { isAddress } from "viem";
import { giwaSepoliaPermissionless } from "@ammora-protocol/sdk";

const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const targetRaw = "6500000000000000000";
const chainId = giwaSepoliaPermissionless.chain.id;
const quoteToken = giwaSepoliaPermissionless.contracts.tokens.wrappedNative;

type PendingChallenge = {
  address: `0x${string}`;
  message: string;
  expiresAt: number;
};

const challenges = new Map<string, PendingChallenge>();

export function createGraduationReviewChallenge(addressInput: string) {
  if (!isAddress(addressInput)) {
    throw new Error("Provide a valid connected wallet address.");
  }
  const address = addressInput as `0x${string}`;
  const nonce = randomBytes(24).toString("hex");
  const message = [
    "Polaris — Review before you sign",
    "Action: approve the local Standard graduation recommendation",
    `Network: ${giwaSepoliaPermissionless.chain.name} (${chainId})`,
    `Quote token (WETH): ${quoteToken}`,
    "Graduation measure: net quote reserve on the curve",
    `Recommended target: ${targetRaw} raw WETH (6.5 WETH)`,
    "Scope: off-chain review record only; this does not register or approve an on-chain Config.",
    `Wallet: ${address}`,
    `One-time review code: ${nonce}`,
  ].join("\n");
  const expiresAt = Date.now() + CHALLENGE_TTL_MS;

  for (const [key, challenge] of challenges) {
    if (challenge.expiresAt <= Date.now()) challenges.delete(key);
  }
  challenges.set(nonce, { address, message, expiresAt });

  return { nonce, message, expiresAt: new Date(expiresAt).toISOString() };
}

export function consumeGraduationReviewChallenge(nonce: string, addressInput: string) {
  const challenge = challenges.get(nonce);
  challenges.delete(nonce);
  if (!challenge || challenge.expiresAt <= Date.now()) {
    throw new Error("Review expired. Reopen the review panel for a fresh signature request.");
  }
  if (!isAddress(addressInput) || challenge.address.toLowerCase() !== addressInput.toLowerCase()) {
    throw new Error("The connected wallet changed. Review the proposal again with the current wallet.");
  }
  return challenge;
}

export const graduationReviewTerms = {
  chainId,
  chainName: giwaSepoliaPermissionless.chain.name,
  quoteToken,
  targetRaw,
  targetFormatted: "6.5 WETH",
};
