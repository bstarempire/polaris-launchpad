# PolarisPad — Mobile-First Platform Refactor

Date: 2026-12-30. Network: GIWA Sepolia (chain 91342). Website: https://www.polarispad.online/

## 1. Audit (before changes)

Existing code that was reused:

- `app/components/Polaris.tsx` (`AppShell`, wallet context, header wallet and network controls, switch to GIWA, search).
- Phase 9 modules: `lib/live/indexer.ts`, `lib/live/market.ts`, `lib/live/trading.ts`, `lib/live/giwa.ts`.
- APIs: `/api/live/launches`, `/api/live/launch`, `/api/live/candles`, `/api/live/portfolio`, `/api/live/status`, `/api/live/create`.
- `app/components/CandleChart.tsx` (Lightweight Charts), `/launch/[chainId]/[token]`, `/launches/[chainId]/[tokenAddress]`, `/portfolio`, `/launches`, Create flow in `GenericPage.tsx`.

Problems found:

- Bottom navigation had 5 tabs (Discover, Token Launchpad, Creator, Rewards, Portfolio) — not the approved 4.
- Home was a hero plus 6 tools with old labels, no search, no filters and no launch cards.
- `/terminal` showed address-only cards from the dead external index; there was no Trade tab or token picker.
- Token page and Portfolio page called `useContext(WalletContext)` while rendering `AppShell` themselves. The hook ran above the provider, so the connected wallet was always empty on those pages. This is fixed by moving the content into components rendered inside `AppShell`.
- Candles had 1m/5m/15m/1h/4h/1d (no 24h control); no stale-data label and no retry.
- Trade panel had one fixed 1% slippage, no quick amounts, no read-only quote, no price impact warning and no mobile collapse.
- Portfolio had no Balances/Rewards sub-tabs; Rewards exists only as an honest "no program" state (no backend).
- Create was one long form with no step progress, no live preview and no redirect to Trade.
- No global wrong-network banner and no Risk Disclaimer page/footer link.

Missing backend capabilities (reported, not faked):

- No rewards program backend (points, claimable, referral, leaderboard) → shown as unavailable/coming soon.
- No holder index → Holders section states that no list exists.
- No LP / pool router integration → LP positions and Add/Remove Liquidity are disabled with a reason.
- No scheduled/upcoming launches in the factory → Upcoming filter shows an honest empty state.
- 24h price change is computed only when the scanned trade window covers at least 24 hours; otherwise it shows "Not enough data".
- No short description field in the launch list API (metadata URI is stored but not resolved to text on the list) → description is hidden on cards.

## 2. Changes by stage

### Stage 1 — Navigation
- `NAV_ITEMS` is exactly Discover `/`, Trade `/trade`, Launches `/launches`, Portfolio `/portfolio`, in that order, with inline SVG icons.
- Token routes (`/launch/...`) and `/terminal` highlight Trade. `/portfolio?tab=...` highlights Portfolio. `/launches` highlights Launches.
- Bottom nav: 4 equal columns, active highlight, `env(safe-area-inset-bottom)`, main bottom padding 86px.
- Header wallet and network controls are unchanged.

### Stage 2 — Discover and Quick Access
- `HomeScreen.tsx`: hero with trust line "No-code • LP Lock • Verified Contracts".
- Quick Access cards: Explore Launches, Create Token, Launches, Trade, Rewards (`/portfolio?tab=rewards`), Portfolio (`/portfolio?tab=balances`).
- Search and filter chips: All, Live, Upcoming, Graduated, Verified, Mine.
- Cards (`LiveLaunchCard`): logo initial, name, ticker, status, verified read badge, spot price, graduation progress where reserves exist, Quick Buy (opens `/trade?token=...`), Details, explorer link. Missing data shows "—".
- Verified = factory index, token metadata and curve getter summary all read. The UI states this is not an audit.

### Stage 3 — Trade tab and token detail
- New `app/trade/page.tsx`: token picker (indexed launches, active first), address input, direct `/trade?token=<address>` loading. The token screen is the same `LiveTokenInner` used by `/launch/[chainId]/[token]`.
- New `/api/live/quote`: read-only `quoteExactInput` on the authenticated curve (15 s market cache), returns expected output, minimum output for the chosen slippage, fee, price impact and input balance. No signature, no transaction.
- Token header adds 24h change (real or "Not enough data") and keeps spot, market cap, volume, copy + explorer.
- Chart: intervals 1m, 5m, 1h, 24h; loading, empty, blocked + retry, partial-data (stale) banner, coverage note.
- Buy/Sell terminal: Buy/Sell toggle, amount, 25/50/100%, slippage 0.5/1/2%, estimated tokens/native received, minimum receive, price impact and fee, 5% impact warning, "Confirm Buy/Sell", then the existing reviewed sign/approve path with pending/success/error messages. Guarded path unchanged: simulate, exact approval, receipt reconciliation, unresolved lock.
- Mobile: trade panel is collapsed by default behind "Show trade"; it stays in page flow below the chart and never covers chart controls or the bottom nav.
- Secondary: Recent Trades (real Swap logs), Holders (honest unavailable state).
- Graduated/migration-ready curves keep the trading engine's reason text and send no trade.

