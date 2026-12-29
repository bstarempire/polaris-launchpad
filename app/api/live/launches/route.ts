import { AmmoraDataApiClient } from "@ammora-protocol/sdk";
import { NextResponse } from "next/server";
import { GIWA_CHAIN_ID, GIWA_DATA_API } from "../../../../lib/live/giwa";
import { prisma } from "../../../../lib/db/prisma";
import { isAddress } from "viem";

export const runtime = "nodejs";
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
  /** True when the index was down and these rows come from the database. */
  databaseFallback?: boolean;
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

type JournalReceipt = {
  blockNumber?: string;
  token?: string;
  curve?: string;
  creator?: string;
  configId?: string;
  protocolVersion?: number;
};

/**
 * Read confirmed launches that /api/live/create saved in Postgres.
 * The journal holds the receipt of each launch, so every field here is real.
 */
async function readDatabaseLaunches(): Promise<Item[]> {
  if (!process.env.DATABASE_URL?.trim()) return [];
  const rows = await prisma.transactionJournal.findMany({
    where: { chainId: GIWA_CHAIN_ID, action: "create-launch", status: "confirmed" },
    orderBy: { submittedAt: "desc" },
    take: 60,
    select: { receipt: true },
  });
  const items: Item[] = [];
  for (const row of rows) {
    const receipt = (row.receipt ?? null) as JournalReceipt | null;
    if (!receipt) continue;
    const { token, curve, creator, configId } = receipt;
    if (
      !token || !isAddress(token, { strict: false })
      || !curve || !isAddress(curve, { strict: false })
      || !creator || !isAddress(creator, { strict: false })
      || !configId || !/^\d+$/.test(configId)
    ) {
      continue;
    }
    items.push({
      address: token,
      curveAddress: curve,
      creatorAddress: creator,
      configId,
      protocolVersion: receipt.protocolVersion ?? 4,
      status: "CONFIRMED",
      createdBlock: receipt.blockNumber ?? "",
      chainId: String(GIWA_CHAIN_ID),
      blacklisted: false,
    });
  }
  return items;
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

    // The index is down. Show the launches this app saved in Postgres instead.
    if (!cursorText) {
      try {
        const databaseItems = await readDatabaseLaunches();
        if (databaseItems.length > 0) {
          const body: ReadyBody = {
            status: "ready",
            mode: "LIVE",
            chainId: GIWA_CHAIN_ID,
            source: "Polaris database (launch journal)",
            items: databaseItems,
            nextCursor: null,
            executionNote: "The launch index did not answer. These are the confirmed launches saved by Polaris, read from the database. Index-only fields may be missing.",
            databaseFallback: true,
          };
          return NextResponse.json(body, {
            headers: { "Cache-Control": "no-store", "X-Polaris-Source": "database" },
          });
        }
      } catch (databaseError) {
        console.error("Launch database fallback read failed", {
          errorName: databaseError instanceof Error ? databaseError.name : "UnknownError",
        });
      }
    }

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
