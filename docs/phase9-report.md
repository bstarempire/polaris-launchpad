# Polaris Pad — Phase 9: trading engine, charts and market data

Date: 2026-12-29. Network: GIWA Sepolia (chain 91342). SDK: `@ammora-protocol/sdk 0.3.9`.
Status: foundation delivered. Bonding-curve trading is wired to real chain reads.
Two items are **not** done: a live wallet transaction on GIWA Sepolia, and
post-graduation pool trades. Both are listed under *Outstanding*.

## 1. Technical audit

### 1.1 Why buy and sell failed

**Cause: the external launch index is down, and every live trade depended on it.**

| Evidence | Result |
| --- | --- |
| `POST https://sepolia-rpc.giwa.io` `eth_blockNumber` | answers, block 45 219 469 |
| `GET https://ammora-giwa-sepolia-data.fly.dev/health` | no answer in 12 s (timeout) |
| `GET /api/live/launches` (old code) | 502 after the 4 s upstream timeout |
| `GET /api/live/status` | `ready`, registry `0xd7e4…abf9`, next Config ID 20 |

`app/api/live/launch/route.ts` (old) required
`AmmoraDataApiClient.getLaunch()` from that host before it would return
`tradeCandidate`. Without it the token page showed *"Live token unavailable"*
and the trade panel was unreachable. So the buy/sell code never ran.

The trade code itself was sound. It already had:

- curve authentication against both GIWA deployments (Config ID, Config hash, quote token, decimals),
- `planSwapExactInput` and `classifyAmmoraV4ExactInputFill`,
- exact `planERC20Approvals` (no unlimited approval),
- `eth_call` simulation plus a fresh quote before every signature,
- `parseAmmoraV4SwapReceipt` reconciliation and an unresolved-transaction lock,
- a Config #6 quarantine.

No contract address, ABI or function signature was wrong or missing. The
failure was **data access**, not execution.

### 1.2 What was missing

- No price, candle, volume or trade history for live tokens.
- No portfolio positions.
- Charts used `lightweight-charts` only on the DEMO page, with generated candles.

### 1.3 What can be reused (and is reused)

- `lib/live/giwa.ts` deployment addresses from the SDK profile objects (never literals).
- `AmmoraV4LaunchCurveClient` (`getState`, `quoteExactInput`, `planSwapExactInput`).
- `getAmmoraV4ConfigAtBlock`, `planERC20Approvals`, `parseAmmoraV4SwapReceipt`.
- `ammoraLaunchFactoryV4Abi` `LaunchCreated` and `ammoraLaunchPoolV4Abi` `Swap` events.
- The whole guarded trade path on the token page (unchanged).

### 1.4 What was replaced

- The external data host as the source of launch identity, trades and prices.
  **Removed from the live read path.**

## 2. Trading engine

New modules:

| File | Role |
| --- | --- |
| `lib/live/indexer.ts` | Launch discovery from factory logs, token→curve resolution, deploy-block search |
| `lib/live/market.ts` | Curve authentication, `Swap` log reader, OHLCV builder, reserve price |
| `lib/live/trading.ts` | `TokenTradingState`, `BondingCurveAdapter`, `graduatedPoolAdapter`, `loadMarket` |
| `app/components/CandleChart.tsx` | Candlestick/line chart, intervals, volume, trade markers |

Design rules kept:

- **One adapter per venue.** A token is read where it actually trades.
- **Bonding curve** = V4 launch curve, status `Trading (1)`. Trades use the existing
  SDK plan → approve → simulate → send → receipt path.
- **Migration ready (2)** = no trade; a permissionless `migrate()` must run first.
- **Graduated (3)** = pool venue, shown read-only (see *Outstanding*).
- **No invented addresses.** Factory, fee policy and registry come from the SDK.
- **No invented prices.** Prices are realized trade prices or the reserve ratio.

### 2.1 Discovery without an index server

The factory view `curveForToken(token)` gives the authoritative curve for any
token. The log index (`LaunchCreated`) fills the Discover list, using windows of
9000 blocks because the public RPC refuses `eth_getLogs` ranges over 10 000.
The index starts at the head and backfills 12 windows per refresh, and its
coverage is reported honestly (`coverage.fromBlock`, `coverage.complete`).

### 2.2 Rate limiting

The public GIWA RPC answered `429 over rate limit` to bursts. `createGiwaPublicClient`
now sends every request through one gate: at most two requests in flight, and a
bounded retry with backoff on 429 and 5xx.

## 3. APIs

