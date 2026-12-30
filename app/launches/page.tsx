"use client";

import Link from "next/link";
import { useContext, useEffect, useMemo, useState } from "react";
import { AppShell, WalletContext } from "../components/Polaris";
import { LiveLaunchCard, type LiveLaunchRecord } from "../components/TokenCard";

type LiveLaunchResponse = {
  status: "ready" | "blocked";
  reason?: string;
  error?: string;
  items?: LiveLaunchRecord[];
  coverage?: { fromBlock: string; toBlock: string; complete: boolean };
  verifiedNote?: string;
  executionNote?: string;
};

const FILTERS = ["All", "Live", "Upcoming", "Graduated", "Verified", "Mine"] as const;
type Filter = (typeof FILTERS)[number];

export default function LaunchesPage() {
  return (
    <AppShell>
      <LaunchesContent />
    </AppShell>
  );
}

function LaunchesContent() {
  const wallet = useContext(WalletContext);
  const [filter, setFilter] = useState<Filter>("All");
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<LiveLaunchRecord[]>([]);
  const [coverage, setCoverage] = useState<LiveLaunchResponse["coverage"]>();
  const [verifiedNote, setVerifiedNote] = useState("");
  const [executionNote, setExecutionNote] = useState("");
  const [state, setState] = useState<"loading" | "ready" | "blocked">("loading");
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 45000);
    async function load() {
      setState("loading");
      setError("");
      try {
        const response = await fetch("/api/live/launches", { cache: "no-store", signal: controller.signal });
        const body = (await response.json()) as LiveLaunchResponse;
        if (!response.ok || body.status !== "ready") {
          throw new Error(body.reason || body.error || "The launch index did not answer.");
        }
        if (controller.signal.aborted) return;
        setItems(body.items ?? []);
        setCoverage(body.coverage);
        setVerifiedNote(body.verifiedNote ?? "");
        setExecutionNote(body.executionNote ?? "");
        setState("ready");
      } catch (cause) {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : "The launch index did not answer.");
        setState("blocked");
      }
    }
    void load();
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [reloadKey]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return items.filter((launch) => {
      const text = `${launch.name ?? ""} ${launch.symbol ?? ""} ${launch.address}`.toLowerCase();
      if (needle && !text.includes(needle)) return false;
      if (filter === "Live") return launch.status === "ACTIVE" || launch.curveStatus === 1;
      if (filter === "Graduated") return launch.status === "MIGRATED" || launch.curveStatus === 3;
      if (filter === "Verified") return launch.verified === true;
      if (filter === "Mine") return Boolean(wallet.address) && launch.creatorAddress.toLowerCase() === wallet.address.toLowerCase();
      return true;
    });
  }, [items, query, filter, wallet.address]);

  const liveCount = items.filter((launch) => launch.status === "ACTIVE" || launch.curveStatus === 1).length;
  const graduatedCount = items.filter((launch) => launch.status === "MIGRATED" || launch.curveStatus === 3).length;
  const verifiedCount = items.filter((launch) => launch.verified === true).length;

  return (
    <div className="page discover-page">
      <section className="launchpad-head">
        <span className="eyebrow">LAUNCHES · GIWA SEPOLIA</span>
        <h1>Launches</h1>
        <p>Browse every launch the factory index found on GIWA Sepolia. Open a launch to trade it on the Trade tab.</p>
        <div className="launchpad-actions">
          <Link className="home-cta primary" href="/create">Create Token</Link>
          <Link className="home-cta secondary" href="/trade">Open Trade</Link>
        </div>
      </section>

      <section className="launchpad-stats" aria-label="Launch totals">
        <div className="launchpad-stat"><span>Indexed launches</span><b>{state === "ready" ? items.length : "—"}</b></div>
        <div className="launchpad-stat"><span>Live curves</span><b>{state === "ready" ? liveCount : "—"}</b></div>
        <div className="launchpad-stat"><span>Graduated</span><b>{state === "ready" ? graduatedCount : "—"}</b></div>
        <div className="launchpad-stat"><span>Verified reads</span><b>{state === "ready" ? verifiedCount : "—"}</b></div>
      </section>

      <section className="feed">
        <div className="discover-controls">
          <input
            className="discover-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search name, ticker or address"
            aria-label="Search launches"
          />
          <div className="filter-chips" role="tablist" aria-label="Launch filters">
            {FILTERS.map((item) => (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={filter === item}
                className={`filter-chip${filter === item ? " active" : ""}`}
                onClick={() => setFilter(item)}
              >
                {item}
              </button>
            ))}
          </div>
        </div>

        {state === "loading" && <div className="live-status">Reading the launch index from GIWA Sepolia… No sample records are shown.</div>}
        {state === "blocked" && (
          <div className="live-status blocked">
            <b>Launch index unavailable</b>
            <p>{error}</p>
            <button className="secondary-button" onClick={() => setReloadKey((key) => key + 1)}>Retry live index</button>
          </div>
        )}
        {state === "ready" && filter === "Upcoming" && (
          <div className="empty-state">
            <b>No upcoming launches</b>
            <p>The GIWA launch factory has no scheduled launch feature. A launch appears here when it is created on-chain.</p>
          </div>
        )}
        {state === "ready" && filter === "Mine" && !wallet.address && (
          <div className="empty-state">
            <b>Connect a wallet to see your launches</b>
            <p>Your launches are filtered by the connected wallet address.</p>
          </div>
        )}
        {state === "ready" && filter !== "Upcoming" && !(filter === "Mine" && !wallet.address) && filtered.length === 0 && (
          <div className="empty-state">
            <b>No indexed launch matches this view</b>
            <p>{items.length === 0 ? "The index is ready and holds no launch in the scanned range." : "Change the search text or choose another filter."}</p>
            <div className="empty-actions">
              <button onClick={() => { setFilter("All"); setQuery(""); }}>Clear filters</button>
              <button onClick={() => setReloadKey((key) => key + 1)}>Refresh live index</button>
            </div>
          </div>
        )}
        {state === "ready" && filter !== "Upcoming" && filtered.length > 0 && (
          <>
            <p className="panel-note">
              {filtered.length} of {items.length} indexed launches.
              {coverage ? ` Scan covers blocks ${coverage.fromBlock}–${coverage.toBlock}${coverage.complete ? "" : " (partial backfill)"}.` : ""}
              {executionNote ? ` ${executionNote}` : ""}
              {verifiedNote ? ` ${verifiedNote}` : ""}
            </p>
            <div className="token-grid">
              {filtered.map((launch) => <LiveLaunchCard launch={launch} key={launch.address} />)}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
