import { NextResponse } from "next/server";
import { inspectPostgres } from "../../../../../lib/db/status";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const database = await inspectPostgres();
  const deploymentHost =
    process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() || "polarispad.vercel.app";
  const deploymentUrl = deploymentHost.startsWith("http")
    ? deploymentHost
    : `https://${deploymentHost}`;
  const databaseReady =
    database.runtimeConfigured &&
    database.connection === "reachable" &&
    database.migration === "applied";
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
      mode: "LIVE",
      database,
      storage: {
        provider: "Cloudinary",
        credentialsConfigured: storageMissing.length === 0,
        missing: storageMissing,
        connection: "not-tested",
      },
      hosting: {
        connected: true,
        status: "deployed",
        url: deploymentUrl,
        message: `Live Vercel deployment: ${deploymentUrl}`,
      },
      persistence: {
        status: databaseReady ? "connected" : "blocked",
        message: databaseReady
          ? "Supabase PostgreSQL is the primary production store; production does not fall back to local JSON."
          : "Supabase PostgreSQL must be reachable with its initial migration applied; production does not fall back to local JSON.",
      },
      checkedAt: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
