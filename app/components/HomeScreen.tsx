"use client";

import Link from "next/link";
import { useContext, useEffect, useState } from "react";
import {
  AppShell,
  LIVE_MODE_STORAGE_KEY,
  TOKENS,
  WalletContext,
  useStoredValue,
} from "./Polaris";
import { LiveLaunchCard, TokenCard, type LiveLaunchRecord } from "./TokenCard";
import { StatusBadge } from "./ui";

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
};

const QUICK_TOOLS = [
  { href: "/launches", label: "Launchpad", note: "Browse launches", glyph: "◎" },
  { href: "/create", label: "Create Token", note: "Start a launch", glyph: "✦" },
  { href: "/terminal", label: "Token Terminal", note: "Launch lifecycle", glyph: "▤" },
  { href: "/liquidity", label: "Liquidity", note: "Positions and pools", glyph: "≈" },
  { href: "/rewards", label: "Rewards", note: "Points and rewards", glyph: "★" },
  { href: "/portfolio", label: "Portfolio", note: "Wallet view", glyph: "◇" },
] as const;

const STEPS = [
  {
    title: "Connect your wallet",
    text: "Use the Connect button in the header. The wallet switches to GIWA Sepolia when needed.",
  },
  {
    title: "Create or discover projects",
    text: "Open Create Token to build a launch, or open the Launchpad to find indexed launches.",
  },
  {
    title: "Launch and grow",
    text: "Follow your launch in the Terminal, the Creator dashboard and the Rewards page.",
  },
] as const;

const TOOL_CARDS = [
  {
    href: "/create",
    title: "Token creation",
    text: "Set token details, image, policy and allocations in one guided flow with a review step.",
  },
  {
    href: "/creator",
    title: "Project launches",
    text: "See the launches linked to your wallet and open each launch manager.",
  },
  {
    href: "/launches",
    title: "Token discovery",
    text: "Search and filter launches on GIWA Sepolia. Live mode shows indexed records only.",
  },
  {
    href: "/revenue",
    title: "Creator revenue",
    text: "Review creator revenue records for your wallet on GIWA Sepolia.",
  },
  {
    href: "/liquidity",
    title: "Liquidity management",
    text: "Inspect liquidity positions and pool state, then open a position for details.",
  },
  {
    href: "/vesting",
    title: "Vesting and rewards",
    text: "Follow token releases, release detail and points on the Rewards page.",
  },
] as const;

export default function HomeScreen() {
  return (
    <AppShell>
      <HomeContent />
    </AppShell>
  );
}

