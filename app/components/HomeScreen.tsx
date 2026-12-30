"use client";

import Link from "next/link";
import { useContext, useEffect, useMemo, useState } from "react";
import { AppShell, WalletContext } from "./Polaris";
import { LiveLaunchCard, type LiveLaunchRecord } from "./TokenCard";
import { CardSkeletons, EmptyState, LoadingNote, OnboardingModal, RiskNote, usePersistentChoice } from "./States";

type LaunchResponse = {
  status: "ready" | "blocked";
  reason?: string;
  error?: string;
  items?: LiveLaunchRecord[];
  coverage?: { fromBlock: string; toBlock: string; complete: boolean };
  verifiedNote?: string;
  executionNote?: string;
};

// Approved Quick Access actions. Create and Rewards are secondary experiences, not bottom tabs.
const QUICK_TOOLS = [
  { href: "/launches", label: "Explore Launches", note: "Browse every launch", glyph: "◎" },
  { href: "/create", label: "Create Token", note: "Start a new token launch", glyph: "✦" },
  { href: "/launches", label: "Launches", note: "Browse verified and available launches", glyph: "◈" },
  { href: "/trade", label: "Trade", note: "Chart, buy and sell tokens", glyph: "⇄" },
  { href: "/portfolio?tab=rewards", label: "Rewards", note: "Points and rewards", glyph: "★" },
  { href: "/portfolio?tab=balances", label: "Portfolio", note: "Wallet view", glyph: "◇" },
] as const;

const WHY_POLARIS = [
  { glyph: "◈", title: "Real chain reads", note: "Every launch, reserve and trade comes from GIWA Sepolia. Missing data is shown as missing, never as a sample number." },
  { glyph: "✦", title: "No-code launch", note: "Create a token in four short steps. Add a name, symbol, supply and optional links. Confirm in your wallet." },
  { glyph: "✦", title: "Built-in bonding curve", note: "A V4 curve sets the price from real reserves. It graduates when it reaches the migration target." },
  { glyph: "◉", title: "Clear before you sign", note: "Each trade shows a live quote, the curve fee and a price impact warning before the wallet prompt." },
] as const;

const FILTERS = ["All", "Live", "Upcoming", "Graduated", "Verified", "Mine"] as const;
type Filter = (typeof FILTERS)[number];
const FILTER_STORAGE_KEY = "polaris-launch-filter-v1";

export default function HomeScreen() {
  return (
    <AppShell>
      <HomeContent />
    </AppShell>
  );
}

