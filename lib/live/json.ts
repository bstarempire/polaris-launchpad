/**
 * JSON replacer that turns every BigInt into a decimal string.
 * Use it for anything that came from a transaction receipt, an RPC result
 * or decoded event args, because JSON.stringify throws on BigInt.
 */
export const bigintJsonReplacer = (_key: string, value: unknown): unknown =>
  typeof value === "bigint" ? value.toString() : value;

/** JSON.stringify that never throws on BigInt. */
export function jsonText(data: unknown): string {
  return JSON.stringify(data, bigintJsonReplacer);
}
