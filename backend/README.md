# Qless API

Hono HTTP server plus pg-boss worker. Built with tsup into `dist/` (`index.js`, `worker.js`, `migrate.js`, `seed/index.js`). `@qless/shared` is bundled in.

## Prerequisites

- Node 22 (`engines.node >=22`)
- pnpm 10.23.0 via Corepack: `corepack enable` (the root `packageManager` field pins it)
- A Postgres database. The Supabase CLI is the easiest local option (`supabase start`, needs Docker).
- Optional: Docker, to build the production image; flyctl, to deploy.


> **Supabase connection strings (Windows / IPv4 networks):** the direct host `db.<ref>.supabase.co` is IPv6-only. Use the **Session pooler** string (`aws-0-<region>.pooler.supabase.com:5432`, user `postgres.<ref>`) for `DATABASE_DIRECT_URL` and the **Transaction pooler** (same host, port `6543`) for `DATABASE_URL`.
>
> **`.env` format:** keep it to `KEY=value` lines and `#` comments. A stray line without `=` (e.g. `---`) makes Node's env-file parser swallow the *next* variable.

## Environment variables

Full template: `backend/.env.example` (or the root `.env.example`). The API only reads the variables below.

| Variable | Status | Notes |
|---|---|---|
| `DATABASE_URL` | **Required to boot** | App queries (postgres.js, `prepare: false` on the transaction pooler). |
| `DATABASE_DIRECT_URL` | Required for migrations and the worker | Session pooler (IPv4) for pg-boss and `db:migrate`. |
| `PORT` | Default `8787` | |
| `SUPABASE_URL` | Needed for auth and realtime | Project URL. |
| `SUPABASE_JWKS_URL` | Needed to verify login tokens | `${SUPABASE_URL}/auth/v1/.well-known/jwks.json`. |
| `SUPABASE_JWT_SECRET` | Optional | Legacy HS256 fallback only. |
| `SUPABASE_SECRET_KEY` | Optional | Without it, realtime broadcast is a no-op. Server-only. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Optional | Without VAPID keys, web push is disabled. `VAPID_SUBJECT` is a `mailto:` address. |
| `WEB_ORIGIN` | Default `http://localhost:3000` in the template | Comma-separated CORS allowlist. |
| `WEB_ORIGIN_PATTERN` | Optional, cloud only | Regex for Cloudflare Pages preview URLs. |
| `APP_URL` | Default `http://localhost:3000` in the template | Used to build links in notifications. |
| `NOTIFY_SMS_PROVIDER`, `NOTIFY_VOICE_PROVIDER`, `NOTIFY_WHATSAPP_PROVIDER` | `mock` | SMS, voice and WhatsApp are always mock in Phase 1. |
| `RUN_WORKER` | `true` | Runs the worker in the HTTP process. |
| `DEV_ROUTES_ENABLED` | `true` locally and in demo, `false` in prod | |
| `LOG_LEVEL` | `info` | |
| `SEED_LAT`, `SEED_LNG` | Optional | Seed branch coordinates. |
| `RLS_SQL_PATH` | Optional | Path to `rls.sql` for `migrate`. Default `./supabase/sql/rls.sql` relative to cwd. |

## Local development

Run from the repo root unless noted.

```bash
pnpm i
cd backend && supabase start                   # run from backend/; prints API URL and keys; Studio on :54323
cd ..                                          # back to the repo root
cp backend/.env.example backend/.env           # fill the TODO(fill) values from `supabase status`
pnpm db:migrate                                # drizzle migrations, then backend/supabase/sql/rls.sql
pnpm seed                                      # demo branch, staff with test phones, 4 weeks of history
pnpm --filter backend dev                      # tsx watch on :8787 (HTTP + worker)
```

Without Supabase, any Postgres works. Point `DATABASE_URL` and `DATABASE_DIRECT_URL` at it. Realtime and auth need the Supabase keys.

Demo phones (local `backend/supabase/config.toml`, mirrored in the cloud dashboard), OTP `123456`:
`+919000000001` admin, `+919000000002` and `+919000000003` minions, `+919000000010` to `+919000000019` users.

Schema changes: edit `src/db/schema.ts`, then `pnpm db:generate`.

## Testing

```bash
pnpm --filter backend test
```

Vitest boots embedded Postgres itself (data in the gitignored `.pg-test/`; set `QLESS_TEST_PG_PORT` to pick the port). No Docker, Supabase or `.env` needed. Shared domain tests: `pnpm --filter @qless/shared test`.

## Build and run the production image

From the repo root (the build context must include `shared/` and `backend/`):

```bash
docker build -f backend/Dockerfile -t qless-api .
```

The Dockerfile runs `pnpm --filter backend build`, then `pnpm --filter backend deploy --prod --legacy /out` (pnpm 10 needs `--legacy` unless `inject-workspace-packages` is set). It copies `dist/` and `drizzle/` into `/out` and then into the runtime image at `/app`, and `backend/supabase/sql` to `/app/supabase/sql`. It runs as the `node` user with `CMD ["node", "dist/index.js"]`.

## Deploy to Fly.io

Backend: Fly app `qless-api`, region `bom`, one machine in Phase 1. Config: `backend/fly.toml`. The release command `node dist/migrate.js` runs migrations and RLS on each deploy.

```bash
fly apps create qless-api                      # once
fly secrets set -a qless-api \
  DATABASE_URL=… DATABASE_DIRECT_URL=… SUPABASE_URL=… SUPABASE_SECRET_KEY=… SUPABASE_JWKS_URL=… \
  VAPID_PUBLIC_KEY=… VAPID_PRIVATE_KEY=… VAPID_SUBJECT=mailto:… \
  WEB_ORIGIN=… WEB_ORIGIN_PATTERN=… APP_URL=… DEV_ROUTES_ENABLED=true
# from the repo root, so the Docker context includes shared
fly deploy . --config backend/fly.toml --dockerfile backend/Dockerfile --remote-only
fly scale count 1 -a qless-api                 # Phase 1: exactly one machine (in-memory rate limiter, one worker)
fly logs -a qless-api
```

CI deploys on push to `main` when `backend/**` or `shared/**` change (`.github/workflows/deploy-api.yml`). It needs the `FLY_API_TOKEN` repository secret.

## Keys to fill in later

- [ ] `DATABASE_URL`, `DATABASE_DIRECT_URL`: Supabase dashboard → Connect / Project Settings → Database → Connection pooling
- [ ] `SUPABASE_URL` (Project URL) and `SUPABASE_JWKS_URL`: Project Settings → API
- [ ] `SUPABASE_SECRET_KEY`: Project Settings → API Keys (secret key, server-only)
- [ ] `SUPABASE_JWT_SECRET`: only if the project still uses legacy HS256 JWTs
- [ ] `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (web): Project Settings → API Keys
- [x] `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`: set in the root `.env` for local dev (copied to `NEXT_PUBLIC_VAPID_PUBLIC_KEY` for web). Production must generate its own pair with `npx web-push generate-vapid-keys` and set the same public key on the web build.
- [ ] `VAPID_SUBJECT`: `mailto:` address of the team
- [ ] `FLY_API_TOKEN` (GitHub secret): `fly tokens create deploy -a qless-api`
- [ ] Phone auth enabled and test numbers configured in the cloud Supabase dashboard (SPEC §15.3.3)
