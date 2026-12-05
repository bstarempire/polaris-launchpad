"use client";

import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";

type Readiness = {
  target: { hosting: string; database: string };
  mode: string;
  database: {
    runtimeConfigured: boolean;
    directConfigured: boolean;
    missing: string[];
    invalid: string[];
    connection: "not-checked" | "reachable" | "unreachable";
    migration: "not-checked" | "applied" | "pending" | "unknown";
  };
  storage: {
    provider: string;
    credentialsConfigured: boolean;
    missing: string[];
    connection: "not-tested";
  };
  hosting: { connected: boolean; status: string; message: string; url?: string };
  persistence: { status: string; message: string };
  checkedAt: string;
};

async function fetchReadiness(): Promise<Readiness> {
  const response = await fetch("/api/operator/deployment/status", {
    cache: "no-store",
  });
  const result = (await response.json()) as Readiness;
  if (!response.ok) {
    throw new Error("The deployment readiness check failed.");
  }
  return result;
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error
    ? cause.message
    : "The deployment readiness check failed.";
}

function StatusCard({
  title,
  status,
  children,
}: {
  title: string;
  status: string;
  children: ReactNode;
}) {
  return (
    <article className="deployment-status-card">
      <div>
        <h3>{title}</h3>
        <span className={`deployment-status ${status}`}>{status.replaceAll("-", " ")}</span>
      </div>
      <div className="deployment-status-detail">{children}</div>
    </article>
  );
}

