"use client";

import Link from "next/link";
import { useContext, useEffect, useMemo, useState } from "react";
import {
  AppShell,
  LIVE_MODE_STORAGE_KEY,
  Metric,
  Progress,
  TOKENS,
  TokenMark,
  WalletContext,
  setStoredValue,
  useStoredValue,
} from "../components/Polaris";
import { LiveLaunchCard, TokenCard, type LiveLaunchRecord } from "../components/TokenCard";
import { StatusBadge } from "../components/ui";

type LiveLaunchResponse = {
  status: "ready" | "blocked";
  reason?: string;
  error?: string;
  items?: LiveLaunchRecord[];
  nextCursor?: string | null;
  executionNote?: string;
};

type LiveStatusResponse = {
  status: "ready" | "blocked";
  blockNumber?: string;
  reason?: string;
  error?: string;
};

const DEMO_TABS = ["New", "Trending", "Near graduation", "Graduated"] as const;
const LIVE_TABS = ["All", "Active (indexed)", "Ready to migrate", "Migrated"] as const;
const PHASES = ["Any phase", "Active curve", "Near graduation", "Graduated"] as const;
const SORTS = ["Newest", "Graduation progress", "Market cap"] as const;

function ageHours(age: string) {
  const value = Number.parseFloat(age);
  if (Number.isNaN(value)) return 0;
  return age.trim().endsWith("d") ? value * 24 : value;
}

function numberFrom(text: string) {
  const value = Number.parseFloat(text.replace(/[^0-9.-]/g, ""));
  return Number.isNaN(value) ? 0 : value;
}

export default function LaunchesPage() {
  return (
    <AppShell>
      <LaunchesContent />
    </AppShell>
  );
}

