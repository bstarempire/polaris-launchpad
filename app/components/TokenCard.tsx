"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
import { Progress, TokenMark, type Token } from "./Polaris";
import { Address } from "./ui";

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

/** Indexed launch card. Every number is a chain read; a missing read shows a dash. */
export function LiveLaunchCard({ launch }: { launch: LiveLaunchRecord }) {
  const spot = launch.spotPrice ? Number(launch.spotPrice) : null;
  const spotText = spot && Number.isFinite(spot)
    ? spot.toLocaleString(undefined, { maximumFractionDigits: spot < 0.001 ? 10 : 6 })
    : "—";
  const progress = launch.baseReserve && launch.quoteReserve && launch.migrationQuoteThreshold
    ? (() => {
      const target = Number(launch.migrationQuoteThreshold);
      if (!Number.isFinite(target) || target <= 0) return null;
      return Math.min(100, (Number(launch.quoteReserve) / target) * 100);
    })()
    : null;
  return (
    <div className="token-card live-launch-card">
      <span className="token-mark" style={{ "--token": "#63dcca" } as CSSProperties} aria-hidden="true">
        <i>{(launch.symbol ?? "0x").slice(0, 2)}</i>
      </span>
      <span className="phase">{launch.curveStatusLabel ?? "Not read"}</span>
      <h3>
        <Link href={`/launch/91342/${launch.address}`}>{launch.name ?? "Token"}</Link>
      </h3>
      <small>{launch.symbol ?? "—"} · Config #{launch.configId}</small>
      <div className="card-metrics">
        <span>
          Spot<b>{spotText} WETH</b>
        </span>
        <span>
          Network<b>GIWA Sepolia</b>
        </span>
      </div>
      {progress !== null && <div className="card-progress">
        <span>Graduation <b>{progress.toFixed(1)}%</b></span>
        <Progress value={progress}/>
      </div>}
      <Address
        value={launch.address}
        label="token address"
        explorerUrl={`${GIWA_EXPLORER}/address/${launch.address}`}
      />
    </div>
  );
}
