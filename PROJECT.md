# Qless — Queue & Appointment Intelligence for Public Services

> Scan a QR code or open a link, get in line from wherever you are, and get called when it's your turn.
> Built first for Indian public service centres and designed to also work for restaurants and any other walk-in business.

| Doc | What's in it |
|---|---|
| **PROJECT.md** (this file) | Vision, interfaces, glossary, architecture at a glance, roadmap, open decisions |
| [PRD.md](./PRD.md) | Problem, goals, personas, user journeys, feature requirements and priorities, admin config matrix, phase-2 backlog |
| [SPEC.md](./SPEC.md) | Engineering spec: data model, state machine, algorithms, API and realtime contracts, jobs, frontend and backend structure, environments, workstreams |

**Status:** Hackathon build (Phase 1) with production-minded architecture.
**Language:** English only for Phase 1. Hindi is planned, so the UI is built i18n-ready.
**Region:** India (`Asia/Kolkata`, `+91` phone numbers).

---

## 1. The problem

At an Aadhaar centre, RTO, passport seva kendra, municipal office or bank branch, people lose half a day standing in a physical line with no idea how long it will take. Staff spend that time managing the crowd instead of serving people. Restaurants have the same problem at the door every weekend.

## 2. What Qless does

1. **Join or book remotely.** A user scans the branch QR code or opens a link and either:
   - **joins the live queue** for a service (a walk-in ticket), or
   - **books a slot window**, e.g. "Tue 10:00–11:00", from home, then checks in on arrival and joins that window's queue.
2. **Anti-spam by presence.** The branch admin **sets the geofence radius themselves**: a branch default on a map with a live circle preview, overridable per service (50 m – 50 km; preset 500 m). They choose whether joining, booking or checking in requires the user's location to be inside that radius, and what happens if location access is denied.
3. **Live position and ETA.** The user sees their token, position, estimated wait, and which counter to go to when called.
4. **Get called when near.** When only N people (or N minutes) are ahead, the user is notified: in-app and web push in Phase 1, with SMS, voice call and IVR "press 1 if you're here" in Phase 2.
5. **One-button operations.** Staff at the counter (the **Minion**) press **Next**. That marks the current person served and calls the next one. Skip, recall and transfer are one tap each.
6. **Admin control over everything.** The branch head (the **Admin**) defines services, counters, minions, slot windows, the booked-to-walk-in ratio, geofence rules, no-show policy, notifications and more. Presets for "Public service" and "Restaurant" make the defaults sensible.
7. **Insight.** Demand heatmaps for users choosing a slot, and service-time insights for admins (for example, "your real average is 6.2 min, you've set 4").

## 3. Interfaces

| Interface | Who | Device | Core job |
|---|---|---|---|
| **User** | Citizens or customers | Their own phone (PWA, no install) | Join or book, track, get notified, defer or cancel |
| **Minion** | Guard, peon, counter clerk, host | Any phone, tablet or cheap Android | Press Next, skip, recall, transfer, check in |
| **Admin** | Branch head (one branch = one location) | Laptop or tablet | Configure everything, monitor live, read insights |
| **Display board** | Read-only screen in the waiting hall | TV or any browser | "Now serving A-042 → Counter 3", next up, join QR, voice announcement |

The names **Admin**, **Minion** and **User** are official and appear in the UI.

## 4. Glossary

| Term | Meaning |
|---|---|
| **Branch** | One physical location (a service centre or a restaurant). It has one Admin. It is the tenant boundary. |
| **Branch type** | `public_service`, `restaurant` or `other`. It selects a preset of defaults; every setting can still be changed. |
| **Service** | Something a branch offers that has its own queue, e.g. "Aadhaar – New Enrolment" or "Aadhaar – Update". Each service has its own token prefix and its own config. |
| **Service mode** | `walk_in` (live queue only), `slots` (booked windows only) or `hybrid` (both, mixed by a ratio). |
| **Counter** | A physical desk or window that serves one or more services. A Minion "opens" a counter to operate it. |
| **Ticket** | One user's place in one service's queue. |
| **Token** | The human-readable ticket label, e.g. `A-042`. The sequence restarts per service per day. |
| **Lane** | Within a service, tickets are in the `booked` lane (checked-in bookings) or the `walk_in` lane. |
| **Slot window** | A time window with a capacity, e.g. 10:00–11:00 with 20 places. Bookers check in during the window and join the booked lane. |
| **Ratio** | In hybrid mode, how many booked tickets are called per walk-in ticket, e.g. 2:1. |
| **Check-in** | A booked user confirming they have arrived. This moves the ticket from `booked` to `waiting`. |
| **Geofence** | A radius around the branch. Location is checked only at the moment of join, book or check-in, depending on admin settings. |
| **Approaching alert** | The "you're almost up" notification, triggered at N people ahead or N minutes ahead. |
| **Skip / no-show** | The Minion marks a called user as not present. What happens next depends on the admin's no-show policy: grace period, push back, or remove. |
| **Defer** | A user voluntarily moving themselves back N places. |
| **Transfer** | Moving a ticket to another service without losing its place. |

## 5. Architecture at a glance