function LaunchesContent() {
  const wallet = useContext(WalletContext);
  const selectedMode = useStoredValue(LIVE_MODE_STORAGE_KEY, "live");
  const isLive = Boolean(wallet.address) || selectedMode === "live";
  const source = isLive ? "LIVE" : "DEMO";

  const [tab, setTab] = useState<(typeof DEMO_TABS)[number]>("New");
  const [sort, setSort] = useState<(typeof SORTS)[number]>("Newest");
  const [phase, setPhase] = useState<(typeof PHASES)[number]>("Any phase");
  const [minProgress, setMinProgress] = useState(0);
  const [view, setView] = useState("table");
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState(false);

  const [liveTab, setLiveTab] = useState<(typeof LIVE_TABS)[number]>("All");
  const [liveItems, setLiveItems] = useState<LiveLaunchRecord[]>([]);
  const [liveState, setLiveState] = useState<"idle" | "loading" | "ready" | "blocked">("idle");
  const [liveError, setLiveError] = useState("");
  const [executionNote, setExecutionNote] = useState("");
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [requestedCursor, setRequestedCursor] = useState<string | null>(null);
  const [liveBlock, setLiveBlock] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const needle = query.trim().toLowerCase();

  const demoItems = useMemo(() => {
    let items = TOKENS.filter((token) =>
      `${token.name} ${token.symbol} ${token.address}`.toLowerCase().includes(needle),
    );
    if (tab === "Trending") {
      items = [...items].sort((a, b) => numberFrom(b.change) - numberFrom(a.change));
    } else if (tab === "Near graduation") {
      items = items.filter((token) => token.phase === "Near graduation");
    } else if (tab === "Graduated") {
      items = items.filter((token) => token.phase === "Graduated");
    } else {
      items = [...items].sort((a, b) => ageHours(a.age) - ageHours(b.age));
    }
    if (phase !== "Any phase") items = items.filter((token) => token.phase === phase);
    items = items.filter((token) => token.progress >= minProgress);
    if (sort === "Graduation progress") items = [...items].sort((a, b) => b.progress - a.progress);
    if (sort === "Market cap") items = [...items].sort((a, b) => numberFrom(b.cap) - numberFrom(a.cap));
    return items;
  }, [needle, tab, phase, minProgress, sort]);

  const liveItemsFiltered = useMemo(() => {
    return liveItems.filter((launch) => {
      const text = `${launch.address} ${launch.curveAddress} ${launch.creatorAddress} ${launch.configId}`;
      if (!text.toLowerCase().includes(needle)) return false;
      if (liveTab === "Active (indexed)") return launch.status === "ACTIVE";
      if (liveTab === "Ready to migrate") return launch.status === "MIGRATION_READY";
      if (liveTab === "Migrated") return launch.status === "MIGRATED";
      return true;
    });
  }, [liveItems, liveTab, needle]);

  useEffect(() => {
    if (source !== "LIVE") return;
    const controller = new AbortController();
    let timedOut = false;
    const timeout = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 15000);
    async function load() {
      setLiveState("loading");
      setLiveError("");
      try {
        const url = new URL("/api/live/launches", window.location.origin);
        if (requestedCursor) url.searchParams.set("cursor", requestedCursor);
        const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
        const data = (await response.json()) as LiveLaunchResponse;
        if (!response.ok || data.status !== "ready") {
          throw new Error(data.reason || data.error || "Live launch index read failed.");
        }
        const incoming = data.items || [];
        setLiveItems((current) => {
          const merged = requestedCursor ? [...current, ...incoming] : incoming;
          return Array.from(new Map(merged.map((item) => [item.address.toLowerCase(), item])).values());
        });
        setNextCursor(data.nextCursor || null);
        setExecutionNote(data.executionNote || "");
        setLiveState("ready");
      } catch (error) {
        if (timedOut) {
          setLiveError("The launch index did not answer within 15 seconds. Try the retry button.");
          setLiveState("blocked");
          return;
        }
        if (controller.signal.aborted) return;
        setLiveError(error instanceof Error ? error.message : "Live launch index read failed.");
        setLiveState("blocked");
      }
    }
    void load();
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [source, requestedCursor, reloadKey]);

  useEffect(() => {
    if (source !== "LIVE") return;
    const controller = new AbortController();
    async function readStatus() {
      try {
        const response = await fetch("/api/live/status", { signal: controller.signal, cache: "no-store" });
        const data = (await response.json()) as LiveStatusResponse;
        if (controller.signal.aborted) return;
        setLiveBlock(data.status === "ready" && data.blockNumber ? data.blockNumber : "");
      } catch {
        if (controller.signal.aborted) return;
        setLiveBlock("");
      }
    }
    void readStatus();
    return () => controller.abort();
  }, [source, reloadKey]);

  function chooseSource(next: "DEMO" | "LIVE") {
    if (wallet.address && next === "DEMO") return;
    setStoredValue(LIVE_MODE_STORAGE_KEY, next === "LIVE" ? "live" : "visitor");
    if (next === "LIVE") {
      setLiveItems([]);
      setNextCursor(null);
      setRequestedCursor(null);
      setLiveState("loading");
    }
  }

  function retryLive() {
    setLiveItems([]);
    setRequestedCursor(null);
    setNextCursor(null);
    setReloadKey((key) => key + 1);
  }

  function resetFilters() {
    setQuery("");
    setPhase("Any phase");
    setMinProgress(0);
    setSort("Newest");
    setTab("New");
    setLiveTab("All");
  }

  const activeFilterCount = (phase !== "Any phase" ? 1 : 0) + (minProgress > 0 ? 1 : 0) + (sort !== "Newest" ? 1 : 0);

  return (
    <div className="page discover-page">
      <div className="live-tools">
        <span>Data source</span>
        <button className={source === "DEMO" ? "active-view" : ""} onClick={() => chooseSource("DEMO")} disabled={Boolean(wallet.address)}>
          DEMO samples
        </button>
        <button className={source === "LIVE" ? "active-view" : ""} onClick={() => chooseSource("LIVE")}>
          LIVE GIWA Sepolia
        </button>
        {source === "LIVE" && <button onClick={retryLive}>Refresh live index</button>}
        <span>
          {source === "DEMO"
            ? "Illustrative sample records; not on-chain launches."
            : "Live mode never falls back to sample records."}
        </span>
      </div>

      {source === "DEMO" ? (
        <>
          <section className="featured">
            <div className="section-heading">
              <div>
                <span className="eyebrow">DEMO FEATURED</span>
                <h1>Discover launches</h1>
              </div>
            </div>
            <div className="featured-track">
              {TOKENS.slice(0, 5).map((token) => (
                <Link className="featured-card" href={`/launch/91342/${token.address}`} key={token.address}>
                  <TokenMark token={token} />
                  <span>
                    <b>{token.name}</b>
                    <small>
                      {token.symbol} · {token.phase}
                    </small>
                  </span>
                  <em>{token.change}</em>
                </Link>
              ))}
            </div>
          </section>
          <section className="market-summary">
            <Metric label="Launches indexed" value="12" note="Sample universe" />
            <Metric label="24h volume" value="356.4 WETH" note="Sample universe" />
            <Metric label="Largest market cap" value="112 WETH" note="Sample universe" />
            <Metric label="Near graduation" value="4" note="Sample universe" />
          </section>
        </>
      ) : (
        <section className={`live-status ${liveState === "blocked" ? "blocked" : liveState === "ready" ? "ready" : ""}`}>
          <div className="live-status-head">
            <b>LIVE GIWA Sepolia · chain 91342</b>
            <StatusBadge tone={liveState === "blocked" ? "blocked" : liveState === "ready" ? "ok" : "neutral"}>
              {liveState === "blocked" ? "index unavailable" : liveState === "ready" ? "index ready" : "reading"}
            </StatusBadge>
          </div>
          <p>
            {liveState === "loading"
              ? "Reading indexed V4 launch records…"
              : liveState === "blocked"
                ? liveError
                : `${liveItemsFiltered.length} indexed V4 launches match this view.`}
          </p>
          {executionNote && <small>{executionNote}</small>}
          <small>
            Chain head at last status read: {liveBlock ? `block ${liveBlock}` : "not available"} · The index supplies
            no price, volume or holder data. Token details authenticate the curve before trade controls appear.
          </small>
        </section>
      )}

      <section className="feed">
        <div className="feed-toolbar">
          <div className="tabs" role="tablist" aria-label="Launch views">
            {(source === "DEMO" ? DEMO_TABS : LIVE_TABS).map((item) => {
              const active = source === "DEMO" ? tab === item : liveTab === item;
              return (
                <button
                  key={item}
                  role="tab"
                  aria-selected={active}
                  className={active ? "active" : ""}
                  onClick={() => (source === "DEMO" ? setTab(item as typeof tab) : setLiveTab(item as typeof liveTab))}
                >
                  {item}
                </button>
              );
            })}
          </div>
          <div className="toolbar-actions">
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search name, symbol or address"
              aria-label="Search launches"
            />
            {source === "DEMO" && (
              <button
                onClick={() => setFilters((open) => !open)}
                aria-expanded={filters}
                title={activeFilterCount > 0 ? `${activeFilterCount} active filters` : "Filters"}
              >
                Filters{activeFilterCount > 0 ? ` · ${activeFilterCount}` : ""}
              </button>
            )}
            <button
              className={`view-toggle ${view === "table" ? "active-view" : ""}`}
              onClick={() => setView("table")}
              aria-label="Table view"
              aria-pressed={view === "table"}
            >
              ≡
            </button>
            <button
              className={`view-toggle ${view === "grid" ? "active-view" : ""}`}
              onClick={() => setView("grid")}
              aria-label="Grid view"
              aria-pressed={view === "grid"}
            >
              ▦
            </button>
          </div>
        </div>

        {filters && source === "DEMO" && (
          <div className="filter-panel">
            <label className="filter-field">
              <span>Phase</span>
              <select value={phase} onChange={(event) => setPhase(event.target.value as typeof phase)}>
                {PHASES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            <label className="filter-field">
              <span>Sort by</span>
              <select value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}>
                {SORTS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            <label className="filter-field">
              <span>Minimum graduation: {minProgress}%</span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={minProgress}
                onChange={(event) => setMinProgress(Number(event.target.value))}
              />
            </label>
            <button onClick={resetFilters}>Reset filters</button>
          </div>
        )}

        {source === "LIVE" && liveState === "loading" ? (
          <div className="empty-state">
            <b>Reading the launch index</b>
            <p>Waiting for the indexer response. No sample records are shown in LIVE mode.</p>
          </div>
        ) : source === "LIVE" && liveState === "blocked" ? (
          <div className="empty-state blocked">
            <b>Live launch index is unavailable</b>
            <p>{liveError}</p>
            <p>No demo records are shown. The chain head and index read are retried on request only.</p>
            <div className="empty-actions">
              <button onClick={retryLive}>Retry live index</button>
              {!wallet.address && <button onClick={() => chooseSource("DEMO")}>View demo samples</button>}
            </div>
          </div>
        ) : source === "LIVE" && liveItemsFiltered.length === 0 ? (
          <div className="empty-state">
            <b>No indexed launch matches this view</b>
            <p>
              {liveItems.length === 0
                ? `The index is ready and holds no V4 launch records${liveBlock ? ` at block ${liveBlock}` : ""}.`
                : "The index holds launch records, but none match the current search or filter."}
            </p>
            <div className="empty-actions">
              <button onClick={resetFilters}>Clear filters</button>
              <button onClick={retryLive}>Refresh live index</button>
            </div>
          </div>
        ) : source === "DEMO" && demoItems.length === 0 ? (
          <div className="empty-state">
            <b>No sample launch matches this view</b>
            <p>Change the search text or reset the filters.</p>
            <div className="empty-actions">
              <button onClick={resetFilters}>Reset filters</button>
            </div>
          </div>
        ) : source === "DEMO" ? (
          <>
            {view === "table" && (
              <div className="table-wrap discover-table">
                <table>
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Token</th>
                      <th>Price</th>
                      <th>24h</th>
                      <th>Market cap</th>
                      <th>Volume</th>
                      <th>Age</th>
                      <th>Graduation</th>
                    </tr>
                  </thead>
                  <tbody>
                    {demoItems.map((token, index) => (
                      <tr key={token.address}>
                        <td>{index + 1}</td>
                        <td>
                          <Link className="token-cell" href={`/launch/91342/${token.address}`}>
                            <TokenMark token={token} />
                            <span>
                              <b>{token.name}</b>
                              <small>{token.symbol}</small>
                            </span>
                          </Link>
                        </td>
                        <td>{token.price} WETH</td>
                        <td className={token.change.startsWith("-") ? "negative" : "positive"}>{token.change}</td>
                        <td>{token.cap}</td>
                        <td>{token.volume}</td>
                        <td>{token.age}</td>
                        <td>
                          <span>{token.phase}</span>
                          <Progress value={token.progress} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className={view === "table" ? "token-grid discover-cards" : "token-grid"}>
              {demoItems.map((token) => (
                <TokenCard token={token} key={token.address} />
              ))}
            </div>
          </>
        ) : (
          <>
            {view === "table" && (
              <div className="table-wrap discover-table">
                <table>
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Token address</th>
                      <th>Curve</th>
                      <th>Creator</th>
                      <th>Config</th>
                      <th>Protocol</th>
                      <th>Indexed status</th>
                      <th>Created block</th>
                    </tr>
                  </thead>
                  <tbody>
                    {liveItemsFiltered.map((launch, index) => (
                      <tr key={launch.address}>
                        <td>{index + 1}</td>
                        <td>
                          <Link className="token-cell" href={`/launch/91342/${launch.address}`}>
                            <span>
                              <b>
                                {launch.address.slice(0, 10)}…{launch.address.slice(-6)}
                              </b>
                              <small>GIWA Sepolia</small>
                            </span>
                          </Link>
                        </td>
                        <td>
                          {launch.curveAddress.slice(0, 10)}…{launch.curveAddress.slice(-6)}
                        </td>
                        <td>
                          {launch.creatorAddress.slice(0, 10)}…{launch.creatorAddress.slice(-6)}
                        </td>
                        <td>#{launch.configId}</td>
                        <td>V{launch.protocolVersion}</td>
                        <td>{launch.status}</td>
                        <td>{launch.createdBlock}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className={view === "table" ? "token-grid discover-cards" : "token-grid"}>
              {liveItemsFiltered.map((launch) => (
                <LiveLaunchCard launch={launch} key={launch.address} />
              ))}
            </div>
          </>
        )}

        <div className="feed-footer">
          <span>
            {source === "DEMO"
              ? `Showing ${demoItems.length} of ${TOKENS.length} · Demo sample universe`
              : `Showing ${liveItemsFiltered.length} of ${liveItems.length} indexed V4 records`}
          </span>
          {source === "LIVE" && nextCursor && liveState === "ready" && (
            <button onClick={() => setRequestedCursor(nextCursor)}>Load more</button>
          )}
        </div>
      </section>
    </div>
  );
}
