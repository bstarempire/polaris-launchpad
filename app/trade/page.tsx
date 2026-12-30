"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AppShell } from "../components/Polaris";
import { type LiveLaunchRecord } from "../components/TokenCard";
import { TokenTradeContent } from "../launch/[chainId]/[token]/page";
import { isAddress } from "viem";

type LaunchResponse = {
  status: "ready" | "blocked";
  reason?: string;
  error?: string;
  items?: LiveLaunchRecord[];
};

function TradePicker() {
  const params = useSearchParams();
  const tokenParam = params.get("token") ?? "";
  const [addressInput, setAddressInput] = useState("");
  const [items, setItems] = useState<LiveLaunchRecord[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "blocked">("loading");
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [inputError, setInputError] = useState("");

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

  if (tokenParam) {
    if (!isAddress(tokenParam, { strict: false })) {
      return (
        <div className="page detail-page">
          <div className="live-status blocked">
            <b>Invalid token address</b>
            <p>The token parameter is not a valid contract address.</p>
            <Link href="/trade">Back to the token picker</Link>
          </div>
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

  // Active curves first, then the other indexed launches. A launch whose curve
  // summary read failed stays selectable and shows its real read state.
  const active = [...items].sort((left, right) => {
    const leftLive = left.status === "ACTIVE" || left.curveStatus === 1 ? 1 : 0;
    const rightLive = right.status === "ACTIVE" || right.curveStatus === 1 ? 1 : 0;
    return rightLive - leftLive;
  });

  return (
    <div className="page detail-page">
      <section className="launchpad-head">
        <span className="eyebrow">TRADE · GIWA SEPOLIA</span>
        <h1>Trade</h1>
        <p>Choose a live launch or load a token by its contract address. Charts, quotes and trades read from the GIWA V4 curve.</p>
      </section>

      <section className="detail-card trade-picker-card">
        <h3>Load by contract address</h3>
        <div className="trade-picker-form">
          <input
            value={addressInput}
            onChange={(event) => setAddressInput(event.target.value)}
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
            <span className="eyebrow">INDEXED LAUNCHES</span>
            <h2>Pick a token</h2>
          </div>
          <button className="secondary-button" onClick={() => setReloadKey((key) => key + 1)}>Refresh</button>
        </div>
        {state === "loading" && <div className="live-status">Reading live launches from GIWA Sepolia…</div>}
        {state === "blocked" && (
          <div className="live-status blocked">
            <b>Launch index unavailable</b>
            <p>{error}</p>
            <button className="secondary-button" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
          </div>
        )}
        {state === "ready" && active.length === 0 && (
          <div className="empty-state">
            <b>No indexed launch in the scanned range</b>
            <p>Load a token by contract address above, or create a new launch.</p>
            <div className="empty-actions">
              <Link className="home-cta primary" href="/create">Create Token</Link>
            </div>
          </div>
        )}
        {state === "ready" && active.length > 0 && (
          <div className="token-grid">
            {active.map((launch) => (
              <Link className="trade-pick-card" href={`/trade?token=${launch.address}`} key={launch.address}>
                <span className="launch-logo" aria-hidden="true">{(launch.symbol ?? "0x").slice(0, 2)}</span>
                <span className="trade-pick-text">
                  <b>{launch.name ?? "Name unavailable"}</b>
                  <small>{launch.symbol ?? "—"} · {launch.status === "ACTIVE" || launch.curveStatus === 1 ? "Active curve" : launch.curveStatusLabel ?? "Curve status not read"}</small>
                </span>
                <span className="trade-pick-action">Trade →</span>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default function TradePage() {
  return (
    <AppShell>
      <Suspense fallback={<div className="page"><div className="live-status">Loading the Trade tab…</div></div>}>
        <TradePicker />
      </Suspense>
    </AppShell>
  );
}
