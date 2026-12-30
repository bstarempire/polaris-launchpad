"use client";

import Link from "next/link";
import { useContext, useEffect, useState } from "react";
import { AppShell, WalletContext } from "../components/Polaris";
import { Address as AddressControl, StatusBadge } from "../components/ui";
import { GIWA_CHAIN, GIWA_CHAIN_ID } from "../../lib/live/giwa";

type Holding = {
  token: string;
  symbol: string | null;
  name: string | null;
  decimals: number | null;
  balance: string;
  balanceText: string;
  quoteSymbol: string | null;
  spotPrice: number | null;
  valueInQuote: string | null;
  valueSource: string;
};

type HistoryRow = {
  token: string;
  symbol: string | null;
  isBuy: boolean;
  baseAmount: string;
  quoteAmount: string;
  blockNumber: string;
  blockTimestamp: string | null;
  transactionHash: string;
};

type PortfolioResponse = {
  status: "ready" | "blocked";
  reason?: string;
  error?: string;
  address?: string;
  nativeBalanceText?: string;
  holdings?: Holding[];
  history?: HistoryRow[];
  note?: string;
  historyScope?: string;
  costBasisAvailable?: boolean;
};

type Tab = "balances" | "rewards";

const explorer = GIWA_CHAIN.blockExplorers.default.url;

function readTab(): Tab {
  if (typeof window === "undefined") return "balances";
  return new URLSearchParams(window.location.search).get("tab") === "rewards" ? "rewards" : "balances";
}

export default function PortfolioPage() {
  return (
    <AppShell>
      <PortfolioContent />
    </AppShell>
  );
}

