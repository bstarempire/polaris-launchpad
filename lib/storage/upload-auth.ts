import { getAddress, isAddress, verifyMessage, type Hex } from "viem";
import { CloudinaryStorageError } from "./cloudinary";

/** The exact text a wallet signs before Polaris accepts an upload. */
export function buildUploadMessage({
  address,
  contentSha256,
  issuedAt,
}: {
  address: string;
  contentSha256: string;
  issuedAt: string;
}) {
  return [
    "Polaris upload authorization",
    `Address: ${address.toLowerCase()}`,
    `Content SHA-256: ${contentSha256.toLowerCase()}`,
    `Issued at: ${issuedAt}`,
  ].join("\n");
}

export const UPLOAD_SIGNATURE_MAX_AGE_MS = 5 * 60 * 1000;

/**
 * Uploads are accepted only from a wallet that signs the exact content hash.
 * The signature is checked here, on the server, so an unsigned request cannot
 * reach Cloudinary even if it comes from the Polaris origin.
 */
export async function assertWalletUploadAuthorization(
  request: Request,
  contentSha256: string,
) {
  const address = request.headers.get("x-polaris-address")?.trim() ?? "";
  const issuedAt = request.headers.get("x-polaris-issued")?.trim() ?? "";
  const signature = request.headers.get("x-polaris-signature")?.trim() ?? "";

  if (!address || !issuedAt || !signature) {
    throw new CloudinaryStorageError(
      "Connect a wallet and approve the upload before sending files.",
      401,
    );
  }
  if (!isAddress(address, { strict: false })) {
    throw new CloudinaryStorageError("The upload address is not a valid wallet address.", 400);
  }
  const issuedTime = Date.parse(issuedAt);
  if (!Number.isFinite(issuedTime)) {
    throw new CloudinaryStorageError("The upload approval time is not valid.", 400);
  }
  const age = Date.now() - issuedTime;
  if (age > UPLOAD_SIGNATURE_MAX_AGE_MS) {
    throw new CloudinaryStorageError("The upload approval expired. Approve the upload again.", 401);
  }
  if (age < -60_000) {
    throw new CloudinaryStorageError("The upload approval time is in the future.", 400);
  }
  if (!/^0x[0-9a-fA-F]{130}$/.test(signature)) {
    throw new CloudinaryStorageError("The upload signature is not valid.", 400);
  }

  const checksum = getAddress(address);
  let valid = false;
  try {
    valid = await verifyMessage({
      address: checksum,
      message: buildUploadMessage({ address: checksum, contentSha256, issuedAt }),
      signature: signature as Hex,
    });
  } catch {
    valid = false;
  }
  if (!valid) {
    throw new CloudinaryStorageError(
      "The upload signature does not match the connected wallet and file.",
      401,
    );
  }
  return checksum;
}
