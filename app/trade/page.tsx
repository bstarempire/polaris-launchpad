"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { AppShell } from "../components/Polaris";
import { type LiveLaunchRecord } from "../components/TokenCard";
import { TokenTradeContent } from "../launch/[chainId]/[token]/page";
import { CardSkeletons, EmptyState, LoadingNote, RiskNote, readRecentTokens } from "../components/States";
import { isAddress } from "viem";

type LaunchResponse = {
  status: "ready" | "blocked";
  reason?: string;
  error?: string;
  items?: LiveLaunchRecord[];
};

function curveProgress(launch: LiveLaunchRecord) {
  if (!launch.quoteReserve || !launch.migrationQuoteThreshold) return null;
  const target = Number(launch.migrationQuoteThreshold);
  if (!Number.isFinite(target) || target <= 0) return null;
  return Math.min(100, (Number(launch.quoteReserve) / target) * 100);
}

function spotText(launch: LiveLaunchRecord) {
  if (!launch.spotPrice) return "Spot price not read";
  const value = Number(launch.spotPrice);
  if (!Number.isFinite(value) || value <= 0) return "Spot price not read";
  return `Spot ${value.toLocaleString(undefined, { maximumFractionDigits: value < 0.001 ? 10 : 6 })} WETH`;
}

function PickCard({ launch, progress }: { launch: LiveLaunchRecord; progress?: number | null }) {
  const isLive = launch.status === "ACTIVE" || launch.curveStatus === 1;
  const symbol = launch.symbol ?? "0x";
  return (
    <Link className="trade-pick-card" href={`/trade?token=${launch.address}`}>
      <span className={`launch-logo${isLive ? " live" : ""}`} aria-hidden="true">{symbol.slice(0, 2)}</span>
      <span className="trade-pick-text">
        <b>{launch.name ?? "Name unavailable"}</b>
        <small>{symbol} · {isLive ? "Active curve" : launch.curveStatusLabel ?? "Curve status not read"} · {spotText(launch)}</small>
      </span>
      {progress !== undefined && progress !== null && (
        <span className="trade-pick-progress" title="Progress to the migration target">
          <i style={{ width: `${progress}%` }} />
          <small>{progress.toFixed(0)}%</small>
        </span>
      )}
      <span className="trade-pick-action">Trade →</span>
    </Link>
  );
}

