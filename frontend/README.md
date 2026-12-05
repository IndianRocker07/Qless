# Qless web

The citizen and staff front-ends for Qless. Next.js App Router, **static export**,
no server runtime: every page is a client component and all state comes from the
typed API client in `@qless/shared/client`.

## Run it

```bash
# from the repo root
pnpm install
pnpm --filter web dev        # http://localhost:3000
```

```bash
pnpm --filter web typecheck
pnpm --filter web build      # static output in frontend/out
pnpm --filter web start      # serve the exported build
```

## Demo mode

Demo mode turns on automatically when `NEXT_PUBLIC_SUPABASE_URL` /
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are empty, or when
`NEXT_PUBLIC_API_MOCKING=true`. It uses a stateful fixture-backed API
(`src/lib/mock.ts`) so the whole product is clickable without a backend:

- Login accepts **any 6-digit OTP**, or use **Continue as Ravi**.
- Staff console: **Enter demo console** signs in as Suresh, Counter 1.
- Geolocation prompts are skipped; the mock accepts the ticket.
- Realtime is replaced by polling.
- The dev inbox is enabled so simulated notifications are visible.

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
