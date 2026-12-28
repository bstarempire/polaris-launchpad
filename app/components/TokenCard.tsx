"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
import { Progress, TokenMark, type Token } from "./Polaris";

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
};

function shortAddress(value: string) {
  return `${value.slice(0, 8)}…${value.slice(-4)}`;
}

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

/** Indexed launch card. Shows index fields only; no price, volume or holders. */
export function LiveLaunchCard({ launch }: { launch: LiveLaunchRecord }) {
  return (
    <Link className="token-card live-launch-card" href={`/launch/91342/${launch.address}`}>
      <span className="token-mark" style={{ "--token": "#63dcca" } as CSSProperties} aria-hidden="true">
        <i>0x</i>
      </span>
      <span className="phase">{launch.status}</span>
      <h3 title={launch.address}>
        {launch.address.slice(0, 10)}…{launch.address.slice(-6)}
      </h3>
      <small>
        V{launch.protocolVersion} · Config #{launch.configId}
      </small>
      <div className="card-metrics">
        <span>
          Curve<b title={launch.curveAddress}>{shortAddress(launch.curveAddress)}</b>
        </span>
        <span>
          Created block<b>{launch.createdBlock}</b>
        </span>
      </div>
      <p className="card-note">No price, volume or holder data is indexed for this launch.</p>
    </Link>
  );
}
