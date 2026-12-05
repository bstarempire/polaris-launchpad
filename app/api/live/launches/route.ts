import { NextResponse } from "next/server";
import { AmmoraDataApiClient } from "@ammora-protocol/sdk";
import { GIWA_CHAIN_ID, GIWA_DATA_API } from "../../../../lib/live/giwa";
import { isAddress } from "viem";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const cursorText = new URL(request.url).searchParams.get("cursor");
  if (cursorText && !/^\d+$/.test(cursorText)) {
    return NextResponse.json({ status: "blocked", reason: "Invalid launch-feed cursor." }, { status: 400 });
  }

  try {
    const data = new AmmoraDataApiClient(GIWA_DATA_API);
    const page = await data.getLaunches({
      chainId: BigInt(GIWA_CHAIN_ID),
      cursor: cursorText ? BigInt(cursorText) : undefined,
      includeBlacklisted: false,
      signal: AbortSignal.timeout(10_000),
    });
    const items = page.items.filter((launch) =>
      launch.chainId === String(GIWA_CHAIN_ID)
      && launch.protocolVersion === 4
      && !launch.blacklisted
      && isAddress(launch.address, { strict: false })
      && isAddress(launch.curveAddress, { strict: false }),
    );

    return NextResponse.json({
      status: "ready",
      mode: "LIVE",
      chainId: GIWA_CHAIN_ID,
      source: "Ammora SDK indexed launches",
      items,
      nextCursor: page.nextCursor,
      executionNote: "Index membership is not proof of trade support. Each detail page authenticates its V4 curve before enabling a wallet action.",
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown launch-index error";
    console.error("GIWA live launch index read failed", error);
    return NextResponse.json({
      status: "blocked",
      mode: "LIVE",
      chainId: GIWA_CHAIN_ID,
      reason: "GIWA launch data is unavailable. Live mode will not show DEMO records.",
      error: message,
    }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
