# Vercel and Supabase deployment preparation

The selected target is Vercel for hosting and Supabase PostgreSQL for remote data. The local app remains in DEMO mode when no database credentials are present; in that case it continues to use its existing local JSON and browser storage paths.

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

The checked-in `.env.example` contains empty values, not credentials. For local DEMO, leave the database variables unset. For a live database check, populate both URLs in the ignored `.env.local` file and restart the local server.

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

- The Deployment tab now targets Vercel + Supabase and reports secret-free readiness details.
- Local DEMO without database URLs remains available on local JSON/filesystem storage. Production health does not silently substitute local demo storage; a configured database still reports blocked until application persistence adapters are integrated.
- Cloudinary readiness only reports whether its server-side variables exist. Use **Operator → Storage → Test connection** for the provider credential check.
- Existing launch, transaction, and operator data paths have not yet been migrated to Prisma. Adding a schema does not make these records durable on Vercel.
- No Vercel project/account, authenticated deployment runner, Supabase project/credentials, backup policy, or rollback workflow is connected in this workspace. The final Deploy action is therefore unavailable, and no remote resources have been provisioned.
- Do not describe this state as production-ready. Database credentials, a connected hosting runner, persistence adapters, and deployment/recovery automation remain prerequisites.
