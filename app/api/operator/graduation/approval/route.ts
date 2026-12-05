import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { verifyMessage } from "viem";
import {
  consumeGraduationReviewChallenge,
  graduationReviewTerms,
} from "../../../../../lib/operator/graduation-review";
import { prisma } from "../../../../../lib/db/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ApprovalRecord = {
  status: "wallet-reviewed";
  scope: "off-chain-recommendation-only";
  chainId: number;
  chainName: string;
  quoteToken: string;
  targetRaw: string;
  targetFormatted: string;
  reviewer: `0x${string}`;
  reviewedAt: string;
};

const recordPath = path.join(process.cwd(), "data", "operator", "graduation-policy-review.json");

export async function GET() {
  if (process.env.NODE_ENV === "production" || process.env.DATABASE_URL?.trim()) {
    try {
      const record = await prisma.operatorPolicyReview.findFirst({
        where: {
          chainId: graduationReviewTerms.chainId,
          scope: "off-chain-recommendation-only",
        },
        orderBy: { reviewedAt: "desc" },
      });
      if (!record) {
        return NextResponse.json({ status: "not-reviewed" }, { headers: { "Cache-Control": "no-store" } });
      }
      return NextResponse.json({
        status: "wallet-reviewed",
        scope: "off-chain-recommendation-only",
        ...graduationReviewTerms,
        reviewer: record.reviewerAddress,
        reviewedAt: record.reviewedAt.toISOString(),
      }, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      console.error("Could not read the Supabase graduation review", error);
      return NextResponse.json({ error: "Could not read the saved review from Supabase PostgreSQL." }, { status: 500 });
    }
  }

  try {
    const record = JSON.parse(await readFile(recordPath, "utf8")) as ApprovalRecord;
    return NextResponse.json(record, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return NextResponse.json({ status: "not-reviewed" }, { headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json({ error: "Could not read the saved review record." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  let body: { address?: string; nonce?: string; signature?: `0x${string}` };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid review request." }, { status: 400 });
  }
  if (!body.address || !body.nonce || !body.signature) {
    return NextResponse.json({ error: "Wallet, one-time code and signature are required." }, { status: 400 });
  }

  try {
    const challenge = consumeGraduationReviewChallenge(body.nonce, body.address);
    let valid = false;
    try {
      valid = await verifyMessage({
        address: challenge.address,
        message: challenge.message,
        signature: body.signature,
      });
    } catch {
      valid = false;
    }
    if (!valid) {
      return NextResponse.json({ error: "Wallet signature did not verify for this review." }, { status: 401 });
    }

    const record: ApprovalRecord = {
      status: "wallet-reviewed",
      scope: "off-chain-recommendation-only",
      ...graduationReviewTerms,
      reviewer: challenge.address,
      reviewedAt: new Date().toISOString(),
    };
    if (process.env.NODE_ENV === "production" || process.env.DATABASE_URL?.trim()) {
      await prisma.operatorPolicyReview.create({
        data: {
          chainId: record.chainId,
          reviewerAddress: record.reviewer,
          scope: record.scope,
          terms: {
            chainName: record.chainName,
            quoteToken: record.quoteToken,
            targetRaw: record.targetRaw,
            targetFormatted: record.targetFormatted,
          },
          reviewedAt: new Date(record.reviewedAt),
        },
      });
      return NextResponse.json(record, { headers: { "Cache-Control": "no-store" } });
    }

    const directory = path.dirname(recordPath);
    await mkdir(directory, { recursive: true });
    const temporaryPath = `${recordPath}.${randomBytes(8).toString("hex")}.tmp`;
    await writeFile(temporaryPath, JSON.stringify(record, null, 2), { flag: "wx" });
    await rename(temporaryPath, recordPath);

    return NextResponse.json(record, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not verify the wallet review.";
    const status = /signature did not verify/i.test(message) ? 401 : /expired|wallet changed|valid connected wallet/i.test(message) ? 400 : 500;
    return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
  }
}
