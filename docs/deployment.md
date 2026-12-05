# Vercel and Supabase deployment preparation

The production deployment is [https://polarispad.vercel.app/](https://polarispad.vercel.app/) on Vercel, with Supabase PostgreSQL as the primary server-side store. The app defaults to live GIWA Sepolia data using `https://sepolia-rpc.giwa.io` for JSON-RPC. Local previews without database credentials may use local-only state; production never falls back to local JSON.

## Vercel environment variables

Add these in **Project Settings → Environment Variables** for the Vercel environments that will use them:

| Variable | Required when | Value |
| --- | --- | --- |
| `DATABASE_URL` | Supabase persistence is enabled | Supabase transaction-pooler URL for serverless runtime connections; use the URI format and `pgbouncer=true` when supplied by Supabase |
| `DIRECT_URL` | Running Prisma migrations | Supabase direct/session connection URL; never use the transaction pooler for migration execution |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary is the selected media provider | Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | Cloudinary is the selected media provider | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Cloudinary is the selected media provider | Cloudinary API secret |

`DATABASE_URL`, `DIRECT_URL`, and Cloudinary credentials are server-only. Do not prefix them with `NEXT_PUBLIC_`. Vercel supplies its own platform metadata variables; a Vercel API token is not an application runtime variable and must not be added to the deployed app's environment.

The checked-in `.env.example` contains empty values, not credentials. Set database URLs in Vercel and, when needed, in the ignored `.env.local` file. Never commit credentials.

## Prisma schema and migrations

`prisma/schema.prisma` defines launch index records, transaction journal records, operator policy reviews, and deployment jobs. The initial PostgreSQL migration is versioned under `prisma/migrations/`.

Commands:

```text
npm run db:generate
npm run db:validate
npm run db:migrate:status
npm run db:migrate:deploy
```

`db:migrate:deploy` applies the reviewed migration to the database selected by Prisma. It is intentionally not invoked by local startup or `next build`. The Operator → Deployment readiness check never applies migrations; it only checks configuration, database reachability, and whether the initial migration is recorded.

## Current readiness and blockers

- The Deployment tab reports the live Vercel URL and secret-free Supabase readiness details.
- Production health reports ready only when Supabase is reachable and the initial migration is applied. Production APIs never substitute local JSON.
- Cloudinary readiness only reports whether its server-side variables exist. Use **Operator → Storage → Test connection** for the provider credential check.
- The wallet-reviewed graduation recommendation is stored in Prisma when `DATABASE_URL` is configured; local preview uses the existing JSON review file only when no database is configured.
- The app does not expose a manual Deploy action. Commits to the connected Vercel deployment branch trigger automatic deployment; rollback and recovery still require owner verification.
- `/create` and Operator → Graduation read enabled configs directly from the permissionless GIWA registry and require WETH quote plus the 6.5 WETH target. They prefer a registry entry whose hash matches the supplied Config receipt, then fall back to enabled Config #7; Config #6 remains blocked regardless of registry status. The existing wallet flow can register a clone only when neither direct option verifies.
- The supplied transaction `0x2577b01d82f3461460e3b09b027a6db559a065c7e6558ea8b901e1cb7edf2df4` succeeds at the expected registry, but its decoded event identifies Config 15 and the SDK currently matches its hash at registry Config 16; Config 17 currently fails the direct SDK read. Do not label that receipt as Config 17 unless the registry identity is reconciled.
