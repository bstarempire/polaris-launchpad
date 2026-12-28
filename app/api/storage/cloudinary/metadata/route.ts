import {
  assertSameOrigin,
  assertUploadRateLimit,
  cloudinaryRouteError,
  CloudinaryStorageError,
  getCloudinaryCredentials,
  MAX_CLOUDINARY_METADATA_BYTES,
  readCloudinaryAsset,
  sha256,
  uploadCloudinaryAsset,
  verifyCloudinaryReadback,
} from "../../../../../lib/storage/cloudinary";
import { assertWalletUploadAuthorization } from "../../../../../lib/storage/upload-auth";

const METADATA_PUBLIC_ID = /^polaris\/metadata\/[a-f0-9]{64}\.json$/;

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    assertUploadRateLimit(request);

    const body = (await request.json()) as { metadata?: unknown };
    if (
      !body.metadata ||
      typeof body.metadata !== "object" ||
      Array.isArray(body.metadata)
    ) {
      throw new CloudinaryStorageError("Metadata must be a JSON object.", 400);
    }

    const serialized = JSON.stringify(body.metadata);
    const bytes = Buffer.from(serialized, "utf8");
    if (bytes.byteLength > MAX_CLOUDINARY_METADATA_BYTES) {
      throw new CloudinaryStorageError("Metadata exceeds the 64 KB limit.", 413);
    }

    const contentSha256 = sha256(bytes);
    await assertWalletUploadAuthorization(request, contentSha256);
    const publicId = `polaris/metadata/${contentSha256}.json`;
    const credentials = getCloudinaryCredentials();
    const asset = await uploadCloudinaryAsset({
      credentials,
      resourceType: "raw",
      publicId,
      bytes,
      contentType: "application/json",
      fileName: "metadata.json",
    });
    await verifyCloudinaryReadback({
      credentials,
      resourceType: "raw",
      publicId,
      expectedBytes: bytes,
    });

    return Response.json({
      status: "ready",
      ...asset,
      readbackVerified: true,
      contentSha256: sha256(bytes),
    });
  } catch (error) {
    return cloudinaryRouteError(error);
  }
}

export async function GET(request: Request) {
  try {
    const publicId = new URL(request.url).searchParams.get("publicId") ?? "";
    if (!METADATA_PUBLIC_ID.test(publicId)) {
      throw new CloudinaryStorageError("Provide a Polaris metadata public ID.", 400);
    }
    const asset = await readCloudinaryAsset({
      credentials: getCloudinaryCredentials(),
      resourceType: "raw",
      publicId,
    });
    const metadata = JSON.parse(asset.bytes.toString("utf8")) as unknown;
    if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
      throw new CloudinaryStorageError("Stored metadata is not a JSON object.", 502);
    }
    return Response.json(metadata, {
      headers: { "Cache-Control": "public, max-age=3600, immutable" },
    });
  } catch (error) {
    return cloudinaryRouteError(error);
  }
}