# Qless — Frontend Handoff

You are building the **Qless web app** in `frontend/`. The backend is **done and tested**: every endpoint in the contract is implemented, and the full flow has been verified against a real database. Your job is the UI for four surfaces: **User**, **Minion**, **Admin** and **Display board**.

Read this file first. Use the other docs for detail:

| Need | Where |
|---|---|
| Product intent, journeys, UX copy, requirement IDs (U-xx, M-xx, A-xx) | `PRD.md` |
| **Frontend spec: routes, screens, components, guards, realtime, PWA** | `SPEC.md` §13 (lines ~1131–1316) |
| API conventions, error codes, DTO shapes | `SPEC.md` §8 |
| Realtime topics and events | `SPEC.md` §9 |
| Config options the admin forms edit | `SPEC.md` §6 + `shared/src/config/` |
| **The actual contract (source of truth over the docs)** | `shared/src/contract.ts`, `shared/src/schemas/*` |
| Example payloads for every endpoint | `shared/src/fixtures/` |
| Backend setup and env | `backend/README.md`, `.env.example` |

If the docs and `shared/` disagree, **`shared/` wins**, because the backend is validated against it. Don't change `shared/` or `backend/` without flagging it. Both sides depend on them.

---

## 1. Repo and tooling

```
qless/
├─ backend/     Hono API + worker (done). Package name: backend
├─ shared/      @qless/shared — contract, zod schemas, domain logic, typed client, fixtures
├─ frontend/    ← you build this. Package name: web
└─ package.json, pnpm-workspace.yaml (backend, shared, frontend), turbo.json, tsconfig.base.json
```

- **pnpm 10** workspaces, Node 22, Turborepo. `frontend` is already listed in `pnpm-workspace.yaml`.
- Name the package **`web`** (`frontend/package.json` → `"name": "web"`). Deploy docs use `pnpm --filter web build`.
- Add the dependency `"@qless/shared": "workspace:*"`.
- `@qless/shared` ships **TypeScript source**, with no build step. In `next.config.ts` set `transpilePackages: ['@qless/shared']`.
- **Use zod 3** (`zod@^3.25`), not zod 4. The shared schemas are zod 3, and `zodResolver` must see the same instance.
- Extend `../tsconfig.base.json` (strict, `noUncheckedIndexedAccess`, `moduleResolution: Bundler`). Override `lib` to include `DOM`, plus whatever Next needs (`jsx`, plugins).
- Stack (SPEC §3): Next.js App Router (latest stable), React 19, Tailwind 4, shadcn/ui, TanStack Query 5, react-hook-form, `qrcode`, Leaflet + react-leaflet, MSW 2, and Recharts for insights.

### Hard constraint: static export (Cloudflare Pages)
`next.config.ts`: `output: 'export'`, `trailingSlash: true`, `images: { unoptimized: true }`. Output goes to `frontend/out`.

- **Not allowed:** Server Actions, `app/api/*`, `middleware.ts`, `cookies()`/`headers()`, server-side data fetching, ISR, `next/image` optimisation, and `redirects`/`rewrites`/`headers` in next.config.
- **No dynamic route segments** (`[id]`, `[slug]`). IDs go in the query string (`/ticket/?id=…`). Read them with `useSearchParams()` inside `<Suspense>`.
- Pretty links (`/b/{slug}`, `/t/{id}`, `/d/{slug}`, `/m`, `/a`) are mapped by `public/_redirects`. Copy the redirects from SPEC §13.2.1 and the headers from §13.2.2.
- Every page is a client component. Guards run client-side. The API is the real security boundary.

### Env vars
Next.js only reads env files from its own folder, but the user keeps one `.env` at the **repo root** (it already holds the `NEXT_PUBLIC_*` values). Either load it in `next.config.ts` with `loadEnvConfig(path.resolve(__dirname, '..'))` from `@next/env`, or document copying it to `frontend/.env.local`. Prefer the first option.

