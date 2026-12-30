"use client";

import Link from "next/link";
import { useContext } from "react";
import { AppShell, WalletContext } from "../components/Polaris";
import { RiskNote } from "../components/States";

const STEPS = [
  {
    n: 1,
    title: "Connect a wallet on GIWA Sepolia",
    body: "Tap Connect in the top bar. Polaris asks your wallet for an account and switches it to GIWA Sepolia (chain 91342). You can add test ETH to the wallet for gas.",
    action: "wallet",
  },
  {
    n: 2,
    title: "Create a token or open a live launch",
    body: "The Create wizard takes four short steps: basics, supply, trust, review. Or open Launches to browse tokens that already exist.",
    action: "create",
  },
  {
    n: 3,
    title: "Trade on the curve",
    body: "On the Trade tab, pick a token. Enter an amount to read a live quote. Check the fee, slippage and price impact warning, then confirm in your wallet.",
    action: "trade",
  },
  {
    n: 4,
    title: "Track it in Portfolio",
    body: "Connect the same wallet on the Portfolio tab to read your balance, token holdings and recent trades from GIWA Sepolia.",
    action: "portfolio",
  },
] as const;

export default function GetStartedPage() {
  const wallet = useContext(WalletContext);
  const connected = Boolean(wallet.address);
  const onGiwa = wallet.chainId === 91342;

  return (
    <AppShell>
      <div className="page help-page get-started-page">
        <section className="launchpad-head">
          <span className="eyebrow">GET STARTED · GIWA SEPOLIA</span>
          <h1>Your first launch in four steps</h1>
          <p>Polaris Pad is a no-code token launchpad on GIWA Sepolia testnet. Here is the full path from an empty wallet to your first trade.</p>
          <div className="launchpad-actions">
            <Link className="home-cta primary" href="/create">Create a Token</Link>
            <Link className="home-cta secondary" href="/launches">Explore Launches</Link>
            <Link className="home-cta secondary" href="/help">Open Help center</Link>
          </div>
        </section>

        <RiskNote context="GIWA Sepolia is a test network. Tokens and balances here have no guaranteed value." />

        <ol className="help-steps onboarding-steps">
          {STEPS.map((step) => {
            const done = step.action === "wallet" && connected && onGiwa;
            return (
              <li key={step.n} className={done ? "done" : ""}>
                <span className="help-step-number" aria-hidden="true">{done ? "✓" : step.n}</span>
                <div>
                  <b>{step.title}</b>
                  <p>{step.body}</p>
                  {step.action === "wallet" && (
                    <div className="onboarding-step-action">
                      {!connected && (
                        <button type="button" className="home-cta primary" onClick={() => wallet.connect()} disabled={wallet.connecting}>
                          {wallet.connecting ? "Connecting…" : "Connect wallet"}
                        </button>
                      )}
                      {connected && !onGiwa && <span className="onboarding-warn">Wallet connected on chain {wallet.chainId ?? "unknown"}. Use the banner to switch to GIWA Sepolia.</span>}
                      {done && <span className="onboarding-ok">Wallet connected on GIWA Sepolia: {wallet.address.slice(0, 6)}…{wallet.address.slice(-4)}</span>}
                    </div>
                  )}
                  {step.action === "create" && <Link className="home-inline-link" href="/create">Open Create →</Link>}
                  {step.action === "trade" && <Link className="home-inline-link" href="/trade">Open Trade →</Link>}
                  {step.action === "portfolio" && <Link className="home-inline-link" href="/portfolio">Open Portfolio →</Link>}
                </div>
              </li>
            );
          })}
        </ol>

        <section className="help-section">
          <span className="eyebrow">WHAT YOU NEED</span>
          <h2>Before you start</h2>
          <div className="help-cards">
            <article className="help-card">
              <b>A wallet</b>
              <p>MetaMask, Rabby or another injected browser wallet. Polaris never asks for your private key or seed phrase.</p>
            </article>
            <article className="help-card">
              <b>Test ETH on GIWA Sepolia</b>
              <p>Gas and trades use GIWA Sepolia ETH. The network is chain 91342; the wallet adds it for you on first connect.</p>
            </article>
            <article className="help-card">
              <b>Optional artwork</b>
              <p>A PNG or JPG image up to 10 MB gives your token a logo. The upload needs a free wallet signature and no gas.</p>
            </article>
          </div>
          <p className="panel-note">Want the details first? Read <Link className="explorer-link" href="/help#create">how to create a token</Link> and <Link className="explorer-link" href="/help#curve">how the curve works</Link>.</p>
        </section>
      </div>
    </AppShell>
  );
}
