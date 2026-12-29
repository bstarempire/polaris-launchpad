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

/** Indexed launch card. Shows the token address, the network and an explorer link. */
export function LiveLaunchCard({ launch }: { launch: LiveLaunchRecord }) {
  return (
    <div className="token-card live-launch-card">
      <span className="token-mark" style={{ "--token": "#63dcca" } as CSSProperties} aria-hidden="true">
        <i>0x</i>
      </span>
      <h3>
        <Link href={`/launch/91342/${launch.address}`}>Token</Link>
      </h3>
      <Address
        value={launch.address}
        label="token address"
        explorerUrl={`${GIWA_EXPLORER}/address/${launch.address}`}
      />
      <div className="card-metrics">
        <span>
          Network<b>GIWA Sepolia</b>
        </span>
      </div>
    </div>
  );
}