| Var | Notes |
|---|---|
| `NEXT_PUBLIC_API_URL` | `http://localhost:8787` locally (paths already include `/v1`) |
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000` locally; used for share/QR links |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Auth + Realtime only. Already set in the root `.env` (Supabase project `qless`, ref `htaiqdidqauiwpakexdz`, region ap-south-1) |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Web push. Set in the root `.env` for local dev (same value as `VAPID_PUBLIC_KEY`); production must generate its own pair. Push opt-in still degrades gracefully when it is empty |
| `NEXT_PUBLIC_API_MOCKING` | `true` → MSW serves fixtures, no backend needed |
| `NEXT_PUBLIC_DEV_TOOLS` | `true` shows `/dev/inbox` and "simulate" buttons |

The dev server must run on **port 3000**, because backend CORS allows `http://localhost:3000` in dev.

---

## 2. Talking to the API: use the shared client

```ts
import { createApiClient, ApiError } from '@qless/shared/client';

export const api = createApiClient({
  baseUrl: process.env.NEXT_PUBLIC_API_URL!,
  getToken: async () => (await supabase.auth.getSession()).data.session?.access_token ?? null,
  branchId: () => localStorage.getItem('qless.branchId'),   // sent as X-Branch-Id (staff with several branches)
});

const view = await api.getTicket({ params: { id } });                       // typed TicketView
const r = await api.createTicket({ body: { type: 'walk_in', serviceId, location, docsAcknowledged } });
const next = await api.callNext({ params: { counterId }, body: { expectedCurrentTicketId: current?.id ?? null } });
```

- **Every endpoint key** is in `shared/src/contract.ts` (62 keys, e.g. `getPublicBranch`, `createTicket`, `callNext`, `getAdminLive`). Types come from the contract, so never hand-write fetch calls or DTO types.
- Errors throw `ApiError` with `{ status, code, message, details, requestId }`. Map `code` to friendly copy in `lib/errors.ts`.
- 204 endpoints resolve to `undefined`.
- For MSW, generate handlers by iterating `contract` and returning `fixtures[key]` from `@qless/shared/fixtures`. Every key has a fixture, and there are stable IDs in `ID`.

### Domain helpers you should reuse (from `@qless/shared`)
`evaluateGeofence`, `haversineMeters` (client-side geofence pre-check), `normalizeIndianPhone`, `formatDisplayName`, `etaMinutes`, `localDate`, `todayRanges`, `checkInBounds`, `tokenLabel`, plus config schemas `ServiceConfig`, `BranchSettings`, `MinionPermissions` and `presetFor(type)` (onboarding defaults). For admin forms, use `zodResolver(ServiceConfig)` / `zodResolver(BranchSettings)`.

---

## 3. Backend behaviour the UI must handle

These are things the backend does that the docs don't make obvious.

**Response shapes**
- All admin list endpoints return `{ items: [...] }`, including counters, minions and announcements.
- Action endpoints return the updated thing. Minion actions return `{ ticket, console }` or `{ console }`, so **replace the console query data directly** instead of refetching.
- `callNext` / `callSpecific` return `{ outcome: 'called' | 'empty' | 'stale', called?, completed?, console }`.
  - `stale` means another tap or device already moved the counter. Silently swap in the returned `console`. It is not an error.
  - Always send `expectedCurrentTicketId` = the current ticket id you are displaying, or `null`.

**Error codes with useful `details`**
| Code | `details` | UI |
|---|---|---|
| `ACTIVE_TICKET_EXISTS` | `ticketId` | "You're already in line" → button to that ticket |
| `GEOFENCE_OUTSIDE` | `distanceM`, `radiusM` | "You're 2.4 km away; must be within 500 m" |
| `LOCATION_REQUIRED` | — | How to enable location + retry |
| `OUTSIDE_HOURS` | `nextOpenAt` | "Opens at …" |
| `CHECKIN_TOO_EARLY` | `opensAt` | Countdown to check-in |
| `VERSION_CONFLICT` | `current` (fresh TicketView) | Replace cached ticket, toast |
| `RATE_LIMITED` | `retryAfterSec` | Disable button for N s |
| `VALIDATION_FAILED` | `issues` (zod issues) | Map to form fields |
| `NOT_STAFF` | — | Explainer screen on `/minion`, `/admin` |

