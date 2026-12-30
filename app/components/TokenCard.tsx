"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
import { Progress, TokenMark, type Token } from "./Polaris";

const GIWA_EXPLORER = "https://sepolia-explorer.giwa.io";

export type LiveLaunchRecord = {
  address: string;
  curveAddress: string;
  creatorAddress: string;
  protocolVersion: number;
  configId: string;
  status: string;
  createdBlock: string;
  createdTxHash: string;
  canonicalPool: string | null;
  name?: string | null;
  symbol?: string | null;
  decimals?: number | null;
  metadataURI?: string | null;
  verified?: boolean;
  curveStatus?: number | null;
  curveStatusLabel?: string;
  venue?: string | null;
  tradeable?: boolean;
  spotPrice?: string | null;
  baseReserve?: string | null;
  quoteReserve?: string | null;
  migrationQuoteThreshold?: string | null;
};

/** Sample record card. Only used when the DEMO source is selected. */
export function TokenCard({ token }: { token: Token }) {
  const negative = token.change.startsWith("-");
  return (
    <Link className="token-card" href={`/launch/91342/${token.address}`}>
      <TokenMark token={token} />
      <span className="phase">{token.phase}</span>
      <h3>{token.name}</h3>
      <small>
        {token.symbol} · {token.age}
      </small>
      <div className="card-metrics">
        <span>
          Price<b>{token.price} WETH</b>
        </span>
        <span>
          24h<b className={negative ? "negative" : "positive"}>{token.change}</b>
        </span>
      </div>
      <div className="card-progress">
        <span>
          Graduation <b>{token.progress}%</b>
        </span>
        <Progress value={token.progress} />
      </div>
    </Link>
  );
}

function launchStatus(launch: LiveLaunchRecord) {
  if (launch.status === "MIGRATED" || launch.curveStatus === 3) return { label: "Graduated", tone: "done" };
  if (launch.status === "MIGRATION_READY" || launch.curveStatus === 2) return { label: "Ready to migrate", tone: "soon" };
  if (launch.status === "ACTIVE" || launch.curveStatus === 1) return { label: "Live", tone: "live" };
  return { label: "Not verified", tone: "unknown" };
}

/** Indexed launch card. Every number is a chain read; a missing read shows a dash. */
export function LiveLaunchCard({ launch }: { launch: LiveLaunchRecord }) {
  const spot = launch.spotPrice ? Number(launch.spotPrice) : null;
  const spotText = spot && Number.isFinite(spot)
    ? `${spot.toLocaleString(undefined, { maximumFractionDigits: spot < 0.001 ? 10 : 6 })} WETH`
    : "Spot not read";
  const progress = launch.baseReserve && launch.quoteReserve && launch.migrationQuoteThreshold
    ? (() => {
      const target = Number(launch.migrationQuoteThreshold);
      if (!Number.isFinite(target) || target <= 0) return null;
      return Math.min(100, (Number(launch.quoteReserve) / target) * 100);
    })()
    : null;
  const status = launchStatus(launch);
  const symbol = launch.symbol ?? "";
  return (
    <article className="token-card live-launch-card">
      <div className="launch-card-top">
        <span className="token-mark launch-logo" style={{ "--token": "#63dcca" } as CSSProperties} aria-hidden="true">
          <i>{symbol ? symbol.slice(0, 2) : "0x"}</i>
        </span>
        <div className="launch-card-name">
          <b>{launch.name ?? "Name unavailable"}</b>
          <small>{symbol || "Ticker not read"} · Config #{launch.configId}</small>
        </div>
        <span className={`launch-status ${status.tone}`}>{status.label}</span>
      </div>
      <div className="launch-badges">
        {launch.verified
          ? <span className="launch-badge ok" title="Factory index, token metadata and curve getters all read on GIWA Sepolia. Not an audit.">Verified read</span>
          : <span className="launch-badge warn">Unverified read</span>}
        <span className="launch-badge">GIWA Sepolia</span>
      </div>
      <div className="card-metrics">
        <span>
          Spot<b>{spotText}</b>
        </span>
        <span>
          Progress<b>{progress === null ? "Not read" : `${progress.toFixed(1)}%`}</b>
        </span>
      </div>
      {progress !== null && <Progress value={progress} />}
      <div className="launch-card-actions">
        <Link className="launch-details" href={`/trade?token=${launch.address}`}>Quick Buy</Link>
        <Link className="launch-secondary" href={`/launch/91342/${launch.address}`} aria-label={`Open ${launch.name ?? launch.address} details`}>Details</Link>
      </div>
      <a className="launch-explorer" href={`${GIWA_EXPLORER}/address/${launch.address}`} target="_blank" rel="noreferrer">
        {launch.address.slice(0, 8)}…{launch.address.slice(-6)} ↗
      </a>
    </article>
  );
}
