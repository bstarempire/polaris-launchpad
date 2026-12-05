import { NextResponse } from "next/server";

export async function POST(request: Request) {
  let body: { provider?: string } = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  if (body.provider !== "Cloudinary") {
    return NextResponse.json(
      { status: "blocked", reason: "Select Cloudinary before testing the connection." },
      { status: 400 },
    );
  }

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  const missing = [
    !cloudName ? "CLOUDINARY_CLOUD_NAME" : null,
    !apiKey ? "CLOUDINARY_API_KEY" : null,
    !apiSecret ? "CLOUDINARY_API_SECRET" : null,
  ].filter(Boolean);

  if (missing.length) {
    return NextResponse.json({
      status: "setup-required",
      provider: "Cloudinary",
      missing,
      reason: "Add the missing server-only variables to .env.local.",
    }, { status: 400 });
  }

  try {
    const authorization = Buffer.from(`${apiKey}:${apiSecret}`).toString("base64");
    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName!)}/ping`,
      {
        method: "GET",
        headers: {
          Accept: "application/json",
          Authorization: `Basic ${authorization}`,
        },
        cache: "no-store",
      },
    );
    const result = await response.json().catch(() => null) as { status?: string; error?: { message?: string } } | null;

    if (!response.ok || result?.status !== "ok") {
      return NextResponse.json({
        status: "error",
        provider: "Cloudinary",
        reason: result?.error?.message || "Cloudinary rejected the account credentials.",
      }, { status: 502 });
    }

    return NextResponse.json({
      status: "ready",
      provider: "Cloudinary",
      cloudName,
      checkedAt: new Date().toISOString(),
    });
  } catch (error) {
    return NextResponse.json({
      status: "error",
      provider: "Cloudinary",
      reason: error instanceof Error ? error.message : "Cloudinary connection failed.",
    }, { status: 502 });
  }
}
