# Polaris owner guide

Polaris defaults globally to LIVE GIWA Sepolia. DEMO samples are fictional, appear only after choosing a Preview scenario, and cannot submit financial transactions.

## Open the website

Open http://127.0.0.1:3000. Main screens: Discover `/`, Explore `/launches`, a sample token `/launch/91342/0xAUR000000000000000000000000000000000001`, Terminal `/terminal`, Create `/create`, Creator `/creator`, Portfolio `/portfolio`, Revenue `/revenue`, Releases `/vesting`, and Operator `/operator`.

## Preview roles

The **Preview scenario** selector starts at **Live (On-Chain)**. When disconnected, choose Visitor, Holder, Creator, Release recipient, or Operator to view fictional preview data. Connecting a wallet returns the app to Live; preview roles do not authenticate or authorize actions.

## Restart later

From the project directory, run `npm run start:local`. The command starts the owned Next.js server on a free loopback port and keeps it running.

## Wallet

**Connect wallet** remains separate from Preview. On a computer, use a browser wallet extension. On a phone, use an injected wallet browser or a configured WalletConnect path. Select GIWA Sepolia chain 91342. Rejections return to the original task. Disconnecting local state does not revoke wallet permissions inside the wallet itself.

Never enter a seed phrase or private key in Polaris.

## Create a token

Use **Create** and follow Details, Policy, Allocations, and Review. Local draft details are saved in browser storage. Create and Operator → Graduation read the GIWA registry directly, verify the enabled 6.5 WETH target with WETH as quote, prefer a receipt-matched Config, and use enabled Config #7 as fallback. Config #6 remains blocked.

## Earnings and releases

Open **Revenue** for fee sources and **Releases** for vesting schedules. Demo values do not represent spendable funds. Live claims require wallet authorization and canonical receipt reconciliation.

## Deployment

Open **Operator → Deployment**. It shows the local readiness and missing hosting/storage connections. Polaris has no provider credentials and no remote deployment has been started. **Deploy** will remain disabled until an authenticated operator account and provider setup are available.