function TradePicker() {
  const params = useSearchParams();
  const tokenParam = params.get("token") ?? "";
  const [addressInput, setAddressInput] = useState("");
  const [items, setItems] = useState<LiveLaunchRecord[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [state, setState] = useState<"loading" | "ready" | "blocked">("loading");
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [inputError, setInputError] = useState("");

  useEffect(() => {
    setRecent(readRecentTokens());
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setState("loading");
      setError("");
      try {
        const response = await fetch("/api/live/launches", { cache: "no-store", signal: controller.signal });
        const body = (await response.json()) as LaunchResponse;
        if (!response.ok || body.status !== "ready") {
          throw new Error(body.reason || body.error || "The launch index did not answer.");
        }
        if (controller.signal.aborted) return;
        setItems(body.items ?? []);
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

  const active = useMemo(() => {
    // Active curves first, then the highest progress to graduation (real curve reads).
    return [...items].sort((left, right) => {
      const leftLive = left.status === "ACTIVE" || left.curveStatus === 1 ? 1 : 0;
      const rightLive = right.status === "ACTIVE" || right.curveStatus === 1 ? 1 : 0;
      if (rightLive !== leftLive) return rightLive - leftLive;
      return (curveProgress(right) ?? -1) - (curveProgress(left) ?? -1);
    });
  }, [items]);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return active;
    return active.filter((launch) =>
      `${launch.name ?? ""} ${launch.symbol ?? ""} ${launch.address}`.toLowerCase().includes(needle),
    );
  }, [active, search]);

  const recentEntries = useMemo(() => {
    if (search.trim()) return [];
    return recent.slice(0, 3).map((address) => ({
      address,
      launch: items.find((item) => item.address.toLowerCase() === address.toLowerCase()) ?? null,
    }));
  }, [recent, items, search]);

  if (tokenParam) {
    if (!isAddress(tokenParam, { strict: false })) {
      return (
        <div className="page detail-page">
          <EmptyState icon="⚠" tone="blocked" title="Invalid token address" body="The token parameter is not a valid contract address.">
            <Link className="home-cta primary" href="/trade">Back to the token picker</Link>
          </EmptyState>
        </div>
      );
    }
    return <TokenTradeContent tokenAddress={tokenParam} />;
  }

  function openAddress() {
    const value = addressInput.trim();
    if (!isAddress(value, { strict: false })) {
      setInputError("Enter a valid 0x token contract address.");
      return;
    }
    setInputError("");
    window.location.href = `/trade?token=${value}`;
  }

  const hasActive = active.some((launch) => launch.status === "ACTIVE" || launch.curveStatus === 1);
  const liveCount = active.filter((launch) => launch.status === "ACTIVE" || launch.curveStatus === 1).length;

  return (
    <div className="page detail-page trade-page">
      <section className="launchpad-head">
        <span className="eyebrow">TRADE · GIWA SEPOLIA</span>
        <h1>Trade</h1>
        <p>Choose a live launch or load a token by its contract address. Charts, quotes and trades read from the GIWA V4 curve.</p>
      </section>

      <RiskNote context="Curve prices can move by a large amount, and a large order can fill at a much worse price. Check the quote and price impact before you confirm." />

      <section className="detail-card trade-picker-card">
        <h3>Load by contract address</h3>
        <div className="trade-picker-form">
          <input
            value={addressInput}
            onChange={(event) => setAddressInput(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter") openAddress(); }}
            placeholder="0x token contract address"
            aria-label="Token contract address"
            spellCheck={false}
          />
          <button type="button" className="review-button" onClick={openAddress}>Open token</button>
        </div>
        {inputError && <p className="form-error" role="alert">{inputError}</p>}
      </section>

      <section className="feed">
        <div className="home-section-row">
          <div className="home-section-head">
            <span className="eyebrow">PICK A TOKEN</span>
            <h2>{hasActive ? "Trending curves" : "Indexed launches"}</h2>
          </div>
          <button className="secondary-button" onClick={() => setReloadKey((key) => key + 1)}>Refresh</button>
        </div>
        <p className="panel-note trade-pick-note">
          {hasActive
            ? `${liveCount} active ${liveCount === 1 ? "curve is" : "curves are"} listed first, ordered by progress to graduation. Every card uses real curve reads.`
            : "No curve is in the trading state right now. Indexed launches are listed below."}
        </p>

        <div className="discover-controls">
          <input
            className="discover-search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search name, ticker or address"
            aria-label="Search tokens to trade"
          />
        </div>

        {state === "loading" && (
          <>
            <LoadingNote label="Loading the token list from GIWA Sepolia. No sample tokens are shown." />
            <CardSkeletons count={4} />
          </>
        )}
        {state === "blocked" && (
          <EmptyState icon="⚠" tone="blocked" title="Launch index unavailable" body={`${error} Retry to load the token list.`}>
            <button className="home-cta primary" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
            <Link className="home-cta secondary" href="/help">View help</Link>
          </EmptyState>
        )}
        {state === "ready" && active.length === 0 && (
          <EmptyState icon="✦" title="No indexed launch yet" body="Load a token by contract address above, or create the first launch on GIWA Sepolia.">
            <Link className="home-cta primary" href="/create">Create the first token</Link>
            <Link className="home-cta secondary" href="/help#create">How to create a token</Link>
          </EmptyState>
        )}
        {state === "ready" && active.length > 0 && !hasActive && (
          <EmptyState icon="◌" title="No curve is trading right now" body={`The index found ${active.length} launch${active.length === 1 ? "" : "es"}, but none is in the trading state. Open an indexed launch below to read its curve, or create a new token.`}>
            <Link className="home-cta primary" href="/create">Create a token</Link>
            <Link className="home-cta secondary" href="/help#curve">How the curve works</Link>
          </EmptyState>
        )}
        {state === "ready" && active.length > 0 && filtered.length === 0 && (
          <EmptyState icon="⌕" title="No token matches this search" body={`No indexed launch matches “${search.trim()}”. Check the spelling or clear the search.`}>
            <button className="home-cta primary" onClick={() => setSearch("")}>Clear search</button>
          </EmptyState>
        )}
        {state === "ready" && recentEntries.length > 0 && (
          <div className="trade-pick-group trade-recent-group">
            <h3>Recent on this device</h3>
            <p className="panel-note">Tokens you opened on this device. Progress bars use the same live curve reads as the full list.</p>
            <div className="trade-pick-list">
              {recentEntries.map(({ address, launch }) => launch
                ? <PickCard launch={launch} progress={curveProgress(launch)} key={`recent-${launch.address}`} />
                : (
                  <Link className="trade-pick-card" href={`/trade?token=${address}`} key={`recent-${address}`}>
                    <span className="launch-logo" aria-hidden="true">0x</span>
                    <span className="trade-pick-text">
                      <b>{address.slice(0, 6)}…{address.slice(-4)}</b>
                      <small>Not in the current index · open this contract directly</small>
                    </span>
                    <span className="trade-pick-action">Trade →</span>
                  </Link>
                ))}
            </div>
          </div>
        )}
        {state === "ready" && filtered.length > 0 && (
          <div className="trade-pick-group">
            {recentEntries.length > 0 && <h3>{hasActive ? "All indexed launches · live curves first" : "All indexed launches"}</h3>}
            <p className="result-count" role="status"><b>{filtered.length}</b> {filtered.length === 1 ? "token" : "tokens"} shown{active.length !== filtered.length ? ` of ${active.length}` : ""}</p>
            <div className="trade-pick-list">
              {filtered.map((launch) => (
                <PickCard launch={launch} key={launch.address} progress={curveProgress(launch)} />
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export default function TradePage() {
  return (
    <AppShell>
      <Suspense fallback={<div className="page"><LoadingNote label="Loading the Trade tab…" /></div>}>
        <TradePicker />
      </Suspense>
    </AppShell>
  );
}