### Stage 4 — Launches tab
- `app/launches/page.tsx` rewritten to live-only: totals (indexed, live, graduated, verified reads), search, the same 6 filters, Create Token button, cards with Quick Buy → Trade.
- `/api/live/launches` adds `verified`, `verifiedNote` and `metadataURI`. Curve summaries are limited to the newest 24 launches and cached 60 s to stay inside the public RPC rate limit.

### Stage 5 — Portfolio and Rewards
- `app/portfolio/page.tsx`: URL-driven sub-tabs `Balances` and `Rewards` (`?tab=rewards`, `?tab=balances`; back button works).
- Balances: ETH balance, token holdings with spot value (reserve ratio), recent buy/sell history in scanned Swap window, cost basis/P&L marked "Not shown" with reason, LP section unavailable, Add/Remove Liquidity disabled with reason.
- Rewards: points, claimable, pending, leaderboard marked Coming soon; referral generator unavailable; no claim button.

### Stage 6 — Create Token
- New `app/components/CreateWizard.tsx` used by `/create`.
- 4-step wizard with progress bar, per-step validation, live preview card, artwork upload, supply presets, links, vesting, revocation toggles, review screen.
- Review shows real fee/gas estimate from new `GET /api/live/create` (Standard Config pool creation fee + current GIWA gas price). Gas used is left to the wallet simulation.
- After a confirmed `LaunchCreated` receipt the page shows success and redirects to `/trade?token=<deployed token>` after 3 seconds (plus an "Open Trade now" link).

### Stage 7 — Network and trust
- Global wrong-network banner in `AppShell` with "Switch to GIWA" using `wallet_switchEthereumChain` / `wallet_addEthereumChain`.
- New `/risk` page (Risk Disclaimer) and footer links: Risk Disclaimer, Terms, Privacy. Home footer also updated.
- Config #6 quarantine, graduated-pool reason and chain-log provenance remain visible.

## 3. Files

Created:
- `app/trade/page.tsx`
- `app/api/live/quote/route.ts`
- `app/components/CreateWizard.tsx`
- `app/components/refactor.css`
- `app/risk/page.tsx`
- `docs/mobile-refactor-report.md`

Modified:
- `app/components/Polaris.tsx` (4-tab nav, icons, wrong-network banner, footer, menu link)
- `app/components/HomeScreen.tsx` (discovery home)
- `app/components/TokenCard.tsx` (real launch card, Quick Buy)
- `app/components/CandleChart.tsx` (1m/5m/1h/24h, stale banner, retry)
- `app/launch/[chainId]/[token]/page.tsx` (context fix, 24h change, quote terminal, quick amounts, slippage, impact, mobile collapse, Holders)
- `app/launches/page.tsx` (live Launches tab)
- `app/portfolio/page.tsx` (Balances/Rewards tabs)
- `app/components/GenericPage.tsx` (Create uses the wizard)
- `app/api/live/launches/route.ts` (verified, metadataURI, summary limit/cache)
- `app/api/live/launch/route.ts` (24h change)
- `app/api/live/candles/route.ts` (24h interval)
- `app/api/live/create/route.ts` (GET fee/gas estimate)
- `lib/live/market.ts` (24h interval)
- `app/components/ui.css` (4-column bottom nav, icon layout, 86px main padding)
- `app/layout.tsx` (loads `refactor.css`)

## 4. Test results