| Route | Content |
| --- | --- |
| `GET /api/live/launches` | Indexed launches with name, symbol, curve status, spot price, graduation progress, coverage |
| `GET /api/live/launch?token=` | Authenticated curve, reserves, quote token, venue, trade eligibility, recent trades |
| `GET /api/live/candles?token=&interval=&windows=` | OHLCV candles and trades from real `Swap` logs |
| `GET /api/live/portfolio?address=` | ETH balance, token positions, wallet trade history in the scanned window |

All four return `status: "blocked"` with a reason instead of sample data when a
read fails. No response contains a fabricated number.

## 4. Charts

`CandleChart` uses TradingView Lightweight Charts 5.3:

- candlestick and line modes, intervals 1m 5m 15m 1h 4h 1d,
- volume histogram,
- buy/sell markers per trade,
- zoom and pan from the library itself,
- an explicit empty state when the curve has no trade in the scanned range.

Candles are built only from decoded `Swap` events with a readable block
timestamp. Empty time buckets are skipped, never filled.

## 5. Token page

`/launch/[chainId]/[token]` keeps the Aurora Glass layout and the guarded trade
panel. Changes:

- the chart is now real OHLCV instead of a reserve-ratio line,
- a graduated or migration-ready token shows its reason and sends no trade,
- recent trades and the chart both state the scanned block range.

`/launches/[chainId]/[tokenAddress]` is added as the canonical route from the
brief; it renders the same screen.

## 6. Portfolio

`/portfolio` now reads the connected wallet:

- native ETH balance,
- indexed launch tokens with a non-zero `balanceOf`, valued at the curve reserve ratio (labelled),
- buys and sells by that wallet inside the scanned Swap window, with explorer links.

Average cost and profit are **not** shown. The scanned window is partial, so no
cost basis or P&L is claimed.

## 7. Tests run on GIWA Sepolia (real chain reads)

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | pass |
| `npm run build` | pass, `/launches/[chainId]/[tokenAddress]` compiled |
| `GET /api/live/launches` | `ready`, 13–16 real launches from the log scan, names read (`POLA`, `POL`, `WAYANG`), 8 curve summaries, 7.4 s |
| `GET /api/live/launch?token=0x5B83…5B4ed` | `ready`, `Trading`, `bonding-curve`, `tradeCandidate: true`, resolved by `factory-view`, 3.4 s |
| `GET /api/live/candles?token=0x8Ab8…99A9&interval=1m` | `ready`, 2 real trades → 1 candle, range 45000143–45018142 |
| `GET /api/live/portfolio?address=0x922A…68a3` | `ready`, 1 holding (`ONDEL` 3 485 361.48), 2 trade rows |
| Routes `/launch/…`, `/launches/…`, `/portfolio`, `/launches`, `/create` | HTTP 200 |
| Token page in the cloud browser | chart canvas drawn, 2 trade rows, markers `Buy`/`Sell`, spot `5.5889e-12 WETH`, market cap `0.005589 WETH`, volume `0.001272 WETH` |
| Discover in the cloud browser | table lists the indexed launches with `Active` / `INDEXED` status and the coverage note |

Screenshots: `shots/phase9-token-chart.png`, `shots/phase9-launches.png` (not committed).

Not tested:

- **No wallet transaction was sent.** This VM has no funded test wallet and no
  browser wallet, so create → buy → sell → portfolio were not executed end to end.
- The portfolio page was not viewed with a connected wallet. Its API answered with
  real positions for a chain wallet, but the page shows its connect notice without
  a wallet.
- The buy/sell panel was not exercised; it needs a wallet that can sign.

## 8. Outstanding issues

1. **Live wallet test.** Needs a funded GIWA Sepolia test wallet in a browser.
   The guarded path is unchanged, so this is the same code that was audited before.
2. **Graduated pool trades.** No reviewed pool-router integration exists for the
   canonical V4 pool on GIWA Sepolia in this repo or in SDK 0.3.9's verified
   surface. `graduatedPoolAdapter.supported` is `false` and the page says so.
   Implementing it needs a reviewed router address and calldata contract.
3. **Index depth.** The launch index backfills 12 windows (108 000 blocks) per
   refresh. Until it reaches the factory deploy block (33 189 037), the oldest
   launches are missing and the UI says the coverage is partial.
   A Postgres indexer worker should replace this later; `DATABASE_URL` is not set
   in this environment.
4. **Trade window.** A chart reads 3 windows (27 000 blocks) forward from the
   launch block. Very old and very active curves will be truncated, and the page
   states the scanned range.
5. **Rate limits.** Two requests in flight keeps the public RPC inside its limit,
   but a busy page can still wait a few seconds.
