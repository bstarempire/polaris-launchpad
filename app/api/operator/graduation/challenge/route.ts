import { NextResponse } from "next/server";
import { createGraduationReviewChallenge } from "../../../../../lib/operator/graduation-review";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const address = new URL(request.url).searchParams.get("address") || "";
  try {
    return NextResponse.json(createGraduationReviewChallenge(address), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not create review challenge." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
}
