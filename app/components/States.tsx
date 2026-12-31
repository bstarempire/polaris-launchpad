"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

/** Polished empty state: icon, short explanation, then actions. */
export function EmptyState({
  icon = "✦",
  title,
  body,
  children,
  tone,
}: {
  icon?: string;
  title: string;
  body?: React.ReactNode;
  children?: React.ReactNode;
  tone?: "blocked";
}) {
  return (
    <div className={`empty-state polished${tone === "blocked" ? " blocked" : ""}`}>
      <span className="empty-icon" aria-hidden="true">{icon}</span>
      <b>{title}</b>
      {body ? <p>{body}</p> : null}
      {children ? <div className="empty-actions">{children}</div> : null}
    </div>
  );
}

/** Skeleton card grid used while the launch index is scanned. */
export function CardSkeletons({ count = 4, label, onRetry }: { count?: number; label?: string; onRetry?: () => void }) {
  return (
    <div className="loading-stack">
      {label ? <LoadingNote label={label} onRetry={onRetry} /> : null}
      <div className="token-grid" aria-hidden="true" aria-busy="true">
        {Array.from({ length: count }).map((_, index) => (
          <div className="token-card skeleton-card" key={index}>
            <div className="skeleton-row">
              <span className="skeleton skeleton-mark" />
              <span className="skeleton-lines">
                <i className="skeleton skeleton-line wide" />
                <i className="skeleton skeleton-line narrow" />
              </span>
            </div>
            <i className="skeleton skeleton-line full" />
            <div className="skeleton-row">
              <i className="skeleton skeleton-line half" />
              <i className="skeleton skeleton-line half" />
            </div>
            <i className="skeleton skeleton-bar" />
            <div className="skeleton-row">
              <i className="skeleton skeleton-button" />
              <i className="skeleton skeleton-button" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** True after an active read waits longer than the slow-network threshold (~10s). */
export function useSlowLoading(active: boolean, delayMs = 10000) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!active) {
      setSlow(false);
      return;
    }
    const timer = window.setTimeout(() => setSlow(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [active, delayMs]);
  return slow;
}

/** Loading line with spinner. Adds a slow-network note and Refresh button after ~10s. */
export function LoadingNote({ label, onRetry }: { label: string; onRetry?: () => void }) {
  const slow = useSlowLoading(true);
  return (
    <div className="loading-note" role="status" aria-busy="true" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <span className="loading-note-text">{slow ? "Network is slow, still loading…" : label}</span>
      {slow && onRetry ? (
        <button type="button" className="loading-refresh" onClick={onRetry}>Refresh</button>
      ) : null}
    </div>
  );
}

/** Subtle fixed toast that appears only when a GIWA read or write takes a while. */
export function RpcActivityToast() {
  const pathname = usePathname();
  const [show, setShow] = useState(false);
  const [label, setLabel] = useState("Reading from GIWA Sepolia…");

  useEffect(() => {
    const original = window.fetch;
    let pending = 0;
    let timer = 0;
    let writePending = false;

    function update() {
      if (pending > 0) {
        if (timer === 0) {
          timer = window.setTimeout(() => {
            setLabel(writePending ? "Waiting for the GIWA Sepolia receipt…" : "Reading from GIWA Sepolia…");
            setShow(true);
            timer = -1;
          }, 900);
        }
        return;
      }
      if (timer > 0) window.clearTimeout(timer);
      timer = 0;
      writePending = false;
      setShow(false);
    }

    const wrapped: typeof window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const tracked = /\/api\/(live|operator)\//.test(url);
      if (tracked) {
        pending += 1;
        if (init?.method && init.method.toUpperCase() !== "GET") writePending = true;
        update();
      }
      return original(input, init).finally(() => {
        if (!tracked) return;
        pending = Math.max(0, pending - 1);
        if (pending === 0) writePending = false;
        update();
      });
    };

    window.fetch = wrapped;
    return () => {
      window.fetch = original;
      if (timer > 0) window.clearTimeout(timer);
    };
  }, []);

  // Trade pages show their own single loading progress. Do not stack a second one.
  if (!show || pathname.startsWith("/trade")) return null;
  return (
    <div className="rpc-toast" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

/** Skeleton for the token detail and trade pages. */
export function DetailSkeleton({ onRetry }: { onRetry?: () => void }) {
  return (
    <div className="page detail-page" role="status" aria-busy="true" aria-label="Reading the token from GIWA Sepolia">
      <LoadingNote label="Reading the token, curve and trades from GIWA Sepolia. No sample token is shown." onRetry={onRetry} />
      <div className="detail-head skeleton-head">
        <div className="skeleton-row">
          <span className="skeleton skeleton-mark" />
          <span className="skeleton-lines">
            <i className="skeleton skeleton-line wide" />
            <i className="skeleton skeleton-line narrow" />
          </span>
        </div>
        <i className="skeleton skeleton-line wide" />
      </div>
      <div className="detail-grid">
        <section className="research">
          <div className="skeleton skeleton-chart" />
          <div className="detail-card">
            <i className="skeleton skeleton-line narrow" />
            <i className="skeleton skeleton-line full" />
            <i className="skeleton skeleton-line full" />
          </div>
        </section>
        <aside className="detail-card">
          <i className="skeleton skeleton-line narrow" />
          <i className="skeleton skeleton-line full" />
          <i className="skeleton skeleton-line full" />
          <i className="skeleton skeleton-button full" />
        </aside>
      </div>
    </div>
  );
}

/** Visible risk note for Create and Trade. */
export function RiskNote({ context }: { context: string }) {
  return (
    <div className="risk-note" role="note">
      <span className="risk-note-icon" aria-hidden="true">!</span>
      <p>
        <b>Testnet risk.</b> {context}{" "}
        <Link href="/risk">Read the full risk disclaimer</Link>.
      </p>
    </div>
  );
}

/** Copy a value to the clipboard and show a short confirmation. */
export function CopyButton({ value, label = "Copy link", className = "secondary-button" }: { value: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }
  return (
    <button type="button" className={`${className} copy-button`} onClick={() => void copy()}>
      {copied ? "Copied ✓" : label}
    </button>
  );
}

const RECENT_KEY = "polaris-recent-tokens-v1";

/** Recent token contracts opened on this device, newest first. */
export function rememberRecentToken(address: string) {
  if (typeof window === "undefined") return;
  try {
    const current = readRecentTokens().filter((item) => item.toLowerCase() !== address.toLowerCase());
    const next = [address, ...current].slice(0, 6);
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Storage can be full or blocked. Recent tokens are optional.
  }
}

export function readRecentTokens(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string" && /^0x[0-9a-fA-F]{40}$/.test(item));
  } catch {
    return [];
  }
}

/** Filter or view state that survives a page reload. */
export function usePersistentChoice<T extends string>(key: string, fallback: T, allowed: readonly T[]) {
  const [value, setValue] = useState<T>(fallback);
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw && (allowed as readonly string[]).includes(raw)) setValue(raw as T);
    } catch {
      // Ignore storage errors; the fallback value stays.
    }
  }, [key, allowed]);
  const update = useCallback(
    (next: T) => {
      setValue(next);
      try {
        window.localStorage.setItem(key, next);
      } catch {
        // Ignore storage errors; the value still changes in this view.
      }
    },
    [key],
  );
  return [value, update] as const;
}