Checks run in this workspace:

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | pass |
| `npm run build` | pass (includes `/trade`, `/risk`, `/api/live/quote`) |
| Route checks (`/`, `/trade`, `/launches`, `/portfolio`, `/portfolio?tab=rewards`, `/create`, `/risk`, `/launch/...`, `/trade?token=...`, `/api/live/quote`) | all HTTP 200 |
| `GET /api/live/quote?token=0x8Ab8…99A9&side=buy&amount=0.0001&slippageBps=50` | `ready`, full fill 929 831.893026 WAYANG, min 925 182.733561 (0.5%), fee 0.00000095 WETH, price impact 1824.27%, warning true |
| `GET /api/live/launch?token=0x8Ab8…99A9` | `ready`, bounce curve, 2 trades, spot 5.5889e-12 WETH, market cap 0.005589 WETH, volume 0.001272 WETH, 24h change null with reason (window < 24h at the time of the first call) |
| `GET /api/live/create` (fee estimate) | `ready` in wizard test: pool creation fee 0 ETH · Config #16, gas price 0.0010 gwei |
| Browser: home | 4 bottom tabs in order, trust line, 6 Quick Access cards, 6 filter chips, 14 launch cards |
| Browser: Quick Access Rewards | `/portfolio?tab=rewards`, Rewards tab selected, honest no-program panel |
| Browser: Quick Access Portfolio | `/portfolio?tab=balances`, Balances selected |
| Browser: back button | returns to `/` from `/portfolio?tab=rewards` |
| Browser: Trade tab | picker loads indexed launches, Trade tab active |
| Browser: launch card Quick Buy | `/trade?token=0xB894…00b4`, Trade tab active |
| Browser: token page (WAYANG) | header stats, chart canvas (7 canvas elements), partial-data banner, 2 trade rows, Holders state, trade panel collapsed by default, opens with "Show trade" |
| Browser: terminal quote | amount 0.0001 → estimated receive, min receive at 1%, price impact 1824.27%, high-impact warning, 25/50/100%, 0.5/1/2% slippage, "Confirm Buy" disabled without wallet |
| Browser: Launches | 14 launches, 8 live, 8 verified reads, filters, Create Token button, Quick Buy → Trade |
| Browser: Create wizard | 4-step progress, empty-form validation error, live preview updates ("Aurora Test / $AUR"), step 2, step 4 review + real fee estimate, "Approve in wallet" disabled without wallet |
| Viewport 320/360/390/430/1280 on `/`, `/trade`, `/launches`, `/portfolio` (both tabs), `/create`, `/risk` | 0 horizontal overflow, 4 nav items, nav hidden at 1280, main padding 86px on mobile |

Screenshots (in `shots/`, not committed): `refactor-home-390.png`, `refactor-portfolio-390.png`, `refactor-portfolio-rewards-390.png`, `refactor-trade-picker-390.png`, `refactor-token-mobile-390.png`, `refactor-token-trade-390.png`, `refactor-launches-390.png`, `refactor-create-step2-390.png`, `refactor-create-review-390.png`.

## 5. Status by category

Implemented and tested (browser/API/build):
- 4-tab navigation, active states, back navigation, deep links, mobile padding and safe area.
- Discover quick access, search, filters, launch cards, Quick Buy → Trade.
- Trade picker, direct token route, token header stats, real chart with 1m/5m/1h/24h, partial-data banner, empty/blocked/retry states.
- Read-only quote, estimated receive, min receive, slippage selector, quick amounts, price impact warning, confirm button disabled without wallet.
- Launches tab with real data, Create Token entry, verified read distinction.
- Portfolio Balances/Rewards tabs and honest unavailable states.
- Create wizard steps, validation, preview, review, real fee/gas read, Approve disabled without wallet.
- Wrong-network banner code and footer/legal pages render.

Implemented but NOT tested against a real wallet transaction:
- Wallet connection, wrong-network banner display and "Switch to GIWA" click (no browser wallet in this VM).
- Confirm Buy/Sell with a real wallet (approval + swap send + receipt reconciliation). The guarded code path is unchanged from Phase 9.
- Create Token deploy + redirect (needs a funded wallet and DB-backed `/api/live/create` confirm).
- Portfolio data view with a connected wallet (API tested in Phase 9; page now fixed to read the wallet context inside `AppShell`).

Blocked by missing backend/contract support:
- Rewards (points, claimable, referral, leaderboard): no program backend.
- Holders list: no holder index.
- LP positions and Add/Remove Liquidity: no reviewed pool router.
- Upcoming launches: no scheduled launches in the factory.
- 24h change: only when the scanned trade window covers 24 hours.
- Graduated pool trades: `graduatedPoolAdapter.supported` stays `false`.

Not implemented:
- Sparklines on launch cards (no per-token candle data in the list API; no fake series added).
- Short description on cards (metadata URI is not resolved to text in the list API).
- Automated test suite: the repository has no test script.

## 6. Known limits

- The public GIWA RPC rate limit can still make one request fail during a burst; pages show error states with a retry button instead of sample data.
- The launch index backfills a bounded window per refresh; older launches stay outside the verified summary limit until scanned.
