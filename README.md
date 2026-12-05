# Polaris

Polaris is a complete local launchpad UI and integration scaffold in an Aurora Glass theme.

## Run

Node 24 or newer is recommended.

```text
npm run start:local
```

The local preview is http://127.0.0.1:3000.

## Health

http://127.0.0.1:3000/api/health

## Build

```text
npm run build
```

The committed lockfile is used for reproducible installation. GIWA Sepolia is the default network and launch-index source; the DEMO sample feed remains available as an explicit preview. Wallet transactions still require user confirmation and an enabled, verified on-chain Config.

## Supabase PostgreSQL and Vercel preparation

The Prisma schema and initial PostgreSQL migration are in `prisma/`. Supabase PostgreSQL is the production store; production APIs fail closed when it is unavailable and never fall back to local JSON. Local preview mode may use local-only persistence when database credentials are absent.

For Vercel, add these server-only variables under Project Settings → Environment Variables:

```text
DATABASE_URL=Supabase transaction-pooler connection string
DIRECT_URL=Supabase direct/session connection string
```

Use the pooler URL for `DATABASE_URL` (Supabase pooler connection strings commonly include `pgbouncer=true`) and the direct/session URL for `DIRECT_URL`, which Prisma uses for migrations. Do not commit credentials or add a `NEXT_PUBLIC_` prefix.

If Cloudinary is selected for media storage, also add `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET`. These are optional when another storage provider is selected.

Database commands:

```text
npm run db:generate
npm run db:validate
npm run db:migrate:status
npm run db:migrate:deploy
```

The migration command is explicit and is not run during app startup or build. Read [docs/deployment.md](./docs/deployment.md) for deployment blockers and readiness details. The Operator → Deployment screen performs read-only configuration, connectivity, and migration checks; it does not provision or publish.

## Cloudinary storage setup

Copy `.env.example` to `.env.local` and set these server-only variables:

```text
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
```

Never prefix these values with `NEXT_PUBLIC_`. Restart `npm run start:local` after changing `.env.local`. In **Operator → Storage**, select Cloudinary and use **Test connection**. The result validates the Cloudinary account; it does not publish a token or upload an image.