function HomeContent() {
  const wallet = useContext(WalletContext);
  const mode = useStoredValue(LIVE_MODE_STORAGE_KEY, "live");
  const isLive = Boolean(wallet.address) || mode === "live";

  const [items, setItems] = useState<LiveLaunchRecord[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "blocked">("loading");
  const [error, setError] = useState("");
  const [block, setBlock] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!isLive) return;
    const controller = new AbortController();
    let active = true;
    const timer = window.setTimeout(() => controller.abort(), 10000);
    async function load() {
      setState("loading");
      setError("");
      try {
        const [launchRes, statusRes] = await Promise.all([
          fetch("/api/live/launches", { signal: controller.signal, cache: "no-store" }),
          fetch("/api/live/status", { signal: controller.signal, cache: "no-store" }).catch(() => null),
        ]);
        const data = (await launchRes.json()) as LiveLaunchResponse;
        if (!launchRes.ok || data.status !== "ready") {
          throw new Error(data.reason || data.error || "Live launch index read failed.");
        }
        if (!active) return;
        setItems(data.items || []);
        setNextCursor(data.nextCursor || null);
        setState("ready");
        if (statusRes) {
          const status = (await statusRes.json()) as LiveStatusResponse;
          if (active) setBlock(status.status === "ready" && status.blockNumber ? status.blockNumber : "");
        }
      } catch (caught) {
        if (!active) return;
        setError(
          controller.signal.aborted
            ? "The launch index did not answer within 10 seconds. Try again."
            : caught instanceof Error
              ? caught.message
              : "Live launch index read failed.",
        );
        setState("blocked");
      }
    }
    void load();
    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [isLive, reload]);

  const featured = items.slice(0, 4);
  const demoFeatured = TOKENS.slice(0, 4);

  const verifiedMetrics: { label: string; value: string; note?: string }[] = [
    { label: "Network", value: "GIWA Sepolia" },
    { label: "Chain ID", value: "91342" },
  ];
  if (isLive && state === "ready") {
    verifiedMetrics.push({
      label: "Indexed launches",
      value: `${items.length}${nextCursor ? "+" : ""}`,
      note: "V4 launch records from the index",
    });
  }
  if (isLive && block) {
    verifiedMetrics.push({ label: "Chain head", value: `#${block}`, note: "Last status read" });
  }

  return (
    <div className="page home-page">
      <section className="home-section home-quick" aria-labelledby="home-quick-title">
        <div className="home-section-head">
          <span className="eyebrow">QUICK ACCESS</span>
          <h2 id="home-quick-title">Jump into a tool</h2>
        </div>
        <div className="home-tools">
          {QUICK_TOOLS.map((tool) => (
            <Link className="home-tool" href={tool.href} key={tool.href}>
              <span className="home-tool-glyph" aria-hidden="true">
                {tool.glyph}
              </span>
              <span>
                <b>{tool.label}</b>
                <small>{tool.note}</small>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="home-hero" aria-labelledby="home-hero-title">
        <div className="home-hero-copy">
          <span className="eyebrow">GIWA SEPOLIA · CHAIN 91342</span>
          <h1 id="home-hero-title">
            Everything You Need to <em>Launch Your Next Big Idea.</em>
          </h1>
          <p>
            Create tokens, launch projects, discover opportunities and grow your Web3 community on
            GIWA.
          </p>
          <div className="home-hero-actions">
            <Link className="home-cta primary" href="/create">
              Create a Token
            </Link>
            <Link className="home-cta secondary" href="/launches">
              Explore Launches
            </Link>
          </div>
        </div>
        <div className="home-hero-art" aria-hidden="true">
          <span className="home-orb" />
          <span className="home-chip chip-one">Create</span>
          <span className="home-chip chip-two">Discover</span>
          <span className="home-chip chip-three">Launch</span>
          <span className="home-chip chip-four">Grow</span>
        </div>
      </section>

      <section className="home-section" aria-labelledby="home-steps-title">
        <div className="home-section-head">
          <span className="eyebrow">HOW IT WORKS</span>
          <h2 id="home-steps-title">Three steps to launch</h2>
        </div>
        <ol className="home-steps">
          {STEPS.map((step, index) => (
            <li key={step.title}>
              <span className="home-step-number">{index + 1}</span>
              <b>{step.title}</b>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="home-section" aria-labelledby="home-featured-title">
        <div className="home-section-head home-section-row">
          <div>
            <span className="eyebrow">FEATURED LAUNCHES</span>
            <h2 id="home-featured-title">{isLive ? "Indexed launches on GIWA Sepolia" : "Sample launches (demo)"}</h2>
          </div>
          <Link className="home-inline-link" href="/launches">
            Open the Launchpad →
          </Link>
        </div>

        {isLive ? (
          <div className="home-featured-panel">
            <div className="home-featured-status">
              <StatusBadge tone={state === "blocked" ? "blocked" : state === "ready" ? "ok" : "neutral"}>
                {state === "blocked" ? "index unavailable" : state === "ready" ? "index ready" : "reading"}
              </StatusBadge>
              <small>
                {state === "loading"
                  ? "Reading indexed V4 launch records…"
                  : state === "blocked"
                    ? error
                    : "The index supplies no price, volume or holder data. Token details authenticate the curve."}
              </small>
            </div>
            {state === "loading" ? (
              <div className="empty-state">
                <b>Reading the launch index</b>
                <p>No sample records are shown in LIVE mode.</p>
              </div>
            ) : state === "blocked" ? (
              <div className="empty-state blocked">
                <b>Live launch index is unavailable</b>
                <p>{error}</p>
                <p>No demo records are shown here. The read is retried only on request.</p>
                <div className="empty-actions">
                  <button onClick={() => setReload((key) => key + 1)}>Retry live index</button>
                  <Link className="home-inline-link" href="/launches">
                    Open the Launchpad
                  </Link>
                </div>
              </div>
            ) : featured.length === 0 ? (
              <div className="empty-state">
                <b>No indexed launch yet</b>
                <p>
                  The index is ready and holds no V4 launch records{block ? ` at block ${block}` : ""}. Be the
                  first to launch on GIWA Sepolia.
                </p>
                <div className="empty-actions">
                  <Link className="home-inline-link" href="/create">
                    Create a Token
                  </Link>
                </div>
              </div>
            ) : (
              <div className="home-featured-grid">
                {featured.map((launch) => (
                  <LiveLaunchCard launch={launch} key={launch.address} />
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="home-featured-panel">
            <div className="home-featured-status">
              <StatusBadge tone="demo">demo samples</StatusBadge>
              <small>Sample records for preview. They are not on-chain launches and not live data.</small>
            </div>
            <div className="home-featured-grid">
              {demoFeatured.map((token) => (
                <TokenCard token={token} key={token.address} />
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="home-section" aria-labelledby="home-pro-title">
        <div className="home-section-head">
          <span className="eyebrow">PROFESSIONAL TOOLS</span>
          <h2 id="home-pro-title">Built for creators and traders</h2>
        </div>
        <div className="home-pro-grid">
          {TOOL_CARDS.map((card) => (
            <Link className="home-pro-card" href={card.href} key={card.title}>
              <b>{card.title}</b>
              <p>{card.text}</p>
              <span className="home-pro-link">Open →</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="home-section" aria-labelledby="home-stats-title">
        <div className="home-section-head">
          <span className="eyebrow">PLATFORM STATISTICS</span>
          <h2 id="home-stats-title">Verified numbers only</h2>
        </div>
        <div className="home-stats">
          {verifiedMetrics.map((metric) => (
            <div className="metric" key={metric.label}>
              <span>{metric.label}</span>
              <b>{metric.value}</b>
              {metric.note && <small>{metric.note}</small>}
            </div>
          ))}
        </div>
        <p className="home-stats-note">
          {isLive
            ? state === "ready"
              ? "Counts come from the live launch index. Metrics the index does not supply are hidden."
              : "The live index is not ready. Unavailable metrics are hidden, not estimated."
            : "Demo mode is on. Launch counts, prices and volume are not shown as platform statistics."}
        </p>
      </section>

      <footer className="home-footer">
        <div className="home-footer-brand">
          <b>Polaris Pad</b>
          <small>Launches rise from the dark.</small>
          <small>GIWA Sepolia · chain 91342</small>
        </div>
        <nav className="home-footer-links" aria-label="Footer">
          <div>
            <b>Product</b>
            <Link href="/launches">Launchpad</Link>
            <Link href="/create">Create Token</Link>
            <Link href="/terminal">Terminal</Link>
            <Link href="/liquidity">Liquidity</Link>
            <Link href="/rewards">Rewards</Link>
          </div>
          <div>
            <b>Learn</b>
            <Link href="/get-started">Get started</Link>
            <Link href="/help">Help</Link>
            <Link href="/settings">Settings</Link>
          </div>
          <div>
            <b>Legal</b>
            <Link href="/terms">Terms</Link>
            <Link href="/privacy">Privacy</Link>
          </div>
        </nav>
        <small className="home-footer-note">
          No social links are configured for this deployment. Only links to pages that exist are listed here.
        </small>
      </footer>
    </div>
  );
}