export default function DeploymentSetup() {
  const [readiness, setReadiness] = useState<Readiness | null>(null);
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);

  const checkReadiness = useCallback(async () => {
    setChecking(true);
    setError("");
    try {
      setReadiness(await fetchReadiness());
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void fetchReadiness()
      .then((result) => {
        if (active) setReadiness(result);
      })
      .catch((cause: unknown) => {
        if (active) setError(errorMessage(cause));
      });
    return () => {
      active = false;
    };
  }, []);

  const localDemo =
    readiness !== null &&
    !readiness.database.runtimeConfigured &&
    process.env.NODE_ENV !== "production";
  const databaseStatus =
    readiness?.database.connection === "reachable"
      ? "connected"
      : readiness?.database.connection === "unreachable"
        ? "unreachable"
        : localDemo
          ? "local-demo"
          : "missing";
  const migrationStatus =
    readiness?.database.migration === "applied"
      ? "applied"
      : readiness?.database.migration === "pending"
        ? "pending"
        : readiness?.database.migration === "unknown"
          ? "unknown"
          : "not-checked";
  const storageStatus = readiness?.storage.credentialsConfigured
    ? "configured"
    : "missing";

  return (
    <section
      className="deployment-setup setup-panel"
      aria-labelledby="deployment-title"
    >
      <div className="deployment-intro">
        <div>
          <span className="eyebrow">STAGE 3 · DEPLOYMENT PREPARATION</span>
          <h2 id="deployment-title">Vercel + Supabase PostgreSQL</h2>
          <p>
            Target selected. This check is read-only: it does not provision
            services, apply migrations, or publish the app.
          </p>
        </div>
        <span className="role-badge">Mode: LIVE</span>
      </div>

      <div className="deployment-status-grid" aria-live="polite">
        <StatusCard title="Supabase connection" status={databaseStatus}>
          {readiness ? (
            <>
              {databaseStatus === "local-demo" ? (
                <p>
                  No database URL is set. This local preview does not represent
                  production persistence.
                </p>
              ) : (
                <>
                  <p>
                    Runtime URL:{" "}
                    {readiness.database.runtimeConfigured
                      ? "configured"
                      : "missing"}
                    {" · "}Migration URL:{" "}
                    {readiness.database.directConfigured
                      ? "configured"
                      : "missing"}
                  </p>
                  {readiness.database.missing.length > 0 && (
                    <p>
                      Missing:{" "}
                      {readiness.database.missing.map((name) => (
                        <code key={name}>{name}</code>
                      ))}
                    </p>
                  )}
                  {readiness.database.invalid.length > 0 && (
                    <p>
                      Invalid PostgreSQL URL format:{" "}
                      {readiness.database.invalid.map((name) => (
                        <code key={name}>{name}</code>
                      ))}
                    </p>
                  )}
                </>
              )}
            </>
          ) : (
            <p>Checking server-side database configuration…</p>
          )}
        </StatusCard>

        <StatusCard title="Prisma migration" status={migrationStatus}>
          <p>
            {migrationStatus === "applied"
              ? "The initial schema migration is recorded in this database."
              : migrationStatus === "pending"
                ? "The database is reachable, but the initial migration has not been applied."
                : "Migration state is not verified. Configure both database URLs and run the reviewed migration."}
          </p>
          <code>npm run db:migrate:status</code>
        </StatusCard>

        <StatusCard title="Cloudinary storage" status={storageStatus}>
          {readiness ? (
            <>
              <p>
                {readiness.storage.credentialsConfigured
                  ? "Server-side variables are present; connection is not tested by this read-only check."
                  : "Set all three server-only variables if Cloudinary is the selected media provider."}
              </p>
              {readiness.storage.missing.length > 0 && (
                <p>
                  Missing:{" "}
                  {readiness.storage.missing.map((name) => (
                    <code key={name}>{name}</code>
                  ))}
                </p>
              )}
            </>
          ) : (
            <p>Checking storage configuration…</p>
          )}
        </StatusCard>

        <StatusCard title="Vercel deployment" status={readiness?.hosting.status ?? "checking"}>
          <p>{readiness?.hosting.message ?? "Checking deployment setup…"}</p>
          {readiness?.hosting.url && (
            <p>
              <a href={readiness.hosting.url} target="_blank" rel="noreferrer">
                Open live deployment
              </a>
            </p>
          )}
        </StatusCard>

        <StatusCard title="Application persistence" status={readiness?.persistence.status ?? "checking"}>
          <p>{readiness?.persistence.message ?? "Checking persistence setup…"}</p>
          <p>
            Browser storage is limited to local preferences and drafts; the
            production server does not write JSON files.
          </p>
        </StatusCard>
      </div>

      <div className="deployment-env">
        <div>
          <h3>Vercel environment variables</h3>
          <p>
            Add these in Project Settings → Environment Variables. Keep all
            database and Cloudinary values server-only; never use a{" "}
            <code>NEXT_PUBLIC_</code> prefix for secrets.
          </p>
          <ul>
            <li>
              <code>DATABASE_URL</code> — Supabase pooler URL for serverless
              runtime connections.
            </li>
            <li>
              <code>DIRECT_URL</code> — Supabase direct/session URL for Prisma
              migrations.
            </li>
            <li>
              <code>CLOUDINARY_CLOUD_NAME</code>,{" "}
              <code>CLOUDINARY_API_KEY</code>,{" "}
              <code>CLOUDINARY_API_SECRET</code> — required only when
              Cloudinary is selected for media storage.
            </li>
          </ul>
        </div>
        <div className="deployment-commands">
          <b>Migration workflow</b>
          <code>npm run db:migrate:status</code>
          <code>npm run db:migrate:deploy</code>
          <small>
            Use the direct Supabase connection for the reviewed migration.
            These commands are not run automatically during local startup or
            build.
          </small>
        </div>
      </div>

      <div className="deployment-actions">
        <button onClick={() => void checkReadiness()} disabled={checking}>
          {checking ? "Checking…" : "Check readiness"}
        </button>
        <span>
          {readiness
            ? `Checked ${new Date(readiness.checkedAt).toLocaleString()}`
            : "No readiness result yet"}
        </span>
      </div>

      {error && (
        <div className="storage-test error" role="alert">
          <b>Readiness check failed</b>
          <p>{error}</p>
        </div>
      )}

      <div className="storage-test setup-required" role="status">
        <b>Vercel auto-deployment</b>
        <p>
          The live deployment is connected to this repository. Pushing a
          verified commit to the deployment branch triggers Vercel redeployment.
        </p>
      </div>
    </section>
  );
}
