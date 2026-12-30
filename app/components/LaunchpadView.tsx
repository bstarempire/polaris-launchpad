"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "./Polaris";

type LaunchpadCard = {
  address: string;
  curveAddress: string;
  creatorAddress: string;
  configId: string;
  status: string;
  name: string;
  symbol: string;
  quoteSymbol: string;
  raised: string | null;
  hardCap: string | null;
  exchangeRate: string | null;
  percent: number | null;
  verified: boolean;
  reason: string | null;
};

type LaunchpadResponse = {
  status: "ready" | "blocked";
  items?: LaunchpadCard[];
  totals?: { launches: number; live: number; featured: number };
  reason?: string;
  error?: string;
  executionNote?: string;
};

function statusText(launch: LaunchpadCard) {
  if (launch.status === "ACTIVE") return "Live";
  if (launch.status === "MIGRATION_READY") return "Ready to graduate";
  if (launch.status === "MIGRATED") return "Launch Concluded";
  return "Ended";
}

function statusTone(launch: LaunchpadCard) {
  if (launch.status === "ACTIVE") return "live";
  if (launch.status === "MIGRATION_READY") return "soon";
  return "done";
}

export default function LaunchpadView() {
  const [state, setState] = useState<"loading" | "ready" | "blocked">("loading");
  const [data, setData] = useState<LaunchpadResponse | null>(null);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setState("loading");
      setError("");
      try {
        const response = await fetch("/api/live/launchpad", { cache: "no-store", signal: controller.signal });
        const body = (await response.json()) as LaunchpadResponse;
        if (!response.ok || body.status !== "ready") {
          throw new Error(body.reason || body.error || "The launch index did not answer.");
        }
        if (controller.signal.aborted) return;
        setData(body);
        setState("ready");
      } catch (cause) {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : "The launch index did not answer.");
        setState("blocked");
      }
    }
    void load();
    return () => controller.abort();
  }, [reloadKey]);

  const items = data?.items ?? [];
  const totals = data?.totals ?? { launches: 0, live: 0, featured: 0 };

  return (
    <div className="page launchpad-page">
      <section className="launchpad-head">
        <span className="eyebrow">TOKEN LAUNCHPAD</span>
        <h1>Token Launchpad</h1>
        <p>
          Discover, audit, and participate in verified token launches. Early access with automated
          distribution.
        </p>
        <div className="launchpad-actions">
          <Link className="home-cta primary" href="/create">
            Create a Token
          </Link>
          <Link className="home-cta secondary" href="/launches">
            All launches
          </Link>
        </div>
      </section>

      <section className="launchpad-stats" aria-label="Launch totals">
        <div className="launchpad-stat">
          <span>Total Launches</span>
          <b>{state === "ready" ? totals.launches : 0}</b>
          <small>{state === "blocked" ? "Index unavailable. Counts show 0 until the next read." : "Factory launches in the scanned range"}</small>
        </div>
        <div className="launchpad-stat">
          <span>Featured Launches</span>
          <b>{state === "ready" ? totals.featured : 0}</b>
          <small>Three newest indexed launches</small>
        </div>
        <div className="launchpad-stat">
          <span>Live Launches</span>
          <b>{state === "ready" ? totals.live : 0}</b>
          <small>Curve is trading now</small>
        </div>
      </section>

      <section className="launchpad-section" aria-labelledby="launchpad-all">
        <div className="launchpad-section-head">
          <h2 id="launchpad-all">All Launches</h2>
          {data?.executionNote && <small>{data.executionNote}</small>}
        </div>

        {state === "loading" && (
          <div className="empty-state">
            <b>Reading launches and curve state</b>
            <p>Each card checks its V4 curve on GIWA Sepolia. No sample launch is shown.</p>
          </div>
        )}

        {state === "blocked" && (
          <div className="empty-state blocked">
            <b>Launchpad data is unavailable</b>
            <p>{error}</p>
            <div className="empty-actions">
              <button onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
            </div>
          </div>
        )}

        {state === "ready" && items.length === 0 && (
          <div className="empty-state">
            <b>No launch in the index yet</b>
            <p>The index is ready and holds no V4 launch. Create the first one.</p>
            <div className="empty-actions">
              <Link className="home-cta primary" href="/create">
                Create a Token
              </Link>
            </div>
          </div>
        )}

        {state === "ready" && items.length > 0 && (
          <div className="launchpad-grid">
            {items.map((launch) => (
              <article className="launch-card" key={launch.address}>
                <div className="launch-card-top">
                  <span className="launch-logo" aria-hidden="true">
                    {(launch.symbol || launch.name || "?").slice(0, 1).toUpperCase()}
                  </span>
                  <div className="launch-card-name">
                    <b>{launch.name || "Name unavailable"}</b>
                    <small>{launch.symbol ? `$${launch.symbol}` : `${launch.address.slice(0, 6)}…${launch.address.slice(-4)}`}</small>
                  </div>
                  <span className={`launch-status ${statusTone(launch)}`}>{statusText(launch)}</span>
                </div>

                <div className="launch-progress">
                  <div className="launch-progress-row">
                    <span>Raised</span>
                    <b>
                      {launch.raised ? `${launch.raised} ${launch.quoteSymbol || "WETH"}` : "Unavailable"}
                    </b>
                  </div>
                  <div className="launch-bar">
                    <span style={{ width: `${launch.percent ?? 0}%` }} />
                  </div>
                  <small>{launch.percent === null ? "No curve read" : `${launch.percent}% of the hard cap`}</small>
                </div>

                <dl className="launch-metrics">
                  <div>
                    <dt>Soft Cap</dt>
                    <dd title="The on-chain Config has no soft-cap field.">Not in Config</dd>
                  </div>
                  <div>
                    <dt>Hard Cap</dt>
                    <dd>{launch.hardCap ? `${launch.hardCap} ${launch.quoteSymbol || "WETH"}` : "Not in Config"}</dd>
                  </div>
                  <div>
                    <dt>Exchange Rate</dt>
                    <dd>{launch.exchangeRate ? `${launch.exchangeRate} / ${launch.quoteSymbol || "WETH"}` : "Not in Config"}</dd>
                  </div>
                </dl>

                {!launch.verified && launch.reason && <p className="launch-reason">{launch.reason}</p>}

                <Link className="launch-details" href={`/launch/91342/${launch.address}`}>
                  View Details
                </Link>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export function LaunchpadScreen() {
  return (
    <AppShell>
      <LaunchpadView />
    </AppShell>
  );
}
