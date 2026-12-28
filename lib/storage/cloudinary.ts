import { createHash } from "node:crypto";

export const MAX_CLOUDINARY_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_CLOUDINARY_METADATA_BYTES = 64 * 1024;

export type CloudinaryResourceType = "image" | "raw";

type CloudinaryCredentials = {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
};

type CloudinaryUploadResult = {
  public_id?: unknown;
  secure_url?: unknown;
  bytes?: unknown;
  format?: unknown;
  error?: { message?: unknown };
};

export class CloudinaryStorageError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "CloudinaryStorageError";
  }
}

const uploadWindows = new Map<string, number[]>();

export function getCloudinaryCredentials(): CloudinaryCredentials {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  const missing = [
    !cloudName && "CLOUDINARY_CLOUD_NAME",
    !apiKey && "CLOUDINARY_API_KEY",
    !apiSecret && "CLOUDINARY_API_SECRET",
  ].filter((value): value is string => Boolean(value));

  if (missing.length) {
    throw new CloudinaryStorageError(
      `Cloudinary setup is incomplete. Missing: ${missing.join(", ")}.`,
      503,
    );
  }

  return { cloudName: cloudName!, apiKey: apiKey!, apiSecret: apiSecret! };
}

export function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  // Compare against the Host header: a proxy or a 0.0.0.0 bind can change
  // request.url while the browser still uses the public host.
  const host = request.headers.get("host") ?? new URL(request.url).host;
  if (!origin || new URL(origin).host !== host) {
    throw new CloudinaryStorageError("Uploads must come from the Polaris origin.", 403);
  }
}

export function assertUploadRateLimit(request: Request) {
  const address =
    request.headers.get("x-real-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "local";
  const now = Date.now();
  const recent = (uploadWindows.get(address) ?? []).filter((time) => now - time < 60_000);
  if (recent.length >= 5) {
    throw new CloudinaryStorageError("Upload limit reached. Try again in a minute.", 429);
  }
  recent.push(now);
  uploadWindows.set(address, recent);
}

export function sha256(bytes: Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex");
}

function signUploadParameters(
  parameters: Record<string, string>,
  apiSecret: string,
) {
  const canonical = Object.entries(parameters)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
  return createHash("sha1").update(`${canonical}${apiSecret}`).digest("hex");
}

export function cloudinaryAssetUrl(
  credentials: CloudinaryCredentials,
  resourceType: CloudinaryResourceType,
  publicId: string,
) {
  const path = publicId.split("/").map(encodeURIComponent).join("/");
  return `https://res.cloudinary.com/${encodeURIComponent(credentials.cloudName)}/${resourceType}/upload/${path}`;
}

export async function uploadCloudinaryAsset({
  credentials,
  resourceType,
  publicId,
  bytes,
  contentType,
  fileName,
}: {
  credentials: CloudinaryCredentials;
  resourceType: CloudinaryResourceType;
  publicId: string;
  bytes: Buffer;
  contentType: string;
  fileName: string;
}) {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signedParameters = { overwrite: "true", public_id: publicId, timestamp };
  const form = new FormData();
  const fileBuffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(fileBuffer).set(bytes);
  form.set("file", new Blob([fileBuffer], { type: contentType }), fileName);
  form.set("api_key", credentials.apiKey);
  form.set("overwrite", signedParameters.overwrite);
  form.set("public_id", publicId);
  form.set("timestamp", timestamp);
  form.set("signature", signUploadParameters(signedParameters, credentials.apiSecret));

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(credentials.cloudName)}/${resourceType}/upload`,
    { method: "POST", body: form, cache: "no-store" },
  );
  const result = (await response.json().catch(() => null)) as CloudinaryUploadResult | null;
  if (
    !response.ok ||
    typeof result?.public_id !== "string" ||
    typeof result.secure_url !== "string"
  ) {
    const message =
      typeof result?.error?.message === "string"
        ? result.error.message
        : "Cloudinary rejected the upload.";
    throw new CloudinaryStorageError(message, 502);
  }

  const secureUrl = new URL(result.secure_url);
  if (
    secureUrl.protocol !== "https:" ||
    secureUrl.hostname !== "res.cloudinary.com" ||
    !secureUrl.pathname.startsWith(`/${credentials.cloudName}/${resourceType}/upload/`)
  ) {
    throw new CloudinaryStorageError("Cloudinary returned an unexpected asset URL.", 502);
  }

  return {
    publicId: result.public_id,
    secureUrl: result.secure_url,
    bytes: typeof result.bytes === "number" ? result.bytes : bytes.byteLength,
    format: typeof result.format === "string" ? result.format : null,
  };
}

export async function readCloudinaryAsset({
  credentials,
  resourceType,
  publicId,
}: {
  credentials: CloudinaryCredentials;
  resourceType: CloudinaryResourceType;
  publicId: string;
}) {
  const response = await fetch(cloudinaryAssetUrl(credentials, resourceType, publicId), {
    cache: "no-store",
    redirect: "error",
  });
  if (!response.ok) {
    throw new CloudinaryStorageError(
      `Cloudinary public readback failed with HTTP ${response.status}.`,
      502,
    );
  }

  return {
    bytes: Buffer.from(await response.arrayBuffer()),
    contentType: response.headers.get("content-type") ?? "application/octet-stream",
  };
}

export async function verifyCloudinaryReadback({
  credentials,
  resourceType,
  publicId,
  expectedBytes,
}: {
  credentials: CloudinaryCredentials;
  resourceType: CloudinaryResourceType;
  publicId: string;
  expectedBytes: Buffer;
}) {
  const result = await readCloudinaryAsset({ credentials, resourceType, publicId });
  if (sha256(result.bytes) !== sha256(expectedBytes)) {
    throw new CloudinaryStorageError("Cloudinary readback did not match the uploaded content.", 502);
  }
}

export function cloudinaryRouteError(error: unknown) {
  if (error instanceof CloudinaryStorageError) {
    return Response.json({ status: "error", reason: error.message }, { status: error.status });
  }
  const message = error instanceof Error ? error.message : "Cloudinary request failed.";
  return Response.json({ status: "error", reason: message }, { status: 502 });
}