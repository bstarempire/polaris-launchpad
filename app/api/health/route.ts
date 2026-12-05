import { NextResponse } from "next/server";
import { inspectPostgres } from "../../../lib/db/status";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const hasDatabaseConfiguration =
    Boolean(process.env.DATABASE_URL?.trim()) ||
    Boolean(process.env.DIRECT_URL?.trim());

  if (!hasDatabaseConfiguration && process.env.NODE_ENV !== "production") {
    return NextResponse.json({
      status: "ready",
      mode: "LIVE",
      database: "local-preview-only",
      storage: "local-filesystem",
      worker: "not-required-for-local-demo",
      time: new Date().toISOString(),
    });
  }

  const database = await inspectPostgres();
  const ready =
    database.runtimeConfigured &&
    database.connection === "reachable" &&
    database.migration === "applied";
  return NextResponse.json(
    {
      status: ready ? "ready" : "blocked",
      mode: "LIVE",
      database,
      storage: "not-verified",
      worker: "not-configured",
      persistence: ready
        ? "Supabase PostgreSQL is primary; production does not fall back to local JSON"
        : "Supabase PostgreSQL is required in production; local JSON fallback is disabled",
      time: new Date().toISOString(),
    },
    { status: ready ? 200 : 503 },
  );
}