function PortfolioContent() {
  const wallet = useContext(WalletContext);
  const [tab, setTab] = useState<Tab>("balances");
  const [data, setData] = useState<PortfolioResponse | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "blocked">("idle");
  const [reloadKey, setReloadKey] = useState(0);

  // The selected sub-tab lives in the URL so deep links and the back button work.
  useEffect(() => {
    const sync = () => setTab(readTab());
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  function selectTab(next: Tab) {
    const url = next === "rewards" ? "/portfolio?tab=rewards" : "/portfolio?tab=balances";
    window.history.pushState({ tab: next }, "", url);
    setTab(next);
  }

  useEffect(() => {
    if (!wallet.address || wallet.chainId !== GIWA_CHAIN_ID) {
      setState("idle");
      setData(null);
      return;
    }
    const controller = new AbortController();
    async function load() {
      setState("loading");
      try {
        const url = new URL("/api/live/portfolio", window.location.origin);
        url.searchParams.set("address", wallet.address as string);
        const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
        const body = (await response.json()) as PortfolioResponse;
        if (!response.ok || body.status !== "ready") {
          throw new Error(body.reason || body.error || "Positions could not be read.");
        }
        if (controller.signal.aborted) return;
        setData(body);
        setState("ready");
      } catch (error) {
        if (controller.signal.aborted) return;
        setData({ status: "blocked", reason: error instanceof Error ? error.message : "Positions could not be read." });
        setState("blocked");
      }
    }
    void load();
    return () => controller.abort();
  }, [wallet.address, wallet.chainId, reloadKey]);

  const holdings = data?.holdings ?? [];
  const history = data?.history ?? [];

  return (
    <div className="page portfolio-page">
      <div className="section-heading">
        <div>
          <p className="eyebrow">GIWA SEPOLIA</p>
          <h1>Portfolio</h1>
        </div>
        {wallet.address && wallet.chainId === GIWA_CHAIN_ID && (
          <button className="secondary-button" onClick={() => setReloadKey((key) => key + 1)}>Refresh</button>
        )}
      </div>

      <div className="portfolio-tabs" role="tablist" aria-label="Portfolio views">
        <button type="button" role="tab" aria-selected={tab === "balances"} className={tab === "balances" ? "active" : ""} onClick={() => selectTab("balances")}>Balances</button>
        <button type="button" role="tab" aria-selected={tab === "rewards"} className={tab === "rewards" ? "active" : ""} onClick={() => selectTab("rewards")}>Rewards</button>
      </div>

      {tab === "balances" && (
        <>
          {!wallet.address && <div className="live-status">Connect a wallet on GIWA Sepolia to read your balances, token holdings and trade history.</div>}
          {wallet.address && wallet.chainId !== GIWA_CHAIN_ID && (
            <div className="live-status blocked">The connected wallet is on another network. Switch to GIWA Sepolia (chain {GIWA_CHAIN_ID}) with the banner above to read positions.</div>
          )}
          {state === "loading" && <div className="live-status">Reading balances and curve Swap logs from GIWA Sepolia…</div>}
          {state === "blocked" && <div className="live-status blocked"><b>Positions unavailable</b><p>{data?.reason}</p></div>}

          {state === "ready" && data && (
            <>
              <div className="detail-stats portfolio-stats">
                <div><span>Native balance</span><b>{data.nativeBalanceText} ETH</b></div>
                <div><span>Tokens held</span><b>{holdings.length}</b></div>
                <div><span>Wallet</span><b>{data.address?.slice(0, 6)}…{data.address?.slice(-4)}</b></div>
              </div>

              <div className="detail-card">
                <h3>Token holdings</h3>
                {holdings.length ? (
                  <div className="table-wrap">
                    <table>
                      <thead><tr><th>Token</th><th>Balance</th><th>Spot value</th><th>Contract</th></tr></thead>
                      <tbody>
                        {holdings.map((holding) => (
                          <tr key={holding.token}>
                            <td><b>{holding.symbol ?? "Token"}</b>{holding.name ? <small>{holding.name}</small> : null}</td>
                            <td>{holding.balanceText} {holding.symbol}</td>
                            <td>{holding.valueInQuote === null ? <span title="The curve reserves do not give a price for this token.">Not priced</span> : `${holding.valueInQuote} ${holding.quoteSymbol ?? ""}`}</td>
                            <td><AddressControl value={holding.token} compact explorerUrl={`${explorer}/address/${holding.token}`} label="token contract" /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="panel-note">This wallet holds none of the indexed launch tokens in the scanned range.</p>
                )}
                <p className="panel-note">{data.note}</p>
              </div>

              <div className="detail-card">
                <h3>Liquidity positions</h3>
                <p className="panel-note">Polaris has no reviewed pool-router integration on GIWA Sepolia yet. LP positions cannot be read or changed here, so no position value is shown.</p>
                <div className="secondary-actions">
                  <button type="button" className="secondary-button" disabled title="No supported pool router on GIWA Sepolia yet.">Add Liquidity</button>
                  <button type="button" className="secondary-button" disabled title="No supported pool router on GIWA Sepolia yet.">Remove Liquidity</button>
                </div>
                <p className="panel-note">Add and Remove Liquidity are unavailable until a reviewed pool router is integrated.</p>
              </div>

              <div className="detail-card">
                <h3>Recent transaction history</h3>
                {history.length ? (
                  <div className="trade-list">
                    {history.map((row) => (
                      <div className="trade-row" key={`${row.transactionHash}-${row.blockNumber}-${row.token}`}>
                        <span className={row.isBuy ? "trade-side buy" : "trade-side sell"}>{row.isBuy ? "Buy" : "Sell"}</span>
                        <span>{row.symbol ?? "Token"}</span>
                        <span>{row.baseAmount} base · {row.quoteAmount} quote (raw units)</span>
                        <span className="trade-price">Block {row.blockNumber}{row.blockTimestamp ? <small>{new Date(Number(row.blockTimestamp) * 1000).toLocaleString()}</small> : <small>Timestamp unread</small>}</span>
                        <Link href={`${explorer}/tx/${row.transactionHash}`} target="_blank" rel="noreferrer">Tx ↗</Link>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="panel-note">No buy or sell by this wallet in the scanned Swap range.</p>
                )}
                <p className="panel-note">{data.historyScope}. Amounts are raw token units, exactly as the event reports them.</p>
                <p className="panel-note">
                  Average cost and profit/loss: <StatusBadge tone="warn">Not shown</StatusBadge> — they need a complete trade history for this wallet, and this scan covers a limited block window.
                </p>
              </div>
            </>
          )}
        </>
      )}

      {tab === "rewards" && (
        <>
          <div className="live-status">
            <b>No rewards program is live</b>
            <p>Polaris has no approved points, referral or rewards program on GIWA Sepolia yet. No points, claimable rewards, referral counts or leaderboard ranks are shown.</p>
            <p>When a program is approved, these fields will read from a verified on-chain or indexed source.</p>
          </div>
          <div className="detail-card">
            <h3>Rewards features</h3>
            <div className="info-grid">
              <div><span>Points balance</span><b><StatusBadge tone="warn">Coming soon</StatusBadge></b></div>
              <div><span>Claimable rewards</span><b><StatusBadge tone="warn">Coming soon</StatusBadge></b></div>
              <div><span>Pending rewards</span><b><StatusBadge tone="warn">Coming soon</StatusBadge></b></div>
              <div><span>Leaderboard</span><b><StatusBadge tone="warn">Coming soon</StatusBadge></b></div>
            </div>
            <p className="panel-note">Referral link generator: unavailable. A referral link needs a working program backend, so Polaris does not generate one. There is no claim button because nothing can be claimed yet.</p>
          </div>
        </>
      )}
    </div>
  );
}
