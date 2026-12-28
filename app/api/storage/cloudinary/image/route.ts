import {
  assertSameOrigin,
  assertUploadRateLimit,
  cloudinaryRouteError,
  CloudinaryStorageError,
  getCloudinaryCredentials,
  MAX_CLOUDINARY_IMAGE_BYTES,
  readCloudinaryAsset,
  sha256,
  uploadCloudinaryAsset,
  verifyCloudinaryReadback,
} from "../../../../../lib/storage/cloudinary";
import { assertWalletUploadAuthorization } from "../../../../../lib/storage/upload-auth";

const IMAGE_PUBLIC_ID = /^polaris\/images\/[a-f0-9]{64}$/;

function checkImageContentType(contentType: string, bytes: Buffer) {
  const isPng =
    contentType === "image/png" &&
    bytes.length >= 8 &&
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const isJpeg =
    contentType === "image/jpeg" &&
    bytes.length >= 3 &&
    bytes[0] === 255 &&
    bytes[1] === 216 &&
    bytes[2] === 255;
  if (!isPng && !isJpeg) {
    throw new CloudinaryStorageError("Choose a valid PNG or JPEG image.", 415);
  }
  return isPng ? "png" : "jpg";
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    assertUploadRateLimit(request);

    const contentLength = Number(request.headers.get("content-length") ?? 0);
    if (contentLength > MAX_CLOUDINARY_IMAGE_BYTES + 1024 * 1024) {
      throw new CloudinaryStorageError("Image exceeds the 10 MB limit.", 413);
    }

    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      throw new CloudinaryStorageError("Select an image file to upload.", 400);
    }
    if (file.size === 0 || file.size > MAX_CLOUDINARY_IMAGE_BYTES) {
      throw new CloudinaryStorageError("Image must be between 1 byte and 10 MB.", 413);
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const extension = checkImageContentType(file.type, bytes);
    const contentSha256 = sha256(bytes);
    await assertWalletUploadAuthorization(request, contentSha256);
    const publicId = `polaris/images/${contentSha256}`;
    const credentials = getCloudinaryCredentials();
    const asset = await uploadCloudinaryAsset({
      credentials,
      resourceType: "image",
      publicId,
      bytes,
      contentType: file.type,
      fileName: `upload.${extension}`,
    });
    await verifyCloudinaryReadback({
      credentials,
      resourceType: "image",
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
    if (!IMAGE_PUBLIC_ID.test(publicId)) {
      throw new CloudinaryStorageError("Provide a Polaris image public ID.", 400);
    }
    const asset = await readCloudinaryAsset({
      credentials: getCloudinaryCredentials(),
      resourceType: "image",
      publicId,
    });
    if (!asset.contentType.startsWith("image/")) {
      throw new CloudinaryStorageError("Cloudinary returned a non-image asset.", 502);
    }
    return new Response(asset.bytes, {
      headers: {
        "Content-Type": asset.contentType,
        "Cache-Control": "public, max-age=3600, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return cloudinaryRouteError(error);
  }
}