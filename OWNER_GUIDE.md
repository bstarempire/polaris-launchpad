# Polaris owner guide

Polaris is currently running in local DEMO mode. Demo data is fictional and cannot submit financial transactions.

## Open the website

Open http://127.0.0.1:3000. Main screens: Discover `/`, Explore `/launches`, a sample token `/launch/91342/0xAUR000000000000000000000000000000000001`, Terminal `/terminal`, Create `/create`, Creator `/creator`, Portfolio `/portfolio`, Revenue `/revenue`, Releases `/vesting`, and Operator `/operator`.

## Preview roles

Use the **Preview scenario** selector to inspect Visitor, Holder, Creator, Release recipient, or Operator views. This selector is a visual preview only.

## Restart later

From the project directory, run `npm run start:local`. The command starts the owned Next.js server on a free loopback port and keeps it running.

## Wallet

**Connect wallet** remains separate from DEMO preview. On a computer, use a browser wallet extension. On a phone, use an injected wallet browser or a configured WalletConnect path. Select GIWA Sepolia chain 91342. Rejections return to the original task. Disconnecting local state does not revoke wallet permissions inside the wallet itself.

Never enter a seed phrase or private key in Polaris.

## Create a token

Use **Create** and follow Details, Policy, Allocations, and Review. The DEMO form saves its name and step in local browser storage. The 6.5 WETH target is a policy proposal only. Live creation remains unavailable until an operator-published, reviewed Config exists.

## Earnings and releases

Open **Revenue** for fee sources and **Releases** for vesting schedules. Demo values do not represent spendable funds. Live claims require wallet authorization and canonical receipt reconciliation.

## Deployment

Open **Operator → Deployment**. It shows the local readiness and missing hosting/storage connections. Polaris has no provider credentials and no remote deployment has been started. **Deploy** will remain disabled until an authenticated operator account and provider setup are available.
