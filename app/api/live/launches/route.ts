import { AmmoraDataApiClient } from "@ammora-protocol/sdk";
import { NextResponse } from "next/server";
import { GIWA_CHAIN_ID, GIWA_DATA_API } from "../../../../lib/live/giwa";
import { isAddress } from "viem";

export const dynamic = "force-dynamic";
// Keep the function short. A slow upstream must not use the whole budget.
export const maxDuration = 15;

// The index upstream answered slowly or not at all in production. Wait 4 s,
// then answer. A hard stop leaves room to write a clean error inside 15 s.
const UPSTREAM_TIMEOUT_MS = 4_000;
// A page that is younger than this is served without a second upstream call.
const FRESH_MS = 20_000;
// If the upstream fails, the last good page may still be served for a while.
// It is real indexed data, so it is labelled with its age, never edited.
const STALE_MS = 5 * 60_000;
const MAX_CACHED_PAGES = 20;

type Item = {
  address: string;
  curveAddress: string;
  creatorAddress: string;
  configId: string;
  protocolVersion: number;
  status: string;
  createdBlock: string;
  chainId: string;
  blacklisted: boolean;
};

type ReadyBody = {
  status: "ready";
  mode: "LIVE";
  chainId: number;
  source: string;
  items: Item[];
  nextCursor: string | null;
  executionNote: string;
  cachedAt?: string;
  stale?: boolean;
};

const pages = new Map<string, { body: ReadyBody; storedAt: number }>();

function cacheKey(cursorText: string | null) {
  return cursorText ?? "first";
}

async function readIndex(cursorText: string | null): Promise<ReadyBody> {
  const data = new AmmoraDataApiClient(GIWA_DATA_API);
  const page = await data.getLaunches({
    chainId: BigInt(GIWA_CHAIN_ID),
    cursor: cursorText ? BigInt(cursorText) : undefined,
    includeBlacklisted: false,
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
  const items: Item[] = page.items
    .filter((launch) =>
      launch.chainId === String(GIWA_CHAIN_ID)
      && launch.protocolVersion === 4
      && !launch.blacklisted
      && isAddress(launch.address, { strict: false })
      && isAddress(launch.curveAddress, { strict: false }),
    )
    .map((launch) => ({
      address: launch.address,
      curveAddress: launch.curveAddress,
      creatorAddress: launch.creatorAddress,
      configId: launch.configId,
      protocolVersion: launch.protocolVersion,
      status: launch.status,
      createdBlock: launch.createdBlock,
      chainId: launch.chainId,
      blacklisted: launch.blacklisted,
    }));

  return {
    status: "ready",
    mode: "LIVE",
    chainId: GIWA_CHAIN_ID,
    source: "Ammora SDK indexed launches",
    items,
    nextCursor: page.nextCursor,
    executionNote: "Index membership is not proof of trade support. Each detail page authenticates its V4 curve before enabling a wallet action.",
  };
}

function remember(key: string, body: ReadyBody) {
  if (pages.size >= MAX_CACHED_PAGES) pages.clear();
  pages.set(key, { body, storedAt: Date.now() });
}

export async function GET(request: Request) {
  const cursorText = new URL(request.url).searchParams.get("cursor");
  if (cursorText && !/^\d+$/.test(cursorText)) {
    return NextResponse.json({ status: "blocked", reason: "Invalid launch-feed cursor." }, { status: 400 });
  }

  const key = cacheKey(cursorText);
  const cached = pages.get(key);
  const age = cached ? Date.now() - cached.storedAt : Number.POSITIVE_INFINITY;

  if (cached && age < FRESH_MS) {
    return NextResponse.json(
      { ...cached.body, cachedAt: new Date(cached.storedAt).toISOString() },
      { headers: { "Cache-Control": "no-store", "X-Polaris-Cache": "fresh" } },
    );
  }

  try {
    const body = await readIndex(cursorText);
    remember(key, body);
    return NextResponse.json(body, {
      headers: { "Cache-Control": "no-store", "X-Polaris-Cache": "miss" },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown launch-index error";
    console.error("GIWA live launch index read failed", {
      message,
      upstream: GIWA_DATA_API,
      timeoutMs: UPSTREAM_TIMEOUT_MS,
    });

    // A quiet upstream must not blank the page while a real page is still recent.
    if (cached && age < STALE_MS) {
      return NextResponse.json(
        {
          ...cached.body,
          stale: true,
          cachedAt: new Date(cached.storedAt).toISOString(),
        },
        { headers: { "Cache-Control": "no-store", "X-Polaris-Cache": "stale" } },
      );
    }

    return NextResponse.json({
      status: "blocked",
      mode: "LIVE",
      chainId: GIWA_CHAIN_ID,
      reason: "GIWA launch data is unavailable. Live mode will not show DEMO records.",
      error: message,
    }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
