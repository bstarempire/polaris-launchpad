"use client";

import { buildUploadMessage } from "../../lib/storage/upload-auth";
import type { InjectedProvider } from "./Polaris";

export const MAX_ARTWORK_BYTES = 10 * 1024 * 1024;
export const ARTWORK_TYPES = ["image/png", "image/jpeg"] as const;

export type ArtworkUpload = {
  publicId: string;
  secureUrl: string;
  bytes: number;
  contentSha256: string;
};

export function artworkFileProblem(file: File) {
  if (!ARTWORK_TYPES.includes(file.type as (typeof ARTWORK_TYPES)[number])) {
    return "Choose a PNG or JPEG image.";
  }
  if (file.size === 0) return "The chosen file is empty.";
  if (file.size > MAX_ARTWORK_BYTES) return "The image is larger than 10 MB.";
  return "";
}

export async function sha256Hex(bytes: ArrayBuffer) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/** Asks the connected wallet to sign the exact content hash. */
async function signatureHeaders(
  provider: InjectedProvider,
  address: string,
  contentSha256: string,
) {
  const issuedAt = new Date().toISOString();
  const message = buildUploadMessage({ address, contentSha256, issuedAt });
  const messageHex = `0x${Array.from(new TextEncoder().encode(message))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")}`;
  const signature = await provider.request({
    method: "personal_sign",
    params: [messageHex, address],
  });
  if (typeof signature !== "string" || !/^0x[0-9a-fA-F]{130}$/.test(signature)) {
    throw new Error("The wallet did not return a valid upload signature.");
  }
  return {
    "x-polaris-address": address,
    "x-polaris-issued": issuedAt,
    "x-polaris-signature": signature,
  };
}

async function readError(response: Response) {
  const data = (await response.json().catch(() => null)) as
    | { reason?: string; error?: string }
    | null;
  return data?.reason || data?.error || `The storage request failed with HTTP ${response.status}.`;
}

export async function uploadArtwork({
  provider,
  address,
  file,
}: {
  provider: InjectedProvider;
  address: string;
  file: File;
}): Promise<ArtworkUpload> {
  const problem = artworkFileProblem(file);
  if (problem) throw new Error(problem);

  const bytes = await file.arrayBuffer();
  const contentSha256 = await sha256Hex(bytes);
  const headers = await signatureHeaders(provider, address, contentSha256);

  const form = new FormData();
  form.set("file", new Blob([bytes], { type: file.type }), file.name || "artwork");
  const response = await fetch("/api/storage/cloudinary/image", {
    method: "POST",
    headers,
    body: form,
    cache: "no-store",
  });
  if (!response.ok) throw new Error(await readError(response));
  const result = (await response.json()) as ArtworkUpload & { readbackVerified?: boolean };
  if (typeof result.secureUrl !== "string" || typeof result.publicId !== "string") {
    throw new Error("The storage response did not include a stored image.");
  }
  if (result.readbackVerified !== true) {
    throw new Error("The stored image could not be read back and verified.");
  }
  return {
    publicId: result.publicId,
    secureUrl: result.secureUrl,
    bytes: Number(result.bytes) || bytes.byteLength,
    contentSha256,
  };
}

export async function uploadMetadata({
  provider,
  address,
  metadata,
}: {
  provider: InjectedProvider;
  address: string;
  metadata: Record<string, unknown>;
}) {
  const body = JSON.stringify({ metadata });
  // Sign the same bytes the route hashes: the serialised metadata object.
  const contentSha256 = await sha256Hex(new TextEncoder().encode(JSON.stringify(metadata)).buffer as ArrayBuffer);
  const headers = await signatureHeaders(provider, address, contentSha256);

  const response = await fetch("/api/storage/cloudinary/metadata", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body,
    cache: "no-store",
  });
  if (!response.ok) throw new Error(await readError(response));
  const result = (await response.json()) as { secureUrl?: string; readbackVerified?: boolean };
  if (typeof result.secureUrl !== "string" || result.readbackVerified !== true) {
    throw new Error("The metadata could not be stored and verified.");
  }
  return result.secureUrl;
}
