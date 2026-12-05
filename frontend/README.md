# Qless web

The citizen and staff front-ends for Qless. Next.js App Router, **static export**,
no server runtime: every page is a client component and all state comes from the
typed API client in `@qless/shared/client`.

## Run it (real mode, the default)

Real mode is on whenever the root `.env` has `NEXT_PUBLIC_SUPABASE_URL` and
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Sign-in is Supabase phone OTP and data
comes from the backend on `http://localhost:8787`.

```bash
# from the repo root
pnpm install

# terminal 1: API on http://localhost:8787 (tsx watch)
pnpm --filter backend dev

# terminal 2: web on http://localhost:3000
pnpm --filter web dev
```

Both apps read the single root `.env`. `frontend/next.config.ts` reads it and
inlines every `NEXT_PUBLIC_*` value into the build; the backend loads it with
`--env-file-if-exists`. Restart the dev servers after editing `.env`.

```bash
pnpm --filter web typecheck
pnpm --filter web build      # static output in frontend/out
pnpm --filter web start      # serve the exported build
```

### Test accounts

Test phone numbers accept OTP **`123456`**.

| Phone | Who | Notes |
| --- | --- | --- |
| `+919000000001` | Admin | Meena |
| `+919000000002` | Minion | Suresh, counters 1–2 |
| `+919000000003` | Minion | Kiran, counters 3–4 |
| `+919000000010` | Citizen | |
| `+919000000011` | Citizen | |

### Web push

`NEXT_PUBLIC_VAPID_PUBLIC_KEY` (web) and `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` /
`VAPID_SUBJECT` (backend) are set in the root `.env` for local development. Production
must generate its own pair (`npx web-push generate-vapid-keys`). The service worker
is `public/sw.js`; it shows the backend's push payload and opens `/ticket/?id=…`
on click. Without VAPID keys the alerts card explains that push is unavailable and
the in-app chime still works.

## Demo mode (opt-in)

Set `NEXT_PUBLIC_API_MOCKING=true` in the root `.env` to force demo mode. It uses a
stateful fixture-backed API (`src/lib/mock.ts`) and needs no backend or Supabase.
Demo mode also turns on if the Supabase keys are missing.

- Login accepts **any 6-digit OTP**, or use **Continue as Ravi**.
- Staff console: **Enter demo console** signs in as Suresh, Counter 1.
- Geolocation prompts are skipped; the mock accepts the ticket.
- Realtime is replaced by polling.
- The dev inbox is enabled so simulated notifications are visible.

## Running a second dev server

Next locks its build directory, so a second `next dev` in the same checkout needs
its own one. `next.config.ts` reads `NEXT_DIST_DIR` (default `.next`):

```bash
NEXT_DIST_DIR=.next-alt pnpm --filter web exec next dev -p 3001
```

The backend only answers origins listed in `WEB_ORIGIN` (comma-separated, root
`.env`), so add `http://localhost:3001` there and restart the backend.

### Demo routes

| Surface | URL |
| --- | --- |
| Landing | `/` |
| Branch (citizen) | `/branch/?s=csc-demo` |
| Service | `/service/?s=csc-demo&id=7d2a9f10-5b6c-4e7d-8a91-0c1d2e3f4b01` |
| Login | `/login/` |
| My ticket | `/ticket/?id=7d2a9f10-5b6c-4e7d-8a91-0c1d2e3f4e01` |
| My tickets | `/me/` |
| Minion picker | `/minion/` |
| Minion console | `/minion/console/?counter=7d2a9f10-5b6c-4e7d-8a91-0c1d2e3f4c01` |
| Display board | `/display/?s=csc-demo` |
| Dev inbox | `/dev/inbox/` |

Short links (`/b/:slug`, `/b/:slug/:serviceId`, `/t/:ticketId`, `/d/:slug`,
`/m`) are handled by `public/_redirects` on Cloudflare Pages.

## Screens in this build

- **FE-1 — Citizen:** landing, branch list, service detail (join queue, book a
  slot, heatmap), live ticket (waiting / called / skipped / terminal states,
  check-in, push-to-back, leave, rejoin, alerts), my tickets + profile.
- **FE-2 — Staff & hall:** minion counter picker, one-tap console (call next,
  complete, skip, recall, transfer, call specific, check-in search, pause/close),
  full-screen TV display board with voice announcements, dev notification inbox.

The admin dashboard is intentionally not part of this build; `/a` redirects to a
future `/admin/`.

## Structure

```
src/
  app/            routes (client components, static)
  components/
    ui/           primitives: button, card, input, badge, dialog, toast, skeleton
    common/       shell, logo, status pills, states, countdown, OTP/phone, QR
    user/         FE-1 feature components
    minion/       FE-2 console components + dev inbox
    display/      FE-2 TV board components
  lib/            typed API client, auth, mock API, realtime, geo, push, speech
  messages/en.ts  shared copy
public/           PWA manifest, service worker, icons, redirects, headers
```

## Design system

Neo-brutalist: 0 px radius, 3 px black borders, hard offset shadows, uppercase
Arial-Black display type, mono tabular tokens, paper background with yellow /
cyan / lime / orange accent blocks. Tokens and component classes live in
`src/app/globals.css`. The display board is the deliberate exception — a dark,
high-contrast TV board built to read from three metres.
