import { prisma } from "./prisma";

const initialMigration = "20260601000000_initial_polaris";

export type DatabaseReadiness = {
  runtimeConfigured: boolean;
  directConfigured: boolean;
  missing: string[];
  invalid: string[];
  connection: "not-checked" | "reachable" | "unreachable";
  migration: "not-checked" | "applied" | "pending" | "unknown";
};

function isPostgresUrl(value: string | undefined): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    return (
      (url.protocol === "postgres:" || url.protocol === "postgresql:") &&
      url.hostname.length > 0
    );
  } catch {
    return false;
  }
}

export async function inspectPostgres(): Promise<DatabaseReadiness> {
  const runtimeUrl = process.env.DATABASE_URL?.trim() || "";
  const directUrl = process.env.DIRECT_URL?.trim() || "";
  const missing = [
    !runtimeUrl ? "DATABASE_URL" : null,
    !directUrl ? "DIRECT_URL" : null,
  ].filter((value): value is string => value !== null);
  const invalid = [
    runtimeUrl && !isPostgresUrl(runtimeUrl) ? "DATABASE_URL" : null,
    directUrl && !isPostgresUrl(directUrl) ? "DIRECT_URL" : null,
  ].filter((value): value is string => value !== null);

  const result: DatabaseReadiness = {
    runtimeConfigured: Boolean(runtimeUrl),
    directConfigured: Boolean(directUrl),
    missing,
    invalid,
    connection: "not-checked",
    migration: "not-checked",
  };

  if (!runtimeUrl || invalid.includes("DATABASE_URL")) return result;

  try {
    await prisma.$queryRaw`SELECT 1`;
    result.connection = "reachable";
  } catch (error) {
    console.error("Supabase database readiness probe failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    result.connection = "unreachable";
    return result;
  }

  try {
    const rows = await prisma.$queryRaw<Array<{ migration_name: string }>>`
      SELECT "migration_name"
      FROM "_prisma_migrations"
      WHERE "migration_name" = ${initialMigration}
        AND "finished_at" IS NOT NULL
        AND "rolled_back_at" IS NULL
      LIMIT 1
    `;
    result.migration = rows.length > 0 ? "applied" : "pending";
  } catch (error) {
    console.error("Prisma migration metadata probe failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    result.migration = "unknown";
  }

  return result;
}
