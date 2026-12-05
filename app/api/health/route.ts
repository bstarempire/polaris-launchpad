import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { inspectPostgres } from "../../../lib/db/status";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const hasDatabaseConfiguration =
    Boolean(process.env.DATABASE_URL?.trim()) ||
    Boolean(process.env.DIRECT_URL?.trim());

  if (!hasDatabaseConfiguration && process.env.NODE_ENV !== "production") {
    const dir = path.join(process.cwd(), "data");
    fs.mkdirSync(dir, { recursive: true });
    return NextResponse.json({
      status: "ready",
      mode: "DEMO",
      database: "local-json",
      storage: "local-filesystem",
      worker: "not-required-for-local-demo",
      time: new Date().toISOString(),
    });
  }

  const database = await inspectPostgres();
  return NextResponse.json(
    {
      status: "blocked",
      mode: "DEMO",
      database,
      storage: "not-verified",
      worker: "not-configured",
      persistence: "Prisma schema prepared; application data adapters not integrated",
      time: new Date().toISOString(),
    },
    { status: 503 },
  );
}
