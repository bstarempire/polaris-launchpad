"use client";

import Link from "next/link";
import { useContext, useEffect, useMemo, useState } from "react";
import { AppShell, WalletContext } from "../components/Polaris";
import { LiveLaunchCard, type LiveLaunchRecord } from "../components/TokenCard";
import { CardSkeletons, EmptyState, LoadingNote, RiskNote, usePersistentChoice } from "../components/States";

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
const FILTER_STORAGE_KEY = "polaris-launch-filter-v1";

export default function LaunchesPage() {
  return (
    <AppShell>
      <LaunchesContent />
    </AppShell>
  );
}

function LaunchesContent() {
  const wallet = useContext(WalletContext);
  const [filter, setFilter] = usePersistentChoice<Filter>(FILTER_STORAGE_KEY, "All", FILTERS);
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

  // Stats always show a number or a loader; a blocked index shows 0 with a note.
  const stats = [
    { label: "Indexed launches", value: items.length, note: "Factory launches found in the scanned range" },
    { label: "Live curves", value: liveCount, note: "Curves in the trading state now" },
    { label: "Graduated", value: graduatedCount, note: "Curves migrated to a pool" },
    { label: "Verified reads", value: verifiedCount, note: "Factory, metadata and curve all read" },
  ];

  return (
    <div className="page discover-page">
      <section className="launchpad-head">
        <span className="eyebrow">LAUNCHES · GIWA SEPOLIA</span>
        <h1>Launches</h1>
        <p>Browse every launch the factory index found on GIWA Sepolia. Open a launch to trade it on the Trade tab.</p>
        <div className="launchpad-actions">
          <Link className="home-cta primary" href="/create">Create Token</Link>
          <Link className="home-cta secondary" href="/trade">Open Trade</Link>
          <Link className="home-cta secondary" href="/help">How launches work</Link>
        </div>
      </section>

      <section className="launchpad-stats" aria-label="Launch totals">
        {stats.map((stat) => (
          <div className="launchpad-stat" key={stat.label}>
            <span>{stat.label}</span>
            {state === "loading"
              ? <b className="stat-loading" aria-busy="true"><i className="skeleton skeleton-number" aria-hidden="true" /></b>
              : <b>{state === "ready" ? stat.value : 0}</b>}
            <small>{state === "blocked" ? "Index unavailable now. Counts show 0 until the next read." : stat.note}</small>
          </div>
        ))}
      </section>

      <RiskNote context="Tokens created here are test tokens. Anyone can launch a token, and prices can move by a large amount." />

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
          {state === "ready" && (
            <p className="result-count" role="status">
              <b>{filtered.length}</b> {filtered.length === 1 ? "launch" : "launches"} shown
              {filtered.length !== items.length ? ` of ${items.length}` : ""}
              {filter !== "All" ? ` · filter: ${filter}` : ""}
              {query.trim() ? ` · search: “${query.trim()}”` : ""}
            </p>
          )}
        </div>

        {state === "loading" && (
          <>
            <LoadingNote label="Scanning the GIWA Sepolia launch index. No sample records are shown." />
            <CardSkeletons count={6} />
          </>
        )}
        {state === "blocked" && (
          <EmptyState icon="⚠" tone="blocked" title="Launch index unavailable" body={`${error} Retry to scan the index again.`}>
            <button className="home-cta primary" onClick={() => setReloadKey((key) => key + 1)}>Retry live index</button>
            <Link className="home-cta secondary" href="/help">View help</Link>
          </EmptyState>
        )}
        {state === "ready" && filter === "Upcoming" && (
          <EmptyState icon="◷" title="No scheduled launches" body="The GIWA launch factory has no scheduled launch feature. A new launch appears here as soon as it is created on-chain.">
            <Link className="home-cta primary" href="/create">Create a Token</Link>
            <Link className="home-cta secondary" href="/help#graduation">How graduation works</Link>
          </EmptyState>
        )}
        {state === "ready" && filter === "Mine" && !wallet.address && (
          <EmptyState icon="⬡" title="Connect a wallet to see your launches" body="Polaris filters launches by the connected wallet address. No wallet data is shown until you connect on GIWA Sepolia.">
            <button className="home-cta primary" onClick={() => wallet.connect()} disabled={wallet.connecting}>{wallet.connecting ? "Connecting…" : "Connect wallet"}</button>
            <Link className="home-cta secondary" href="/get-started">Get started</Link>
          </EmptyState>
        )}
        {state === "ready" && filter !== "Upcoming" && !(filter === "Mine" && !wallet.address) && filtered.length === 0 && (
          items.length === 0
            ? (
              <EmptyState icon="✦" title="No live launch yet" body="The index is ready and holds no launch in the scanned range on GIWA Sepolia. Be the first to launch a token.">
                <Link className="home-cta primary" href="/create">Create the first token</Link>
                <Link className="home-cta secondary" href="/help#create">How to create a token</Link>
              </EmptyState>
            )
            : (
              <EmptyState icon="⌕" title="No launch matches this view" body="Change the search text or choose another filter. The full index is still available.">
                <button className="home-cta primary" onClick={() => { setFilter("All"); setQuery(""); }}>Clear filters</button>
                <button className="home-cta secondary" onClick={() => setReloadKey((key) => key + 1)}>Refresh live index</button>
                <Link className="home-cta secondary" href="/help">View help</Link>
              </EmptyState>
            )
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