const ONBOARDING_KEY = "polaris-onboarding-v1";

/** First-visit onboarding modal. Shown once per browser. */
export function OnboardingModal() {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(ONBOARDING_KEY) === "done") return;
    } catch {
      return;
    }
    const timer = window.setTimeout(() => setOpen(true), 700);
    return () => window.clearTimeout(timer);
  }, []);

  function close() {
    setOpen(false);
    try {
      window.localStorage.setItem(ONBOARDING_KEY, "done");
    } catch {
      // The modal closes for this visit even when storage is blocked.
    }
  }

  if (!open) return null;

  const slides = [
    {
      icon: "◈",
      title: "Welcome to Polaris Pad",
      body: "A no-code launchpad on GIWA Sepolia testnet. Create a token, trade on a bonding curve, and track your wallet.",
    },
    {
      icon: "⬡",
      title: "1. Connect a wallet",
      body: "Use a wallet on GIWA Sepolia (chain 91342). Polaris switches the network for you. It never asks for a seed phrase or private key.",
    },
    {
      icon: "✦",
      title: "2. Create or discover",
      body: "Launch a token in four short steps, or open the Launches tab and pick a live curve to trade.",
    },
    {
      icon: "⇄",
      title: "3. Trade and track",
      body: "Read a live quote, review the price impact, then confirm in your wallet. Every number comes from the chain.",
    },
  ];
  const slide = slides[step];
  const last = step === slides.length - 1;

  return (
    <div className="dialog-backdrop onboarding-backdrop" onMouseDown={close}>
      <div className="onboarding-dialog" role="dialog" aria-modal="true" aria-label="Get started with Polaris Pad" onMouseDown={(event) => event.stopPropagation()}>
        <button className="onboarding-close" type="button" onClick={close} aria-label="Close welcome guide">×</button>
        <div className="onboarding-slide" key={step}>
          <span className="onboarding-icon" aria-hidden="true">{slide.icon}</span>
          <h2>{slide.title}</h2>
          <p>{slide.body}</p>
        </div>
        <div className="onboarding-dots" aria-hidden="true">
          {slides.map((_, index) => <i key={index} className={index === step ? "active" : ""} />)}
        </div>
        <div className="onboarding-actions">
          {!last ? (
            <>
              <button type="button" className="secondary-button" onClick={close}>Skip</button>
              <button type="button" className="review-button" onClick={() => setStep(step + 1)}>Next</button>
            </>
          ) : (
            <>
              <Link className="home-cta secondary" href="/get-started" onClick={close}>Get started guide</Link>
              <Link className="home-cta primary" href="/launches" onClick={close}>Explore launches</Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
