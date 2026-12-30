"use client";

import Link from "next/link";
import { AppShell } from "./Polaris";
import { OnboardingModal, RiskNote } from "./States";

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

export default function HomeScreen() {
  return (
    <AppShell>
      <HomeContent />
    </AppShell>
  );
}

function HomeContent() {
  return (
    <div className="page home-page">
      <OnboardingModal />
      <section className="home-hero" aria-labelledby="home-hero-title">
        <div className="home-hero-copy">
          <h1 id="home-hero-title">
            Everything You Need to <em>Launch Your Next Big Memecoin.</em>
          </h1>
          <div className="home-hero-actions">
            <Link className="home-cta primary" href="/create">Create a Token</Link>
            <Link className="home-cta secondary" href="/launches">Explore Launches</Link>
          </div>
        </div>
        <div className="home-hero-art" aria-hidden="true">
          <span className="home-orb" />
          <span className="home-chip chip-one">Create</span>
          <span className="home-chip chip-two">Home</span>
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