function HomeContent() {
  const wallet = useContext(WalletContext);
  const [items, setItems] = useState<LiveLaunchRecord[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "blocked">("loading");
  const [error, setError] = useState("");
  const [coverage, setCoverage] = useState<LaunchResponse["coverage"]>();
  const [verifiedNote, setVerifiedNote] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = usePersistentChoice<Filter>(FILTER_STORAGE_KEY, "All", FILTERS);
  const [reloadKey, setReloadKey] = useState(0);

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
        setCoverage(body.coverage);
        setVerifiedNote(body.verifiedNote ?? "");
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

  return (
    <div className="page home-page">
      <OnboardingModal />
      <section className="home-hero" aria-labelledby="home-hero-title">
        <div className="home-hero-copy">
          <span className="eyebrow">GIWA SEPOLIA · LIVE LAUNCHPAD</span>
          <h1 id="home-hero-title">
            Everything You Need to <em>Launch Your Next Big Memecoin.</em>
          </h1>
          <p>Discover real launches, read real charts, buy and sell on the curve.</p>
          <div className="home-hero-actions">
            <Link className="home-cta primary" href="/create">Create a Token</Link>
            <Link className="home-cta secondary" href="/launches">Explore Launches</Link>
          </div>
          <p className="home-trust-line">No-code • LP Lock • Verified Contracts</p>
        </div>
        <div className="home-hero-art" aria-hidden="true">
          <span className="home-orb" />
          <span className="home-chip chip-one">Create</span>
          <span className="home-chip chip-two">Discover</span>
          <span className="home-chip chip-three">Launch</span>
          <span className="home-chip chip-four">Grow</span>
        </div>
      </section>

      <section className="home-section home-quick" aria-labelledby="home-quick-title">
        <div className="home-section-head">
          <span className="eyebrow">QUICK ACCESS</span>
          <h2 id="home-quick-title">Jump into a tool</h2>
        </div>
        <div className="home-tools">
          {QUICK_TOOLS.map((tool) => (
            <Link className="home-tool" href={tool.href} key={tool.label}>
              <span className="home-tool-glyph" aria-hidden="true">{tool.glyph}</span>
              <span className="home-tool-text">
                <b>{tool.label}</b>
                <small>{tool.note}</small>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="home-section discover-home" aria-labelledby="discover-title">
        <div className="home-section-row">
          <div className="home-section-head">
            <span className="eyebrow">DISCOVER</span>
            <h2 id="discover-title">Live launches</h2>
          </div>
          <Link className="home-inline-link" href="/launches">Open Launches tab →</Link>
        </div>

        <div className="discover-controls">
          <input
            className="discover-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search token name, ticker or address"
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
            </p>
          )}
        </div>

        {state === "loading" && (
          <>
            <LoadingNote label="Scanning live launches on GIWA Sepolia. No sample records are shown." />
            <CardSkeletons count={4} />
          </>
        )}
        {state === "blocked" && (
          <EmptyState icon="⚠" tone="blocked" title="Launch index unavailable" body={`${error} Try again in a moment.`}>
            <button className="home-cta primary" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
            <Link className="home-cta secondary" href="/help">View help</Link>
          </EmptyState>
        )}
        {state === "ready" && filter === "Upcoming" && (
          <EmptyState icon="◷" title="No scheduled launches" body="The GIWA launch factory has no scheduled launch feature. A launch appears here when it is created on-chain.">
            <Link className="home-cta primary" href="/create">Create a Token</Link>
            <Link className="home-cta secondary" href="/help#graduation">How graduation works</Link>
          </EmptyState>
        )}
        {state === "ready" && filter === "Mine" && !wallet.address && (
          <EmptyState icon="⬡" title="Connect a wallet to see your launches" body="Polaris filters launches by the connected wallet address.">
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
              <EmptyState icon="⌕" title="No launch matches this view" body="Change the search text or choose another filter.">
                <button className="home-cta primary" onClick={() => { setFilter("All"); setQuery(""); }}>Clear filters</button>
                <button className="home-cta secondary" onClick={() => setReloadKey((key) => key + 1)}>Refresh</button>
              </EmptyState>
            )
        )}
        {state === "ready" && filter !== "Upcoming" && filtered.length > 0 && (
          <>
            <p className="panel-note">
              {filtered.length} of {items.length} indexed launches · {liveCount} live.
              {coverage ? ` Scan covers blocks ${coverage.fromBlock}–${coverage.toBlock}${coverage.complete ? "" : " (partial backfill)"}.` : ""}
              {verifiedNote ? ` ${verifiedNote}` : ""}
            </p>
            <div className="token-grid">
              {filtered.map((launch) => <LiveLaunchCard launch={launch} key={launch.address} />)}
            </div>
          </>
        )}
      </section>

      <section className="home-section why-polaris" aria-labelledby="why-title">
        <div className="home-section-head">
          <span className="eyebrow">WHY POLARIS</span>
          <h2 id="why-title">A launchpad that shows its sources</h2>
        </div>
        <div className="why-grid">
          {WHY_POLARIS.map((item) => (
            <article className="why-card" key={item.title}>
              <span className="why-glyph" aria-hidden="true">{item.glyph}</span>
              <b>{item.title}</b>
              <p>{item.note}</p>
            </article>
          ))}
        </div>
        <RiskNote context="Polaris Pad runs on GIWA Sepolia testnet. Tokens have no guaranteed value." />
      </section>

      <footer className="home-footer">
        <div className="home-footer-brand">
          <b>Polaris Pad</b>
          <small>Launches rise from the dark.</small>
        </div>
        <nav className="home-footer-links" aria-label="Footer">
          <div>
            <b>Product</b>
            <Link href="/launches">Launches</Link>
            <Link href="/trade">Trade</Link>
            <Link href="/create">Create Token</Link>
            <Link href="/portfolio">Portfolio</Link>
            <Link href="/portfolio?tab=rewards">Rewards</Link>
          </div>
          <div>
            <b>Learn</b>
            <Link href="/get-started">Get started</Link>
            <Link href="/help">Help center</Link>
            <Link href="/settings">Settings</Link>
          </div>
          <div>
            <b>Legal</b>
            <Link href="/risk">Risk Disclaimer</Link>
            <Link href="/terms">Terms</Link>
            <Link href="/privacy">Privacy</Link>
          </div>
          <div>
            <b>Community</b>
            <a
              className="home-footer-x"
              href="https://x.com/polaris_pad"
              target="_blank"
              rel="noreferrer noopener"
              aria-label="Polaris on X"
              title="Polaris on X"
            >
              𝕏
            </a>
          </div>
        </nav>
      </footer>
    </div>
  );
}