**Auth and staff**
- Login is Supabase phone OTP: `signInWithOtp({ phone: '+91XXXXXXXXXX' })` → `verifyOtp({ phone, token, type: 'sms' })`. Use `normalizeIndianPhone()` on the 10-digit input.
- After login, `GET /v1/me`. If `name === null`, ask for a name and `PATCH /v1/me` before any join or book (otherwise `PROFILE_INCOMPLETE`).
- **Staff linking happens on `GET /v1/staff/me`.** An admin adds a minion by phone. The minion's first call to `/v1/staff/me` links the account. Always call it when entering `/minion` or `/admin`.
- `GET /v1/staff/me` returns `{ memberships: [{ staffId, branch, role, permissions, counters }] }`. With several memberships, show a branch switcher and store the choice as `X-Branch-Id`.
- Brand-new admin (logged in, `NOT_STAFF`) → `/admin/onboarding/` → `createBranch` (auth: any logged-in user) creates the branch, makes them admin and adds starter services. Refetch `staff/me` afterwards.
- Admins can use every minion endpoint and console for any counter.

**Queue semantics**
- `TicketView.allowedActions` (`cancel | defer | check_in | rejoin`) is computed by the server. **Drive buttons from it**; don't re-derive the rules.
- `position`, `peopleAhead` and `etaMinutes` are `null` unless the status is `waiting`. A `booked` ticket shows its `slotWindow` (`checkInOpensAt` / `checkInClosesAt`) instead.
- The docs checkbox appears only when `requirements.requireAcknowledgement` is true **and** `items` is non-empty. Send `docsAcknowledged: true` when ticked.
- Geofence: if `presence.onJoin` / `onBooking` / `onCheckIn` is set, get a location (`{lat, lng, accuracy}`, or `{unavailable: true, reason: 'denied'|'timeout'|'unsupported'}` on failure) and send it. Pre-check with `evaluateGeofence`, but the server decides. Location is never stored server-side, only the distance.
- `ServiceSummary.waitingCount` and `etaMinutes` can be `null` when the admin hides them.

**Insights and heatmap**
- `Heatmap.matrix` and `waitMatrix` are `[7][24]`, **row 0 = Monday**, hours in branch-local time (Asia/Kolkata), `null` = no data. `today` is `[24]`.
- Insights `noShowRate` and `cancelRate` are **fractions from 0 to 1**.
- The public heatmap endpoint returns 404 when the admin hid it (`showHeatmap: false`). Hide the grid in that case.

**Notifications**
- Web push payload: `{ title, body, url: '/ticket/?id=…', tag: 'ticket-{id}', renotify, requireInteraction }`. `sw.js` shows it and focuses or opens `url` on click.
- Subscribe → `api.createPushSubscription({ body: { endpoint, keys: { p256dh, auth } } })`.
- SMS, voice and WhatsApp are **simulated** in Phase 1. They appear in `GET /v1/dev/inbox`, which the `/dev/inbox` page polls and renders as phone-style cards.

**Dev endpoints** (`devInbox`, `devSimulate`, `devTimeTravel`) have no auth and exist only when the backend has `DEV_ROUTES_ENABLED=true`. Show them only when `NEXT_PUBLIC_DEV_TOOLS=true`.
- `devSimulate { serviceId, count, spreadSeconds? }` adds fake people to a queue. It is great for demos and console testing.

---

## 4. Realtime (Supabase Broadcast)

```ts
supabase.channel(`branch:${branchId}`).on('broadcast', { event: 'queue.updated' }, ({ payload }) => …).subscribe();
supabase.channel(`ticket:${ticketId}`).on('broadcast', { event: 'ticket.updated' }, …).subscribe();
```

- Topics and payload schemas: `branchTopic()`, `ticketTopic()`, `RT_EVENTS` and `QueueUpdatedEvent`, `CounterUpdatedEvent`, `AnnouncementEvent`, `ServiceStatusEvent`, `TicketUpdatedEvent` from `@qless/shared`.
- Payloads are **signals only**, with no personal data. On an event, invalidate TanStack Query keys and refetch (invalidation map in SPEC §13.3). Ignore events whose `version` ≤ the cached version.
- `counter.updated` carries `nowServing.displayName`, already formatted. The display board uses it for the chime and speech.
- **Fallback is mandatory:** poll every 20 s while the channel isn't `SUBSCRIBED`, and refetch on `visibilitychange` → visible and on `online`.
- Verified working against the live project: a join on the backend delivers `queue.updated` to a browser-style `supabase-js` subscriber on `branch:{id}` (public channels, publishable key).

