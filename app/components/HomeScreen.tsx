"use client";

import Link from "next/link";
import { AppShell } from "./Polaris";

const QUICK_TOOLS = [
  { href: "/launches", label: "Launchpad", note: "Browse launches", glyph: "◎" },
  { href: "/create", label: "Create Token", note: "Start a launch", glyph: "✦" },
  { href: "/terminal", label: "Token Terminal", note: "Launch lifecycle", glyph: "▤" },
  { href: "/liquidity", label: "Liquidity", note: "Positions and pools", glyph: "≈" },
  { href: "/rewards", label: "Rewards", note: "Points and rewards", glyph: "★" },
  { href: "/portfolio", label: "Portfolio", note: "Wallet view", glyph: "◇" },
] as const;

export default function HomeScreen() {
  return (
    <AppShell>
      <div className="page home-page">
        <section className="home-hero" aria-labelledby="home-hero-title">
          <div className="home-hero-copy">
            <h1 id="home-hero-title">
              Everything You Need to <em>Launch Your Next Big Memecoin.</em>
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
                <span className="home-tool-text">
                  <b>{tool.label}</b>
                  <small>{tool.note}</small>
                </span>
              </Link>
            ))}
          </div>
        </section>

        <footer className="home-footer">
          <div className="home-footer-brand">
            <b>Polaris Pad</b>
            <small>Launches rise from the dark.</small>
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
    </AppShell>
  );
}
