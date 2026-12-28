import { NextResponse } from "next/server";
import { jsonText } from "./json";

export { bigintJsonReplacer, jsonText } from "./json";

/** NextResponse with a JSON body that is safe for BigInt values. */
export function jsonResponse(data: unknown, init: ResponseInit = {}): NextResponse {
  const headers = new Headers(init.headers);
  if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json; charset=utf-8");
  return new NextResponse(jsonText(data), { ...init, headers });
}