---

## 5. What to build (order)

Build mock-first (`NEXT_PUBLIC_API_MOCKING=true`), then switch to the real API.

1. **Foundation:** Next app in `frontend/`, static export config, Tailwind + shadcn, Providers (QueryClient, Auth, Toaster), `lib/{api,supabase,auth,routes,useParam,realtime,geo,push,errors,format,queryKeys}.ts`, `messages/en.ts`, MSW wiring, `public/{_redirects,_headers,manifest.webmanifest,sw.js}`.
2. **User (FE-1):** `/login/`, `/branch/?s=`, `/service/?s=&id=` (join + slot booking + heatmap), **`/ticket/?id=`** (the most important screen: all statuses, called alert with sound and vibration, push prompt), `/me/`.
3. **Minion + Display (FE-2):** `/minion/` counter picker, `/minion/console/?counter=` (huge NEXT button, skip/recall/transfer, up next, check-in search, wake lock), `/display/?s=` (dark TV board, speech, "tap to enable sound").
4. **Admin (FE-3):** onboarding (type → map + `GeofenceRadiusField` → hours), live dashboard, services list/new/edit (config form with tabs; Presence tab with radius and "reset to branch default"), slot windows, counters, minions (invite text "Open {APP_URL}/m and log in with {phone}"), announcements, share/QR (printable poster), insights + suggestions, settings (default radius + "apply to all services").
5. `/dev/inbox/` (dev tools only).

Screen-by-screen detail: SPEC §13.4. Design system: §13.5. PWA: §13.6.

Definition of done (SPEC §17.4): contract types end to end with no `any` at the boundary; every error state handled with copy from `messages/en.ts`; realtime invalidation wired; works on a **360 px** wide screen; minion tap targets ≥ 64 px.

---

## 6. Running against the real backend

```bash
pnpm i                         # from repo root
# DB is already migrated + seeded on Supabase; re-seed from scratch with: pnpm --filter backend seed -- --reset
pnpm --filter backend dev      # API on :8787 (+ worker)
pnpm --filter web dev          # frontend on :3000
```
Health check: `GET http://localhost:8787/v1/health` → `{ ok: true, … }`.

**Seeded demo** (`pnpm seed`): branch slug **`csc-demo`** ("Citizen Service Centre — Demo", Bengaluru, Mon–Sat 09:30–17:30).
- Services: `A` Aadhaar New Enrolment (slots), `U` Aadhaar Update (hybrid 2:1; triggers a service-time suggestion), `G` General Enquiry (walk-in).
- Counters 1–4.
- Staff phones (link on first login): admin **+91 90000 00001** (Meena), minions **+91 90000 00002** (Suresh, counters 1–2) and **+91 90000 00003** (Kiran, counters 3–4).
- Test users: +91 90000 00010 … 00019.
- OTP `123456` only works once those numbers are added as **test phone numbers in the Supabase dashboard** (Auth → Providers → Phone). Ask the user to do that.
- The geofence is around the seed coordinates (`SEED_LAT`/`SEED_LNG`). For desktop testing, spoof the location in DevTools (Sensors) or use Playwright's geolocation.

---

## 7. Open items and things to ask the user

- VAPID keys are set in the root `.env` for local dev only (generated once; `NEXT_PUBLIC_VAPID_PUBLIC_KEY` = `VAPID_PUBLIC_KEY`). Production must generate its own pair with `npx web-push generate-vapid-keys`. Push opt-in must still degrade gracefully when the keys are missing.
- **Phone OTP login is not enabled yet** in the Supabase project (the user will add the phone provider and test numbers later). Until then `signInWithOtp` returns `phone_provider_disabled`: build the login screen anyway, and show that error clearly. The cloud database is already migrated and seeded (`csc-demo`).
- The `_headers` CSP `connect-src` needs the real Fly API host once it is deployed (default `https://qless-api.fly.dev`).
- Phase 2 (don't build): priority lanes, kiosk or staff-created tickets for people without smartphones, real SMS/voice/IVR, restaurant party size, Hindi. Keep strings in `messages/en.ts` so i18n is easy later.