```
                ┌─────────────────────────────────────────────┐
                │  frontend/ (Next.js static export,          │
                │            Cloudflare Pages)                │
                │  User · Minion · Admin · Display routes     │
                └──────┬───────────────┬──────────────┬───────┘
                       │ REST (JWT)    │ Auth (OTP)   │ Realtime (subscribe)
                       ▼               ▼              ▼
┌──────────────────────────────┐   ┌───────────────────────────────┐
│ backend  (Node+Hono, Fly.io) │   │ Supabase                      │
│  • HTTP API (all writes)     │──▶│  • Postgres (single DB)       │
│  • Worker (pg-boss jobs):    │   │  • Auth (phone OTP)           │
│    notifications, timers,    │──▶│  • Realtime (broadcast)       │
│    slots, stats              │   └───────────────────────────────┘
└──────────────┬───────────────┘
               │ Web Push now · SMS / Voice / IVR provider in Phase 2
               ▼
           User devices

shared — zod schemas, enums, API contract, pure domain logic, mock fixtures
                  (imported by BOTH web and api; this is what lets FE and BE be built in parallel)
```

**Ground rules**
- The **frontend is a static site** (`next build` with `output: 'export'`) on Cloudflare Pages. It has no server, so **all server work lives in the backend on Fly.io**.
- The **frontend never touches database tables directly.** It uses Supabase only for **Auth** and **Realtime subscriptions**. Every read and write of business data goes through the API.
- The **API owns every state change.** Queue operations are Postgres transactions with row locks.
- Realtime messages are **signals with no personal data** ("queue changed, version 812"). Clients then refetch through the API.
- **Everything configurable is data**, validated by one shared zod schema, with per-branch-type presets.

## 6. Tech stack

| Layer | Choice |
|---|---|
| Monorepo | pnpm workspaces + Turborepo, TypeScript strict |
| Frontend | Next.js (App Router) + React + Tailwind + shadcn/ui + TanStack Query + react-hook-form, PWA (manifest + service worker) |
| Frontend hosting | **Cloudflare Pages**, as a static export (`output: 'export'` → `frontend/out`). Dynamic IDs travel in query strings; short shareable links (`/b/{slug}`, `/t/{id}`) are mapped by Pages `_redirects`. See SPEC §13.2 and §15.3. |
| Backend | Node 22 + Hono, zod validation, Drizzle ORM + postgres.js |
| Jobs | pg-boss, a Postgres-backed queue in the same database |
| Database / Auth / Realtime | Supabase (Postgres, phone OTP auth, Realtime broadcast) in the Mumbai region |
| Notifications | Web Push (VAPID) in Phase 1. SMS, voice and IVR through a provider adapter in Phase 2 (provider TBD). |
| Backend hosting | **Fly.io**: Docker container in region `bom` (Mumbai), always-on machine running HTTP API + worker |
| Maps | Leaflet + OpenStreetMap for the admin location picker (no API key) |
| Testing | Vitest (domain + API), Playwright (end-to-end happy paths) |

## 7. Repository layout

```
qless/
├─ backend/        Hono API + worker (package `backend`): Dockerfile, fly.toml, drizzle.config.ts,
│                  drizzle/ (SQL migrations), src/, test/, supabase/ (config.toml + sql/rls.sql, seed)
├─ frontend/       Next.js web app, all four interfaces (package `web`; to be built)
├─ shared/         @qless/shared: zod schemas, enums, API contract, domain logic, fixtures
│                  (imported by both backend and frontend)
├─ PROJECT.md  PRD.md  SPEC.md
└─ package.json  pnpm-workspace.yaml (backend, shared, frontend)  turbo.json  tsconfig.base.json
```

## 8. Roadmap

### Phase 1: Hackathon MVP
- User: QR or link → branch → service → OTP login → join walk-in queue or book a slot window → live ticket (token, position, ETA, counter) → defer, cancel, check in, rejoin after skip. Web push and in-app alerts.
- Minion: OTP login → open counter → Next, Skip, Recall, Transfer, choose service, check in bookings.
- Admin: self-serve branch onboarding, services (walk-in, slots, hybrid), counters, minions, the full config surface, live dashboard, announcements, QR codes and display links, insights with service-time suggestions.
- Display board with voice announcements.
- Mock SMS and voice channels with a dev inbox, so the notification flow can be demoed without a provider.

### Phase 2: Noted, not now
- **Walk-in tickets for people without smartphones**, created by a Minion or kiosk with a printed or spoken token. Default off.
- **Priority lanes**: seniors, disabled people, pregnant women and so on.
- **Real notification provider** (SMS, voice call, WhatsApp). Provider to be decided.
- **IVR confirmation**: "Press 1 if you're here, 2 if you need more time, 3 to cancel". Details to be decided.
- **Restaurant tables and party-size matching.** Model to be decided; data fields are reserved.
- Hindi (and later regional languages).
- Proof of presence through a rotating QR code on the display board (anti-GPS-spoofing).
- Full offline action outbox for Minions.
- Feedback and ratings after service.
- Multi-branch organisations.

### Later / to discuss
- Pricing and billing (deliberately out of scope for now).

## 9. Open decisions

| # | Decision | Owner | Status |
|---|---|---|---|
| D1 | Notification provider (SMS, voice, WhatsApp) | Team | Later. Interface is ready, mock in Phase 1. |
| D2 | IVR keypress flow and semantics | Team | Draft in SPEC §11.5, Phase 2 |
| D3 | Restaurant table and party-size model | Team | Later. `party_size` field reserved. |
| D4 | Billing model | Team | Parked |
| D5 | Backend host | Team | **Decided: Fly.io** (`bom` region) |
| D6 | Frontend host | Team | **Decided: Cloudflare Pages**, Next.js static export |

## 10. Getting started (once scaffolded)

```bash
pnpm i
supabase start                 # local Postgres/Auth/Realtime (Docker)
pnpm db:migrate && pnpm seed   # schema + demo branch with history
pnpm dev                       # web on :3000, api on :8787
# Frontend-only work against mocks:
NEXT_PUBLIC_API_MOCKING=true pnpm --filter web dev
```
