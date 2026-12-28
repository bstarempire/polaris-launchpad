# Protected flows

These behaviours must keep working during any redesign. Read this before you change a component that touches the chain.
Each item shows where the code lives and what must not change.

## 1. Chain identity and deployment addresses

- `lib/live/giwa.ts` defines `GIWA_CHAIN_ID = 91342`, the RPC URL, the data API URL, and both deployments.
- Contract addresses come from the SDK profile objects. Do not paste new addresses or change the network.
- `lib/live/standard-config.ts` resolves the Standard Config: the receipt-matched registry entry first, then enabled Config #7, and always rejects Config #6.
- Do not change the 6.5 WETH target (`6500000000000000000` raw) anywhere.

## 2. Token authenticity checks

`app/api/live/launch/route.ts` verifies, in this order: index identity (chain, address, protocol version 4), curve base token, Config ID, Config hash, quote token, token decimals, and trade eligibility. Any change must keep every check and keep the failure closed (no token page, no trade button).

## 3. Approvals and swaps

`app/launch/[chainId]/[token]/page.tsx`:

- `planSwapExactInput` → `classifyAmmoraV4ExactInputFill` (full fill only, non-zero output).
- `planERC20Approvals` with the exact amount. Never request an unlimited allowance.
- Re-read the quote and compare with `sameReviewedQuote` before the approval and again before the trade.
- Assert wallet account and chain immediately before signing.
- `eth_call` simulation before `eth_sendTransaction`.

## 4. No duplicate sends

- `sendAndVerify` returns the hash, waits for the receipt, checks the canonical block, and never resends.
- `unresolvedTransaction` blocks further approvals and trades in that view.
- Receipt parsing must stay: `parseAmmoraV4SwapReceipt`, `parseAmmoraV4LaunchCreatedReceipt`.
- Do not add automatic retry or "try again" that re-submits.

## 5. Live create

`app/api/live/create/route.ts`:

- `prepare` builds calldata from the verified Config and simulates it.
- `confirm` waits for the receipt, matches creator, Config ID, Config hash, metadata URI, quote token and target before writing the Prisma journal.
- Keep the journal write and its `upsert` key (`chainId_transactionHash`).

## 6. Honest data states

- Live mode never shows sample prices, volume, market cap, holders, rewards, or history.
- Each placeholder must say why it is unavailable.
- Demo samples must stay labelled and must never accept a transaction.

## 7. Wallet safety

- No seed phrase or private key is ever requested.
- No transaction is signed on page load or without an explicit user action.
- Account or network change invalidates any reviewed quote.
- Disconnecting the app does not revoke wallet-site permissions; the UI must keep saying so.

## 8. Server trust

- Server routes re-validate every value that matters: addresses, hashes, Config IDs, metadata URIs, receipt contents.
- Client input is never trusted for amounts, targets, or identities.

## Verification after a change

```text
npx tsc --noEmit
npm run build
```

Plus a manual check of the token page review panel and `/create` review step on a phone viewport.

## Upload authorization (Phase 5)

Both Cloudinary routes (`/api/storage/cloudinary/image`, `/api/storage/cloudinary/metadata`) accept a request only when all of these hold:

1. The `Origin` host matches the `Host` header (same site).
2. The request is inside the in-memory rate limit (5 per minute per IP).
3. The file passes size and type checks: PNG or JPEG by file header, 1 byte to 10 MB for images, 64 KB for metadata.
4. The request carries `x-polaris-address`, `x-polaris-issued` and `x-polaris-signature`, and the signature is a valid EIP-191 signature from that address over the exact text `Polaris upload authorization` with the content SHA-256 and the issue time.
5. The issue time is not older than 5 minutes and not in the future. The server recomputes the SHA-256 of the received bytes, so a file changed after signing is rejected.

The server never trusts a client-supplied hash for the gate; it hashes the bytes it received. Keep this order: origin, rate limit, size and type, signature.
