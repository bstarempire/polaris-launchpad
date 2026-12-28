"use client";

import { useState } from "react";

export type StatusTone = "live" | "demo" | "ok" | "warn" | "blocked" | "neutral";

export function StatusBadge({ tone = "neutral", children }: { tone?: StatusTone; children: React.ReactNode }) {
  return <span className={`status-badge ${tone}`}>{children}</span>;
}

export function Address({
  value,
  explorerUrl,
  label = "address",
  compact = false,
}: {
  value: string;
  explorerUrl?: string;
  label?: string;
  compact?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const short = `${value.slice(0, 6)}…${value.slice(-4)}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <span className="address">
      <code title={value}>{compact ? short : value}</code>
      <button type="button" className="copy-button" onClick={() => void copy()} aria-label={`Copy ${label}`}>
        {copied ? "Copied" : "Copy"}
      </button>
      {explorerUrl && (
        <a className="copy-button" href={explorerUrl} target="_blank" rel="noreferrer" aria-label={`Open ${label} in the explorer`}>
          Explorer ↗
        </a>
      )}
    </span>
  );
}
