import { NextResponse } from "next/server";
import { inspectPostgres } from "../../../../../lib/db/status";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const database = await inspectPostgres();
  const storageMissing = [
    !process.env.CLOUDINARY_CLOUD_NAME?.trim() ? "CLOUDINARY_CLOUD_NAME" : null,
    !process.env.CLOUDINARY_API_KEY?.trim() ? "CLOUDINARY_API_KEY" : null,
    !process.env.CLOUDINARY_API_SECRET?.trim() ? "CLOUDINARY_API_SECRET" : null,
  ].filter((value): value is string => value !== null);

  return NextResponse.json(
    {
      target: {
        hosting: "Vercel",
        database: "Supabase PostgreSQL",
      },
      mode: "DEMO",
      database,
      storage: {
        provider: "Cloudinary",
        credentialsConfigured: storageMissing.length === 0,
        missing: storageMissing,
        connection: "not-tested",
      },
      hosting: {
        connected: false,
        status: "owner-action-required",
        message:
          "A Vercel project and authenticated deployment runner are not connected in this workspace.",
      },
      persistence: {
        status: "adapter-not-integrated",
        message:
          "The Prisma schema is prepared, but launch, transaction, and operator data still use the existing DEMO/browser or local-file paths.",
      },
      checkedAt: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
