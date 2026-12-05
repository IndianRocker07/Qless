# Qless — Technical Specification

**Version:** 1.0 (Phase 1)  ·  **Date:** 2026-12-05  ·  **Related:** [PROJECT.md](./PROJECT.md), [PRD.md](./PRD.md)

This spec is written so that **frontend and backend can be built in parallel by different people** once Milestone 0 (contract freeze, §17) is done. The contract between them is the `shared` package: enums, zod schemas, the API contract, realtime event types and mock fixtures. If a change affects both sides, it goes into `shared` first, in its own PR.

---

## 0. Table of contents

1. System architecture and boundaries
2. Repository layout
3. Tech stack and versions
4. Domain model and ticket state machine
5. Database schema
6. Configuration schemas, defaults and presets
7. Core algorithms
8. HTTP API contract
9. Realtime contract
10. Background jobs
11. Notification system (including the IVR draft)
12. Auth, roles and security
13. Frontend specification
14. Backend specification
15. Environments, configuration and deployment
16. Testing strategy
17. Parallel workstreams, milestones and definition of done
18. Seed and demo data

---

## 1. System architecture and boundaries

```
 Browser (User / Minion / Admin / Display)
   │  ① Supabase Auth: phone OTP → session JWT
   │  ② REST  https://api.qless…/v1/*   Authorization: Bearer <JWT>
   │  ③ Supabase Realtime: subscribe to broadcast topics (read-only signals)
   ▼
 frontend (Next.js static export on Cloudflare Pages) ── static HTML/JS only; no server, no DB access
 backend (Node 22, Hono) on Fly.io, region bom (Mumbai)
   ├─ HTTP layer: validate (zod) → authenticate (JWKS) → authorise (role/branch) → use-case
   ├─ Use-cases: Postgres transactions with row locks → return { result, effects }
   ├─ Effects (after commit): publish realtime signals, enqueue jobs
   └─ Worker (pg-boss, same process in Phase 1, can be split): notifications, timers, crons
 Supabase: Postgres 15+ · Auth (phone) · Realtime (Broadcast)
```

**Hard rules**
1. **Only `backend` reads or writes business tables.** RLS is enabled on every table with no policies for the `anon` and `authenticated` roles, so direct client access is denied by default.
2. **The frontend uses Supabase only for Auth and Realtime subscriptions.**
3. **Realtime payloads contain no personal data**: IDs, counts, token labels and versions only. Clients refetch details through the API.
4. **Every state change on a ticket writes a `ticket_events` row** in the same transaction.
5. **Pure domain logic** (ordering, lanes, ETA, geofence, slot math, state transitions) lives in `shared/src/domain`. It has no I/O and is unit-tested. The API uses it as the source of truth; the web app uses it for previews such as the client-side geofence check and countdowns.
6. **All times are stored as `timestamptz` (UTC).** Day boundaries, token resets and schedules are computed in the branch timezone (`Asia/Kolkata`).

---

## 2. Repository layout

```
qless/
├─ backend/                     # Hono API + worker, package `backend` (§14)
│  ├─ Dockerfile                # built from repo root (§15.3.2)
│  ├─ fly.toml                  # Fly.io app config (§15.3.2)
│  ├─ drizzle.config.ts
│  ├─ drizzle/                  # SQL migrations (drizzle-kit output)
│  ├─ src/                      # HTTP app, worker, db, routes, usecases
│  ├─ test/
│  └─ supabase/
│     ├─ config.toml            # local stack; [auth.sms.test_otp] demo numbers
│     └─ sql/rls.sql            # enable RLS deny-all on all public tables (run after migrations)
├─ frontend/                    # Next.js web app, package `web` (§13)
├─ shared/                      # @qless/shared: zod schemas, enums, API contract, domain logic, fixtures
│  ├─ src/
│  │  ├─ enums.ts               # TicketStatus, Lane, ServiceMode, BranchType, ... (as const + zod)
│  │  ├─ config/                # BranchSettings, ServiceConfig, MinionPermissions schemas + presets + merge
│  │  ├─ schemas/               # request/response DTO schemas (one file per resource)
│  │  ├─ contract.ts            # the API contract: every endpoint's method, path, auth, schemas
│  │  ├─ client.ts              # typed fetch client generated from contract (used by web)
│  │  ├─ errors.ts              # ErrorCode enum + default messages
│  │  ├─ realtime.ts            # topic builders + event payload schemas
│  │  ├─ domain/                # pure functions: ordering, lanes, eta, geofence, slots, stateMachine, tokens, time
│  │  └─ fixtures/              # realistic sample DTOs for mocks/tests/storybook
│  └─ test/
├─ docs/                        # (optional) ADRs, diagrams
├─ package.json                 # root scripts: dev, build, test, lint, db:*, seed
├─ pnpm-workspace.yaml          # backend, shared, frontend
├─ turbo.json
├─ tsconfig.base.json
└─ .env.example
```

---

## 3. Tech stack and versions

| Concern | Choice | Notes |
|---|---|---|
| Runtime | Node.js 22 LTS | API and worker |
| Package manager | pnpm 9+ with workspaces, Turborepo | |
| Language | TypeScript 5.x, `strict: true` | |
| Validation | zod 3.x | Shared by both sides |
| HTTP framework | Hono 4.x (`@hono/node-server`) | Lightweight, portable |
| DB access | Drizzle ORM + `postgres` (postgres.js) | Drizzle schema is the source of truth; `drizzle-kit` produces migrations |
| Jobs | pg-boss 10.x | Needs a **direct or session-mode** Postgres connection (not the transaction pooler) |
| JWT | `jose` with a remote JWKS | Supabase asymmetric signing keys; fallback to the legacy HS256 secret |
| Realtime publish | `@supabase/supabase-js` server client, Broadcast over HTTP | |
| Web push | `web-push` | VAPID |
| Frontend | Next.js (App Router, latest stable), React 19, Tailwind CSS 4, shadcn/ui, TanStack Query 5, react-hook-form, `qrcode`, Leaflet + react-leaflet, MSW 2 | |
| Hosting (web) | **Cloudflare Pages**, static export (`output: 'export'`) | §13.2, §15.3 |
| Hosting (api) | **Fly.io**, Docker, region `bom`, 1 always-on machine | §15.3. Always-on because the worker must keep running. |
| DB/Auth/Realtime | Supabase, region `ap-south-1` (Mumbai) | |
| Tests | Vitest, Playwright | |
| Lint/format | ESLint (typescript-eslint), Prettier | |

---

## 4. Domain model and ticket state machine

### 4.1 Entities (overview)

```
Branch 1─* Service 1─* SlotWindow
   │          │
   │          *─* Counter   (via counter_services)
   │
   1─* Staff (role: admin | minion) ─* StaffCounter (allowed counters)
   │
   1─* Ticket *─1 User
          1─* TicketEvent
          1─* Notification
Counter 1─* CounterSession (minion opened/closed)
User 1─* PushSubscription
Service 1─1 ServiceRuntime (lane ratio cursor, per day)
Service 1─* TokenSequence (per day)
Branch 1─* Announcement
Service 1─* ServiceStatsHourly
```

### 4.2 Enums (`shared/src/enums.ts`)

```ts
BranchType      = 'public_service' | 'restaurant' | 'other'
ServiceMode     = 'walk_in' | 'slots' | 'hybrid'
ServiceStatus   = 'open' | 'paused' | 'closed'        // paused: no new joins, calls continue; closed: neither
CounterStatus   = 'closed' | 'open' | 'paused'
StaffRole       = 'admin' | 'minion'
StaffStatus     = 'invited' | 'active' | 'disabled'   // invited = phone added, not logged in yet
TicketStatus    = 'booked' | 'waiting' | 'called' | 'served' | 'skipped' | 'no_show' | 'cancelled' | 'expired'
TicketSource    = 'walk_in' | 'booking'               // how it was created (P2 adds 'staff_created')
Lane            = 'booked' | 'walk_in'
ActorType       = 'user' | 'minion' | 'admin' | 'system'
NotifChannel    = 'in_app' | 'web_push' | 'sms' | 'voice' | 'whatsapp'
NotifTrigger    = 'booking_confirmed' | 'slot_reminder' | 'approaching' | 'called' | 'recalled'
                | 'skipped' | 'transferred' | 'ended'
NotifStatus     = 'pending' | 'sent' | 'failed' | 'simulated' | 'skipped'
SlotWindowStatus= 'open' | 'blocked'
TicketEventType = 'created' | 'booked' | 'checked_in' | 'called' | 'recalled' | 'served' | 'skipped'
                | 'pushed_back' | 'rejoined' | 'deferred' | 'transferred' | 'cancelled' | 'removed'
                | 'no_show' | 'expired' | 'converted_to_walk_in'
```

**Active statuses** (count towards limits): `booked`, `waiting`, `called`, `skipped`.
**Terminal statuses**: `served`, `no_show`, `cancelled`, `expired`.

### 4.3 Ticket state machine

```mermaid
stateDiagram-v2
    [*] --> waiting: join (walk-in)
    [*] --> booked: book slot
    booked --> waiting: check_in (in window) → lane=booked
    booked --> waiting: check_in (late, policy=convert) → lane=walk_in
    booked --> cancelled: cancel (user)
    booked --> expired: missed window (policy=expire) / day close
    waiting --> called: call_next / call_specific (minion)
    waiting --> waiting: defer (user) / transfer (minion) / admin reorder
    waiting --> cancelled: cancel (user) / remove (admin)
    waiting --> expired: day close
    called --> served: complete / next (minion)
    called --> called: recall (minion)
    called --> skipped: skip, policy=grace
    called --> waiting: skip, policy=push_back & skips < max
    called --> no_show: skip, policy=remove | skips ≥ max
    called --> waiting: transfer (minion)
    skipped --> waiting: rejoin (user) / restore (minion) within grace
    skipped --> no_show: grace expired (system)
    skipped --> expired: day close
```

**Transition table** (enforced by `domain/stateMachine.ts → assertTransition(from, action)`):

| Action | From | To | Actor | Preconditions |
|---|---|---|---|---|
| `join` | — | waiting | user | service open, within hours, limits, geofence, queue cap, docs ack |
| `book` | — | booked | user | window open and not full, within horizon/cutoff, limits, (geofence if on) |
| `check_in` | booked | waiting | user, minion(`canCheckIn`), admin | now ∈ [start − early, end + lateGrace] → lane booked; after that only if `onMissedWindow=convert_to_walk_in` → lane walk_in |
| `cancel` | booked, waiting, skipped | cancelled | user | own ticket |
| `remove` | booked, waiting, skipped, called | cancelled | admin | — (event type `removed`) |
| `defer` | waiting | waiting | user | `userDefer.enabled`, `deferCount < maxDefers` |
| `call_next` | waiting | called | minion, admin | counter open by this staff; selection per §7.5 |
| `call_specific` | waiting | called | minion(`canCallOutOfOrder`), admin | ticket's service served by this counter |
| `complete` | called | served | minion, admin | ticket called at this counter (admin: any) |
| `recall` | called | called | minion, admin | — |
| `skip` | called | skipped / waiting / no_show | minion, admin | per no-show policy (§7.7) |
| `rejoin` | skipped | waiting | user | now < `skip_grace_ends_at` |
| `restore` | skipped | waiting | minion, admin | now < `skip_grace_ends_at` |
| `transfer` | waiting, called | waiting | minion(`canTransfer`), admin | target service in same branch, `transfer.allowed`, target open |
| `expire_grace` | skipped | no_show | system | grace passed |
| `expire_missed` | booked | expired | system | policy `expire` and now > end + lateGrace |
| `day_close` | booked, waiting, skipped | expired | system | branch day end |

Any other combination → `409 INVALID_STATE_TRANSITION`.

---

## 5. Database schema

The Drizzle schema in `backend/src/db/schema.ts` is the source of truth. The DDL below shows intent. Every table has `created_at timestamptz default now()`; mutable tables also have `updated_at`.

```sql
-- Users (mirror of auth.users; created lazily on first API call)
create table users (
  id          uuid primary key,              -- = auth.users.id
  phone       text not null unique,          -- E.164, e.g. +919876543210
  name        text,                          -- required before first join/book
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table branches (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,          -- url-safe, e.g. 'csc-jayanagar'
  name        text not null,
  type        text not null,                 -- BranchType
  address     text,
  lat         double precision not null,
  lng         double precision not null,
  timezone    text not null default 'Asia/Kolkata',
  settings    jsonb not null,                -- BranchSettings (§6.1), fully materialised (defaults applied)
  is_active   boolean not null default true,
  created_by  uuid not null references users(id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table staff (
  id          uuid primary key default gen_random_uuid(),
  branch_id   uuid not null references branches(id) on delete cascade,
  user_id     uuid references users(id),     -- null until first login with this phone
  phone       text not null,                 -- E.164
  name        text not null,
  role        text not null,                 -- 'admin' | 'minion'
  status      text not null default 'invited',
  permissions jsonb not null,                -- MinionPermissions (§6.3); ignored for admin (all true)
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (branch_id, phone)
);
create index on staff (phone);
create index on staff (user_id);

create table services (
  id          uuid primary key default gen_random_uuid(),
  branch_id   uuid not null references branches(id) on delete cascade,
  name        text not null,
  description text,
  token_prefix text not null,                -- ^[A-Z]{1,3}$ ; unique per branch
  status      text not null default 'open',  -- ServiceStatus
  sort_order  int not null default 0,
  config      jsonb not null,                -- ServiceConfig (§6.2), fully materialised
  is_deleted  boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (branch_id, token_prefix)
);

create table counters (
  id          uuid primary key default gen_random_uuid(),
  branch_id   uuid not null references branches(id) on delete cascade,
  name        text not null,                 -- 'Counter 1'
  status      text not null default 'closed',-- CounterStatus
  current_staff_id uuid references staff(id),
  current_ticket_id uuid,                    -- FK added after tickets
  sort_order  int not null default 0,
  is_deleted  boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table counter_services (
  counter_id  uuid references counters(id) on delete cascade,
  service_id  uuid references services(id) on delete cascade,
  primary key (counter_id, service_id)
);

create table staff_counters (                -- counters a minion may open
  staff_id    uuid references staff(id) on delete cascade,
  counter_id  uuid references counters(id) on delete cascade,
  primary key (staff_id, counter_id)
);

create table counter_sessions (
  id          uuid primary key default gen_random_uuid(),
  counter_id  uuid not null references counters(id),
  staff_id    uuid not null references staff(id),
  opened_at   timestamptz not null default now(),
  closed_at   timestamptz
);

create table slot_windows (
  id          uuid primary key default gen_random_uuid(),
  service_id  uuid not null references services(id) on delete cascade,
  starts_at   timestamptz not null,
  ends_at     timestamptz not null,
  capacity    int not null check (capacity >= 0),
  booked_count int not null default 0 check (booked_count >= 0),
  status      text not null default 'open', -- SlotWindowStatus
  is_override boolean not null default false,-- admin-edited; regeneration won't touch it
  unique (service_id, starts_at)
);
create index on slot_windows (service_id, starts_at);

create table token_sequences (
  service_id  uuid references services(id) on delete cascade,
  local_date  date not null,                 -- branch-local date
  last_number int not null default 0,
  primary key (service_id, local_date)
);

create table service_runtime (                 -- lane-ratio cursor, reset daily
  service_id  uuid primary key references services(id) on delete cascade,
  local_date  date not null,
  booked_in_cycle  int not null default 0,
  walk_in_in_cycle int not null default 0,
  version     bigint not null default 0      -- bumped on every queue change → realtime version
);

create table tickets (
  id            uuid primary key default gen_random_uuid(),
  branch_id     uuid not null references branches(id),
  service_id    uuid not null references services(id),
  original_service_id uuid not null references services(id),
  user_id       uuid references users(id),   -- nullable for P2 staff-created tickets
  name          text not null,               -- snapshot at creation
  phone         text,                        -- snapshot (E.164)
  token_number  int not null,
  token_label   text not null,               -- 'A-042'
  local_date    date not null,               -- branch-local service date (token sequence date)
  source        text not null,               -- TicketSource
  lane          text,                        -- Lane; null while booked
  status        text not null,               -- TicketStatus
  position_key  numeric(20,6),               -- ordering key within (service, lane); null unless waiting
  slot_window_id uuid references slot_windows(id),
  counter_id    uuid references counters(id),-- set when called
  served_by     uuid references staff(id),
  skip_count    int not null default 0,
  defer_count   int not null default 0,
  skip_grace_ends_at timestamptz,
  approaching_notified_at timestamptz,
  geo_verified  boolean,                     -- null = not checked; false = allowed-flagged
  geo_distance_m int,
  docs_acknowledged boolean not null default false,
  party_size    int,                         -- RESERVED (restaurant, P2)
  priority_class text,                       -- RESERVED (priority lanes, P2)
  joined_at     timestamptz not null default now(),  -- creation time (join or book)
  checked_in_at timestamptz,
  called_at     timestamptz,
  completed_at  timestamptz,                 -- served/no_show/cancelled/expired time
  version       int not null default 0,      -- bumped on every change
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index tickets_queue_idx  on tickets (service_id, lane, position_key) where status = 'waiting';
create index tickets_user_active on tickets (user_id, branch_id) where status in ('booked','waiting','called','skipped');
create index tickets_branch_day on tickets (branch_id, local_date);
create index tickets_slot on tickets (slot_window_id) where status = 'booked';
alter table counters add constraint counters_current_ticket_fk foreign key (current_ticket_id) references tickets(id);

create table ticket_events (
  id          bigserial primary key,
  ticket_id   uuid not null references tickets(id) on delete cascade,
  branch_id   uuid not null,
  service_id  uuid not null,
  type        text not null,                 -- TicketEventType
  actor_type  text not null,                 -- ActorType
  actor_id    uuid,                          -- users.id or staff.id
  counter_id  uuid,
  data        jsonb not null default '{}',   -- e.g. {fromService,toService,positions,distanceM}
  created_at  timestamptz not null default now()
);
create index on ticket_events (service_id, created_at);
create index on ticket_events (ticket_id);

create table notifications (
  id            uuid primary key default gen_random_uuid(),
  ticket_id     uuid not null references tickets(id) on delete cascade,
  user_id       uuid,
  channel       text not null,               -- NotifChannel
  trigger       text not null,               -- NotifTrigger
  status        text not null default 'pending',
  payload       jsonb not null,              -- {title, body, url, vars}
  provider      text,                        -- 'web-push' | 'mock' | (P2) provider name
  provider_ref  text,
  attempts      int not null default 0,
  response      jsonb,                       -- P2: IVR digit etc.
  error         text,
  scheduled_at  timestamptz not null default now(),
  sent_at       timestamptz,
  created_at    timestamptz not null default now()
);
create index on notifications (ticket_id);
create index on notifications (created_at desc);

create table push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references users(id) on delete cascade,
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  user_agent  text,
  created_at  timestamptz not null default now(),
  last_used_at timestamptz
);

create table announcements (
  id          uuid primary key default gen_random_uuid(),
  branch_id   uuid not null references branches(id) on delete cascade,
  service_ids uuid[],                         -- null = whole branch
  message     text not null check (length(message) <= 280),
  expires_at  timestamptz,
  created_by  uuid references staff(id),
  created_at  timestamptz not null default now()
);

create table service_stats_hourly (
  service_id  uuid references services(id) on delete cascade,
  local_date  date not null,
  hour        smallint not null,              -- 0..23 branch-local
  joined      int not null default 0,
  booked      int not null default 0,
  served      int not null default 0,
  no_show     int not null default 0,
  cancelled   int not null default 0,
  wait_sec_sum bigint not null default 0,     -- (called_at - queue entry) for served+no_show
  wait_count   int not null default 0,
  service_sec_sum bigint not null default 0,  -- (completed_at - called_at) for served
  service_count   int not null default 0,
  primary key (service_id, local_date, hour)
);

create table daily_user_counts (               -- daily ticket limit
  user_id     uuid, branch_id uuid, local_date date,
  count       int not null default 0,
  primary key (user_id, branch_id, local_date)
);
```

**RLS** (`backend/supabase/sql/rls.sql`): `alter table <t> enable row level security;` for every table above, with **no policies**. The API connects as the `postgres` role, which bypasses RLS. pg-boss creates its own `pgboss` schema.

**Position key semantics.** Waiting tickets within a `(service_id, lane)` are ordered by `position_key ASC`. Keys are epoch milliseconds (numeric). Moving a ticket between two others assigns the midpoint (§7.3). Scale 6 allows about 20 successive halvings at the same spot. If the gap between neighbours drops below `0.001`, the lane is renormalised: keys are reassigned to `1000 × rank` from the first key's base, in one statement.

---

## 6. Configuration schemas, defaults and presets

All live in `shared/src/config/`. **Stored config is fully materialised**: when saving, the API merges `preset ← existing ← patch`, validates the result and stores the whole object. Readers never deal with missing keys.

### 6.1 BranchSettings

```ts
export const WeeklySchedule = z.object({
  mon: z.array(TimeRange), tue: z.array(TimeRange), wed: z.array(TimeRange), thu: z.array(TimeRange),
  fri: z.array(TimeRange), sat: z.array(TimeRange), sun: z.array(TimeRange),
}); // TimeRange = { start: 'HH:mm', end: 'HH:mm' }, non-overlapping, start < end

export const BranchSettings = z.object({
  operatingHours: WeeklySchedule,
  defaultGeofenceRadiusMeters: z.number().int().min(50).max(50_000), // admin-set at onboarding; new services inherit it
  activeTicketLimit: z.object({ max: z.number().int().min(1).max(10), scope: z.enum(['branch','service']) }),
  dailyTicketLimitPerUser: z.number().int().min(1).max(50),
  display: z.object({
    nameFormat: z.enum(['first_name_initial','masked','token_only']),
    voiceAnnouncements: z.boolean(),
    upNextCount: z.number().int().min(0).max(10),
  }),
  defaultMinionPermissions: MinionPermissions,
});
```

### 6.2 ServiceConfig

```ts
export const ServiceConfig = z.object({
  mode: z.enum(['walk_in','slots','hybrid']),
  avgServiceMinutes: z.number().min(1).max(240),
  queue: z.object({
    maxWaiting: z.number().int().min(1).nullable(),         // null = unlimited
    bookedToWalkInRatio: z.tuple([z.number().int().min(0), z.number().int().min(0)])
      .refine(([b,w]) => b + w > 0),                          // hybrid only
    multiServiceSelection: z.literal('oldest_first'),        // reserved for future strategies
  }),
  presence: z.object({
    onJoin: z.boolean(),
    onBooking: z.boolean(),
    onCheckIn: z.boolean(),
    radiusMeters: z.number().int().min(50).max(50_000),     // ADMIN-SET per service; initialised from branch default
    onLocationUnavailable: z.enum(['block','allow_flagged']),
    maxAccuracyMeters: z.number().int().min(50).max(5_000),  // worse fixes count as "unavailable"
  }),
  slots: z.object({
    windowMinutes: z.number().int().min(10).max(480),
    capacityPerWindow: z.number().int().min(1).max(1000),
    schedule: WeeklySchedule.nullable(),                       // null = use branch operating hours
    bookingHorizonDays: z.number().int().min(0).max(60),
    bookingCutoffMinutes: z.number().int().min(0).max(1440),
    earlyCheckInMinutes: z.number().int().min(0).max(240),
    lateGraceMinutes: z.number().int().min(0).max(240),
    onMissedWindow: z.enum(['expire','convert_to_walk_in']),
  }),
  noShow: z.object({
    policy: z.enum(['grace','push_back','remove']),
    graceMinutes: z.number().int().min(1).max(120),
    pushBackPositions: z.number().int().min(1).max(50),
    maxSkips: z.number().int().min(1).max(5),
  }),
  userDefer: z.object({
    enabled: z.boolean(),
    positions: z.number().int().min(1).max(50),
    maxDefers: z.number().int().min(1).max(5),
  }),
  notifications: z.object({
    channels: z.object({ webPush: z.boolean(), sms: z.boolean(), voice: z.boolean(), whatsapp: z.boolean() }),
    approaching: z.object({
      enabled: z.boolean(),
      basis: z.enum(['people_ahead','minutes_ahead']),
      threshold: z.number().int().min(1).max(120),
      channels: z.array(NotifChannel),        // subset of enabled channels, e.g. ['web_push','voice']
    }),
    onCalled: z.boolean(),
    onSkipped: z.boolean(),
    slotReminderMinutes: z.number().int().min(5).max(1440).nullable(),
  }),
  requirements: z.object({
    items: z.array(z.string().min(1).max(120)).max(20),
    requireAcknowledgement: z.boolean(),
  }),
  publicDisplay: z.object({ showHeatmap: z.boolean(), showWaitingCount: z.boolean(), showEta: z.boolean() }),
  transfer: z.object({ allowed: z.boolean(), placement: z.enum(['keep_original_time','front','back']) }),
  restaurant: z.object({ partySize: z.object({ enabled: z.literal(false) }) }), // RESERVED (P2, TBD)
});
```

Cross-field validation (`superRefine`):
- `mode='walk_in'` → `slots` is ignored but still stored.
- `mode='slots'` → `presence.onJoin` is ignored (there is no walk-in join).
- `notifications.approaching.channels` ⊆ enabled channels ∪ `in_app`.
- In Phase 1, `channels.sms|voice|whatsapp = true` is allowed; they are delivered by the **mock** provider.

### 6.3 MinionPermissions

```ts
export const MinionPermissions = z.object({
  canChooseService: z.boolean(),
  canCallOutOfOrder: z.boolean(),
  canTransfer: z.boolean(),
  canCheckIn: z.boolean(),
  canPauseCounter: z.boolean(),
});
```

### 6.4 Presets (`config/presets.ts`)

`presetFor(type: BranchType) → { branchSettings, serviceConfig }`. Values follow the PRD §5 table. `other` uses the `public_service` values with `mode='walk_in'`.

**Geofence radius is always admin-chosen:**
- The preset only pre-fills the onboarding radius field (500 m, or 1000 m for restaurants). Whatever the admin enters is saved as `branch.settings.defaultGeofenceRadiusMeters`.
- New services get `presence.radiusMeters = defaultGeofenceRadiusMeters`. The admin can then override it per service.
- Changing the branch default does **not** silently change existing services. The PATCH accepts `applyRadiusToAllServices: true`, which the UI offers as a checkbox.

When a branch is created, the API also creates **starter services** for the type (the Admin can delete or edit them):
- `public_service`: *General Enquiry* (`G`, walk_in), *Document Submission* (`D`, hybrid).
- `restaurant`: *Table Waitlist* (`T`, walk_in).
- `other`: *General* (`G`, walk_in).

---

## 7. Core algorithms

All "pure" functions live in `shared/src/domain/*` and come with unit tests. "Tx" means the step runs inside a single Postgres transaction in the API.

### 7.1 Time helpers (`domain/time.ts`)
- `localDate(at: Date, tz)` → `'YYYY-MM-DD'`.
- `isWithinSchedule(at, schedule, tz)` → boolean.
- `dayEnd(localDate, schedule, tz)` → the latest range end that day (used by day close; falls back to 23:59).

### 7.2 Token generation (Tx)
```sql
insert into token_sequences (service_id, local_date, last_number) values ($1, $2, 1)
on conflict (service_id, local_date) do update set last_number = token_sequences.last_number + 1
returning last_number;
```
`tokenLabel = prefix + '-' + pad(n, 3)`, e.g. `A-007`, then `A-1000` once the number has 4 digits. Bookings take the number from the **window's local date**.

### 7.3 Ordering and moves (`domain/ordering.ts`)
- **Walk-in join**: `position_key = epochMs(now)`.
- **Booked check-in**: `position_key = epochMs(max(now, window.starts_at))`. An early arrival is queued as if they arrived at window start. Booked keys are directly comparable with walk-in keys, which makes "oldest first" across services fair.
- **Late check-in converted to walk-in**: lane `walk_in`, `position_key = epochMs(now)`.
- **`keyAfterN(sortedKeysExcludingSelf, n)`**: insert after the n-th ticket from the **front**:
  - if `n == 0` → `keys[0] − 1000` (or `now` if the lane is empty)
  - if `n >= len` → `keys[len−1] + 1000`
  - else → `(keys[n−1] + keys[n]) / 2`
- **`keyBehindBy(sortedKeys, currentIndex, n)`**: defer by n places = `keyAfterN(keysExcludingSelf, currentIndex + n)`.
- Moves happen **within the ticket's lane**. Users see the merged projected position (§7.4).

### 7.4 Projected order, position and ETA (`domain/lanes.ts`, `domain/eta.ts`)

```ts
// Decide which lane the next call takes
chooseLane(ratio: [b, w], cycle: {b, w}, hasBooked: boolean, hasWalkIn: boolean): Lane | null
  if (!hasBooked && !hasWalkIn) return null
  if (!hasBooked) return 'walk_in'
  if (!hasWalkIn) return 'booked'
  if (cycle.b < ratio[0]) return 'booked'
  if (cycle.w < ratio[1]) return 'walk_in'
  return ratio[0] > 0 ? 'booked' /* new cycle */ : 'walk_in'
advanceCycle(ratio, cycle, lane) → cycle'   // increments; resets to {0,0} when b>=rb && w>=rw before increment

// Simulate the merged order for display
projectOrder(bookedIds[], walkInIds[], ratio, cycle) → orderedIds[]   // repeatedly chooseLane + advanceCycle
```
In `walk_in` and `slots` modes there is only one lane, so `projectOrder` is just that lane's order.

```ts
position = index in projectOrder + 1               // 1 = next to be called
peopleAhead = position - 1
activeCounters = count(counters open AND serving this service)   // min 1
etaMinutes = round( (peopleAhead + 0.5) * avgServiceMinutes / activeCounters )
```
Counters serving several services make this approximate, which is acceptable. A ticket in `booked` status has no position; the UI shows its window instead.

### 7.5 Call next (Tx) — `queueService.callNext(staff, counterId, { serviceId?, expectedCurrentTicketId })`

```
BEGIN
 1. SELECT * FROM counters WHERE id=$counter FOR UPDATE
    - require status='open' AND current_staff_id = staff.id (admin: any open counter)
 2. Double-tap guard: if counter.current_ticket_id IS DISTINCT FROM expectedCurrentTicketId
       → ROLLBACK, return 200 { outcome:'stale', console: <fresh console> }
 3. If counter.current_ticket_id is not null:
       complete it: status='served', completed_at=now(), served_by=staff  (+event 'served')
 4. Candidate services S:
       if serviceId given: require canChooseService (or admin) and service ∈ counter_services → S={serviceId}
       else S = counter_services where service.status in ('open','paused')
 5. For each s in S (in a stable order of s.id, to avoid deadlocks):
       SELECT * FROM service_runtime WHERE service_id=s FOR UPDATE   (reset cycle if local_date changed)
       hasBooked/hasWalkIn = EXISTS waiting in each lane
       lane_s = chooseLane(ratio_s, cycle_s, hasBooked, hasWalkIn)
       head_s = SELECT id, position_key FROM tickets
                WHERE service_id=s AND lane=lane_s AND status='waiting'
                ORDER BY position_key LIMIT 1 FOR UPDATE SKIP LOCKED
 6. Pick the head with the smallest position_key (oldest first). None → counter.current_ticket_id=null,
       commit, return { outcome:'empty' }
 7. UPDATE tickets SET status='called', counter_id=$counter, called_at=now(), version=version+1
    UPDATE counters SET current_ticket_id = picked
    service_runtime: cycle = advanceCycle(...), version = version+1  (for every service touched in 3 and 7)
    INSERT ticket_events ('called', actor minion, counter_id)
COMMIT
Effects: publish branch `queue.updated` for affected services; publish ticket.updated for completed + called;
         enqueue notify.called(picked); enqueue notify.evaluate(service) for affected services.
Return { outcome:'called', completed?: StaffTicket, called: StaffTicket, console }
```
`FOR UPDATE SKIP LOCKED` together with the counter row lock guarantees that **two counters never call the same ticket**.

### 7.6 Join and book pipeline (Tx) — `ticketService.join` / `ticketService.book`

The order matters: cheap checks run first, and the most specific error wins.
```
1. load service+branch (404 if missing/deleted)
2. service.status === 'open'                                  else QUEUE_CLOSED / QUEUE_PAUSED
3. join: now within branch hours (and service schedule for slots)  else OUTSIDE_HOURS
   book: window exists, status open, starts_at - cutoff > now, within horizon  else SLOT_NOT_BOOKABLE
4. mode allows action (walk_in join requires mode ∈ {walk_in,hybrid}; book requires {slots,hybrid}) else MODE_NOT_SUPPORTED
5. user.name present                                           else PROFILE_INCOMPLETE
6. requirements.requireAcknowledgement → body.docsAcknowledged  else DOCS_ACK_REQUIRED
7. pg_advisory_xact_lock(hashtext(user_id || ':' || branch_id))  -- serialises same-user requests
8. active ticket count (scope branch|service) < max              else ACTIVE_TICKET_EXISTS (returns existing ticketId)
9. daily_user_counts < dailyTicketLimitPerUser                   else DAILY_LIMIT_REACHED
10. presence (if onJoin / onBooking): evaluateGeofence(...)      → GEOFENCE_OUTSIDE / LOCATION_REQUIRED, or flags
11. join: maxWaiting → count waiting in service < maxWaiting     else QUEUE_FULL
    book: UPDATE slot_windows SET booked_count=booked_count+1
          WHERE id=$w AND status='open' AND booked_count < capacity RETURNING id   else SLOT_FULL
12. token (§7.2); insert ticket (join → status waiting, lane walk_in, key=now;
                                  book → status booked, lane null, key null)
13. daily_user_counts += 1; ticket_events 'created'|'booked' (data: distanceM, geoVerified)
COMMIT → effects: queue.updated; notify.evaluate(service) (join); notify booking_confirmed (book);
         schedule slot_reminder (book) at starts_at - slotReminderMinutes
```
Cancelling a booked ticket decrements `booked_count`.

### 7.7 Skip / no-show (Tx) — `queueService.skip(staff, ticketId)`
```
require status='called' (and counter matches, unless admin)
skip_count += 1 ; counter.current_ticket_id = null
policy = service.config.noShow
if policy.policy == 'remove' or skip_count > policy.maxSkips:
     status='no_show', completed_at=now()                       event 'no_show'
elif policy.policy == 'grace':
     status='skipped', skip_grace_ends_at = now()+graceMinutes   event 'skipped'
     enqueue job skip.graceExpire(ticketId) startAfter = skip_grace_ends_at
elif policy.policy == 'push_back':
     status='waiting', called_at=null, counter_id=null,
     position_key = keyAfterN(laneKeys, pushBackPositions)      event 'pushed_back'
     approaching_notified_at = null
effects: queue.updated, ticket.updated, notify.skipped (if onSkipped), notify.evaluate
```
**Rejoin / restore** (skipped → waiting) when `now < skip_grace_ends_at`:
`position_key = keyAfterN(laneKeys, pushBackPositions)`, `approaching_notified_at = null`, event `rejoined`.
**Grace expiry job**: if still `skipped` → `no_show`, event `no_show`.

### 7.8 Defer (Tx)
Requires `userDefer.enabled`, status `waiting` and `defer_count < maxDefers`. The new key is `keyBehindBy(laneKeys, currentIndex, positions)`. Then `defer_count += 1`, `approaching_notified_at = null`, event `deferred {positions}`. The response includes the new position.

### 7.9 Transfer (Tx)
Requires the permission, a target in the same branch, the target `transfer.allowed`, and the target `status != 'closed'`.
- `service_id = target`. The lane stays the same if the target supports it; otherwise it becomes `walk_in`.
- Placement (target service config):
  - `keep_original_time`: `position_key = epochMs(queue-entry time)` (checked_in_at or joined_at)
  - `front`: `keyAfterN(targetLaneKeys, 0)`
  - `back`: `keyAfterN(targetLaneKeys, ∞)`
- If it was `called`: clear `counter_id` and `called_at`, and `counters.current_ticket_id = null`.
- `token_label` is **unchanged**. Event `transferred {from, to}`. Notify `transferred`.

### 7.10 Check-in (Tx)
```
require status='booked'
w = slot window
if now < w.starts_at - earlyCheckInMinutes         → CHECKIN_TOO_EARLY (with opensAt)
if presence.onCheckIn → evaluateGeofence           → errors/flags
if now <= w.ends_at + lateGraceMinutes             → lane booked, key = max(now, starts_at)
elif onMissedWindow == 'convert_to_walk_in'        → lane walk_in, key = now, event 'converted_to_walk_in'
else                                               → CHECKIN_WINDOW_CLOSED
status='waiting', checked_in_at=now()               event 'checked_in'
```

### 7.11 Geofence (`domain/geofence.ts`)
```ts
type LocationInput = { lat: number; lng: number; accuracy: number } | { unavailable: true; reason: 'denied'|'timeout'|'unsupported' };

evaluateGeofence(branch: {lat,lng}, presence, loc): 
  | { ok: true; verified: true; distanceM }
  | { ok: true; verified: false; reason }                 // allow_flagged
  | { ok: false; code: 'LOCATION_REQUIRED'; reason }
  | { ok: false; code: 'GEOFENCE_OUTSIDE'; distanceM; radiusM }

if ('unavailable' in loc || loc.accuracy > presence.maxAccuracyMeters):
    return presence.onLocationUnavailable === 'block' ? LOCATION_REQUIRED : {ok, verified:false}
d = haversineMeters(branch, loc)
tolerance = min(loc.accuracy, 150)
return d - tolerance <= radiusMeters ? {ok, verified:true, d} : GEOFENCE_OUTSIDE
```
`radiusMeters` is the admin-set value from the service config (§6.4). Being **outside** the radius is always a block. The `allow_flagged` policy only applies when location is unavailable. The client runs the same function first to show a fast error. The server's result is authoritative.

### 7.12 Slot generation (`domain/slots.ts` + job)
`generateWindows(schedule, windowMinutes, capacity, fromDate, days, tz)` → `[{startsAt, endsAt, capacity}]`. Each schedule range is cut into consecutive windows; a trailing partial window shorter than half the window length is dropped.
The `slots.generate` job upserts rows on `(service_id, starts_at)` and **skips rows with `is_override = true` or `booked_count > 0`**. When the schedule changes, future windows with no bookings and no override are deleted and regenerated. Windows that already have bookings stay, and the admin sees a warning.

### 7.13 Approaching evaluation (job `notify.evaluate {serviceId}`)
```
tickets = waiting tickets of service (both lanes) ; order = projectOrder(...)
for each ticket t at index i with t.approaching_notified_at IS NULL:
   cond = basis=='people_ahead' ? i <= threshold : eta(i) <= threshold
   if cond: set approaching_notified_at=now(); create notifications for approaching.channels; enqueue notify.send
```
This is idempotent because of the `approaching_notified_at` guard (set with `UPDATE … WHERE approaching_notified_at IS NULL RETURNING`). The job is debounced with pg-boss `singletonKey = serviceId` and a 2 s throttle.

### 7.14 Day close (cron every 15 min, `day.close`)
For each branch where branch-local time has passed `dayEnd` (or midnight): tickets for that `local_date` in `booked|waiting|skipped` → `expired` (event `expired`, notify `ended` in-app). Called tickets → `served`, with `data.autoClosed = true`. Counters → `closed`; open counter sessions are closed.

### 7.15 Stats and insights
- `stats.rollup` (hourly, plus on demand): aggregate `ticket_events` for the last 2 hours into `service_stats_hourly` (upsert). Queue-entry time = `checked_in_at ?? joined_at`. Wait = `called_at − entry`. Service = `completed_at − called_at` (served only).
- **Heatmap** (public): for the last 4 weeks, `avg(joined + booked)` and `avg wait` grouped by (weekday, hour) → a 7×24 matrix, with `null` where there is no data.
- **Service-time suggestion**: `actual = service_sec_sum / service_count` over the last 7 days. Suggest when `service_count ≥ 20` and `|actual − configured| / configured ≥ 0.2`. Suggested value = `round(actual / 60, 0.5 min)`.

---

## 8. HTTP API contract

### 8.1 Conventions
- Base URL `{API_URL}/v1`. JSON only. `camelCase` fields. Timestamps are ISO-8601 UTC strings. IDs are UUIDs.
- Auth header `Authorization: Bearer <supabase access token>`. Staff endpoints take an optional `X-Branch-Id` header when the staff member belongs to several branches; otherwise the only membership is used.
- Every response carries an `X-Request-Id` header.
- **Errors**: HTTP status + body:
  ```json
  { "error": { "code": "GEOFENCE_OUTSIDE", "message": "You need to be within 500 m…", "details": { "distanceM": 2410, "radiusM": 500 } } }
  ```
- **Concurrency**: ticket mutations accept optional `expectedVersion`. On a mismatch → `409 VERSION_CONFLICT` with the fresh resource in `details.current`. Minion `next` uses `expectedCurrentTicketId` (§7.5).
- **Pagination** (admin lists): `?cursor=&limit=` → `{ items, nextCursor }`.
- The contract is defined once in `shared/src/contract.ts`:
  ```ts
  export const contract = {
    createTicket: { method: 'POST', path: '/v1/tickets', auth: 'user', body: CreateTicketBody, res: TicketView },
    // …
  } as const satisfies Record<string, EndpointDef>;
  ```
  The API registers handlers by key, and its tests verify that every key is implemented. The web app gets a typed client (`api.createTicket(body)`) and MSW handlers from the same definition.

### 8.2 Error codes (`shared/src/errors.ts`)

| Code | HTTP | Meaning |
|---|---|---|
| `AUTH_REQUIRED` | 401 | Missing or invalid JWT |
| `FORBIDDEN` | 403 | Role or permission missing |
| `NOT_STAFF` | 403 | Phone not registered as staff for any branch |
| `NOT_FOUND` | 404 | |
| `VALIDATION_FAILED` | 400 | zod issues in `details.issues` |
| `PROFILE_INCOMPLETE` | 422 | Name missing |
| `QUEUE_CLOSED` / `QUEUE_PAUSED` | 409 | |
| `OUTSIDE_HOURS` | 409 | `details.nextOpenAt` |
| `MODE_NOT_SUPPORTED` | 409 | |
| `DOCS_ACK_REQUIRED` | 422 | |
| `ACTIVE_TICKET_EXISTS` | 409 | `details.ticketId` |
| `DAILY_LIMIT_REACHED` | 429 | |
| `LOCATION_REQUIRED` | 422 | Location denied or unusable and policy is block |
| `GEOFENCE_OUTSIDE` | 422 | `details.distanceM`, `radiusM` |
| `QUEUE_FULL` | 409 | |
| `SLOT_FULL` / `SLOT_NOT_BOOKABLE` | 409 | |
| `CHECKIN_TOO_EARLY` / `CHECKIN_WINDOW_CLOSED` | 409 | `details.opensAt` |
| `DEFER_NOT_ALLOWED` / `DEFER_LIMIT_REACHED` | 409 | |
| `GRACE_EXPIRED` | 409 | |
| `INVALID_STATE_TRANSITION` | 409 | `details.from`, `action` |
| `COUNTER_NOT_OPEN` / `COUNTER_IN_USE` | 409 | |
| `VERSION_CONFLICT` | 409 | `details.current` |
| `RATE_LIMITED` | 429 | |
| `INTERNAL` | 500 | |

### 8.3 Core DTOs (`shared/src/schemas/*`)

```ts
BranchPublic = {
  id, slug, name, type, address, lat, lng, timezone,
  isOpenNow: boolean, todayHours: TimeRange[],
  announcement: { message, createdAt } | null,
  services: ServiceSummary[]
}
ServiceSummary = {
  id, name, description, tokenPrefix, mode, status,
  waitingCount: number | null,          // null if publicDisplay.showWaitingCount=false
  etaMinutes: number | null,            // for a new walk-in joiner
  nowServing: string[],                 // token labels currently called
  requirements: { items: string[], requireAcknowledgement: boolean },
  presence: { onJoin, onBooking, onCheckIn, radiusMeters, onLocationUnavailable },  // so the client can pre-check
  showHeatmap: boolean
}
SlotWindowPublic = { id, startsAt, endsAt, capacity, remaining, status: 'open'|'full'|'blocked'|'past'|'closed' }
Heatmap = { weeks: number, matrix: (number|null)[7][24] /* avg arrivals */, waitMatrix: (number|null)[7][24], today: (number|null)[24] }

TicketView = {             // what a USER sees about their own ticket
  id, version, tokenLabel, name, status, lane, source,
  service: { id, name }, branch: { id, slug, name, address, lat, lng },
  position: number | null, peopleAhead: number | null, etaMinutes: number | null,
  nowServing: string[],
  slotWindow: { startsAt, endsAt, checkInOpensAt, checkInClosesAt } | null,
  counter: { id, name } | null,                       // when called
  calledAt, joinedAt, checkedInAt,
  skip: { graceEndsAt } | null,
  defer: { enabled, positions, remaining },
  requirements: string[],
  geoVerified: boolean | null,
  allowedActions: Array<'cancel'|'defer'|'check_in'|'rejoin'>,
  announcement: { message } | null,
  realtime: { ticketTopic: string, branchTopic: string }
}

StaffTicket = {            // what MINION/ADMIN sees
  id, version, tokenLabel, name, phoneLast4, serviceId, serviceName, lane, source, status,
  queueEnteredAt, calledAt, counterId, skipCount, deferCount,
  geoVerified: boolean | null, docsAcknowledged: boolean, slotWindow: {startsAt, endsAt} | null
}
// Admin-only variant adds: phone (full E.164)

MinionConsole = {
  counter: { id, name, status },
  services: Array<{ id, name, tokenPrefix, status, waitingCount, bookedWaitingCount, walkInWaitingCount }>,
  current: StaffTicket | null,
  upNext: StaffTicket[],                 // projected order across counter's services, max 10
  permissions: MinionPermissions,
  stats: { servedToday: number, avgServiceSecToday: number | null }
}
```

### 8.4 Endpoints

Legend: **Auth** `public` · `user` (any logged-in user) · `staff` (any staff of branch) · `minion` (minion or admin) · `admin`.

#### Public
| Method | Path | Auth | Request | Response |
|---|---|---|---|---|
| GET | `/v1/public/branches/:slug` | public | — | `BranchPublic` |
| GET | `/v1/public/services/:serviceId/slots?date=YYYY-MM-DD` | public | — | `{ date, windows: SlotWindowPublic[] }` |
| GET | `/v1/public/services/:serviceId/heatmap` | public | — | `Heatmap` (404 if hidden) |
| GET | `/v1/public/branches/:slug/display?services=a,b` | public | — | `DisplayBoard` (below) |
| GET | `/v1/health` | public | — | `{ ok, db, worker }` |

```ts
DisplayBoard = {
  branch: { id, name, slug }, joinUrl, voiceAnnouncements, nameFormat,
  counters: Array<{ id, name, status, nowServing: { tokenLabel, displayName, serviceName, calledAt } | null }>,
  upNext: Array<{ serviceId, serviceName, tokens: Array<{ tokenLabel, displayName }> }>,
  announcement: { message } | null,
  realtime: { branchTopic }
}
```

#### User
| Method | Path | Auth | Request | Response |
|---|---|---|---|---|
| GET | `/v1/me` | user | — | `{ id, phone, name, staffMemberships: Array<{branchId, branchName, role}> }` |
| PATCH | `/v1/me` | user | `{ name }` | `Me` |
| POST | `/v1/tickets` | user | `CreateTicketBody` | `201 TicketView` |
| GET | `/v1/tickets?scope=active\|recent` | user | — | `{ items: TicketView[] }` |
| GET | `/v1/tickets/:id` | user (owner) | — | `TicketView` |
| POST | `/v1/tickets/:id/cancel` | user | `{ expectedVersion? }` | `TicketView` |
| POST | `/v1/tickets/:id/defer` | user | `{ expectedVersion? }` | `TicketView` |
| POST | `/v1/tickets/:id/check-in` | user | `{ location: LocationInput }` | `TicketView` |
| POST | `/v1/tickets/:id/rejoin` | user | — | `TicketView` |
| POST | `/v1/push-subscriptions` | user | `{ endpoint, keys: { p256dh, auth } }` | `204` |
| DELETE | `/v1/push-subscriptions` | user | `{ endpoint }` | `204` |

```ts
CreateTicketBody =
  | { type: 'walk_in'; serviceId: uuid; location?: LocationInput; docsAcknowledged?: boolean }
  | { type: 'booking'; serviceId: uuid; slotWindowId: uuid; location?: LocationInput; docsAcknowledged?: boolean }
```

#### Staff and minion
| Method | Path | Auth | Request | Response |
|---|---|---|---|---|
| GET | `/v1/staff/me` | user | — | `{ memberships: Array<{ staffId, branch: {id,name,slug}, role, permissions, counters: {id,name,status}[] }> }`. **Side effect:** links invited staff rows whose `phone` = JWT phone (sets `user_id`, `status='active'`). Returns `403 NOT_STAFF` if there are none. |
| POST | `/v1/minion/counters/:counterId/open` | minion | — | `MinionConsole` (`COUNTER_IN_USE` if another staff member has it open; admin may force with `{ force: true }`) |
| POST | `/v1/minion/counters/:counterId/close` | minion | — | `204` (a current called ticket stays called and is shown to the next opener) |
| POST | `/v1/minion/counters/:counterId/pause` / `resume` | minion (`canPauseCounter`) | — | `MinionConsole` |
| GET | `/v1/minion/counters/:counterId/console` | minion | — | `MinionConsole` |
| POST | `/v1/minion/counters/:counterId/next` | minion | `{ serviceId?, expectedCurrentTicketId: uuid \| null }` | `{ outcome: 'called'\|'empty'\|'stale', completed?: StaffTicket, called?: StaffTicket, console: MinionConsole }` |
| POST | `/v1/minion/tickets/:id/complete` | minion | — | `{ console }` (completes without calling the next ticket) |
| POST | `/v1/minion/tickets/:id/skip` | minion | — | `{ ticket: StaffTicket, console }` |
| POST | `/v1/minion/tickets/:id/recall` | minion | — | `{ ticket, console }` (rate-limited to 1 per 20 s per ticket) |
| POST | `/v1/minion/tickets/:id/restore` | minion | — | `{ ticket, console }` |
| POST | `/v1/minion/tickets/:id/transfer` | minion (`canTransfer`) | `{ toServiceId }` | `{ ticket, console }` |
| POST | `/v1/minion/counters/:counterId/call/:ticketId` | minion (`canCallOutOfOrder`) | `{ expectedCurrentTicketId }` | same as `next` |
| GET | `/v1/minion/tickets/search?q=` | minion (`canCheckIn`) | `q` = token label or last 4 digits of phone | `{ items: StaffTicket[] }` (today, this branch) |
| POST | `/v1/minion/tickets/:id/check-in` | minion (`canCheckIn`) | — | `{ ticket }` (geofence skipped; the staff member vouches for presence) |

#### Admin
| Method | Path | Request | Response |
|---|---|---|---|
| POST | `/v1/admin/branches` | `{ name, type, address, lat, lng, geofenceRadiusMeters, operatingHours? }` (auth: user) | `201 { branch, staff }` creates the branch, admin staff row and starter services (which inherit the radius) |
| GET | `/v1/admin/branch` | — | `BranchAdmin` (incl. settings) |
| PATCH | `/v1/admin/branch` | `Partial<{ name, address, lat, lng, settings: DeepPartial<BranchSettings>, applyRadiusToAllServices: boolean }>` | `BranchAdmin` |
| GET | `/v1/admin/services` | — | `{ items: ServiceAdmin[] }` |
| POST | `/v1/admin/services` | `{ name, description?, tokenPrefix, config?: DeepPartial<ServiceConfig> }` | `201 ServiceAdmin` (+ enqueue slots.generate) |
| GET / PATCH / DELETE | `/v1/admin/services/:id` | PATCH: same fields as POST | `ServiceAdmin` / `204` (soft delete; refused with `409` if there are active tickets unless `?force=true`, which cancels them) |
| POST | `/v1/admin/services/:id/status` | `{ status: 'open'\|'paused'\|'closed' }` | `ServiceAdmin` |
| GET | `/v1/admin/services/:id/slot-windows?from=&to=` | — | `{ items: SlotWindowAdmin[] }` (incl. bookedCount) |
| PATCH | `/v1/admin/slot-windows/:id` | `{ capacity?, status? }` | `SlotWindowAdmin` (sets `is_override`; capacity can't go below `booked_count`) |
| GET / POST | `/v1/admin/counters` | POST `{ name, serviceIds: uuid[] }` | `Counter[]` / `Counter` |
| PATCH / DELETE | `/v1/admin/counters/:id` | `{ name?, serviceIds? }` | `Counter` / `204` |
| GET / POST | `/v1/admin/minions` | POST `{ name, phone, counterIds: uuid[], permissions?: Partial<MinionPermissions> }` | `Minion[]` / `Minion` |
| PATCH / DELETE | `/v1/admin/minions/:id` | `{ name?, counterIds?, permissions?, status?: 'active'\|'disabled' }` | `Minion` / `204` |
| GET | `/v1/admin/live` | — | `AdminLive` (below) |
| GET | `/v1/admin/services/:id/queue?include=booked` | — | `{ items: StaffTicketAdmin[] }` in projected order |
| DELETE | `/v1/admin/tickets/:id` | `{ reason? }` | `204` (status cancelled, event `removed`) |
| GET / POST | `/v1/admin/announcements` | POST `{ message, serviceIds?: uuid[], expiresInMinutes?: number }` | list / `Announcement` |
| DELETE | `/v1/admin/announcements/:id` | — | `204` |
| GET | `/v1/admin/insights?from=&to=&serviceId=` | — | `Insights` (below) |
| GET | `/v1/admin/insights/suggestions` | — | `{ items: Suggestion[] }` |
| POST | `/v1/admin/insights/suggestions/apply` | `{ serviceId, field: 'avgServiceMinutes', value }` | `ServiceAdmin` |

Admins can also call every `/v1/minion/*` endpoint for any counter.

```ts
AdminLive = {
  services: Array<{ id, name, status, waiting, bookedNotArrived, calledNow, avgWaitTodayMin, longestWaitMin, etaNewJoinerMin }>,
  counters: Array<{ id, name, status, minion: { id, name } | null, current: StaffTicket | null, servedToday }>,
  totals: { joinedToday, servedToday, noShowToday, cancelledToday }
}
Insights = {
  range: { from, to },
  totals: { joined, booked, served, noShow, cancelled, noShowRate, cancelRate, avgWaitMin, avgServiceMin },
  byService: Array<{ serviceId, name, ...same totals, configuredAvgServiceMin }>,
  byCounter: Array<{ counterId, name, served, avgServiceMin }>,
  heatmap: Heatmap,
  daily: Array<{ date, joined, served, avgWaitMin }>
}
Suggestion = { serviceId, serviceName, field: 'avgServiceMinutes', current, suggested, sampleSize, message }
```

#### Dev-only (`DEV_ROUTES_ENABLED=true`)
| Method | Path | Purpose |
|---|---|---|
| GET | `/v1/dev/inbox?limit=50` | Simulated SMS/voice/WhatsApp notifications (+ web push log) |
| POST | `/v1/dev/simulate` | `{ serviceId, count, spreadSeconds? }` creates fake users joining (bypasses geofence) |
| POST | `/v1/dev/time-travel` | (optional) `{ offsetMinutes }` for slot demos; test environments only |

#### Webhooks (Phase 2)
| POST | `/v1/webhooks/voice/:provider` | IVR digit callback (§11.5) |

---

## 9. Realtime contract

Transport: **Supabase Realtime Broadcast**, public channels. The API publishes after each commit through the server client's HTTP broadcast. Clients subscribe with `supabase.channel(topic).on('broadcast', { event }, cb)`.

| Topic | Who subscribes | Events |
|---|---|---|
| `branch:{branchId}` | User branch/service/ticket pages, minion console, admin live, display | `queue.updated`, `announcement`, `service.status`, `counter.updated` |
| `ticket:{ticketId}` | The ticket owner's ticket page | `ticket.updated` |

```ts
// shared/src/realtime.ts
QueueUpdated   = { serviceIds: uuid[]; versions: Record<uuid, number>; nowServing: Record<uuid, string[]>; waitingCounts: Record<uuid, number> }
CounterUpdated = { counterId: uuid; status: CounterStatus; nowServing: { tokenLabel: string; displayName: string } | null; calledAt?: string } // for display + voice
Announcement   = { message: string | null }   // null = cleared
ServiceStatus  = { serviceId: uuid; status: ServiceStatus }
TicketUpdated  = { ticketId: uuid; version: number; status: TicketStatus; event: TicketEventType }
```
`displayName` is already formatted according to `display.nameFormat`, so the branch channel is safe to be public.

**Client rules**
1. On `ticket.updated` or `queue.updated` → invalidate the relevant TanStack Query keys, which refetches through the API. Ignore events whose `version` ≤ the cached version.
2. On `counter.updated` with a new `nowServing` → the display plays the chime and speech.
3. **Fallback**: poll every 20 s while the channel is not `SUBSCRIBED`; always refetch on `visibilitychange` → visible and on network `online`.
4. The ticket page also listens to `called` via web push, for when the app is in the background.

---

## 10. Background jobs (pg-boss)

| Job | Trigger | Payload | Behaviour | Retry |
|---|---|---|---|---|
| `notify.evaluate` | after joins, calls, skips, defers, transfers | `{ serviceId }` | §7.13; singletonKey=serviceId, throttle 2 s | 3× |
| `notify.send` | created by evaluate or direct triggers | `{ notificationId }` | Dispatch through the channel adapter, update status | 3×, backoff 5 s/30 s/2 min |
| `notify.direct` | called / recalled / skipped / transferred / booking_confirmed / ended | `{ ticketId, trigger }` | Build payload from templates for each enabled channel → `notify.send` | 3× |
| `slots.reminder` | scheduled at booking | `{ ticketId }` | If still booked → notify `slot_reminder` | 2× |
| `skip.graceExpire` | scheduled at skip | `{ ticketId }` | skipped → no_show if past grace | 3× |
| `slots.generate` | cron `5 0 * * *` IST + on service create/update | `{ serviceId? }` | §7.12 for `bookingHorizonDays + 1` | 3× |
| `slots.sweepMissed` | cron `*/5 * * * *` | — | Booked tickets past `ends_at + lateGrace` with policy `expire` → expired | — |
| `day.close` | cron `*/15 * * * *` | — | §7.14 | — |
| `stats.rollup` | cron `7 * * * *` | — | §7.15 | — |
| `push.prune` | when web push returns 404/410 | `{ subscriptionId }` | Delete the subscription | — |

Cron times are interpreted in the branch timezone by the handlers. pg-boss cron runs in UTC, so handlers check the local time of each branch.

---

## 11. Notification system

### 11.1 Channel adapter

```ts
interface ChannelAdapter {
  channel: NotifChannel;
  provider: string;                       // 'web-push' | 'mock' | (P2) 'exotel' | 'twilio' | …
  send(n: { to: { userId?: string; phone?: string }; title: string; body: string; url: string; trigger: NotifTrigger; ticketId: string })
    : Promise<{ status: 'sent' | 'simulated' | 'failed'; providerRef?: string; error?: string }>;
}
```
Registry: `web_push` → `WebPushAdapter`. `sms`, `voice` and `whatsapp` → `MockAdapter` in Phase 1: it writes the notification as `simulated` and logs it, and the dev inbox shows it. Provider selection uses the env vars `NOTIFY_SMS_PROVIDER`, `NOTIFY_VOICE_PROVIDER` and `NOTIFY_WHATSAPP_PROVIDER` (default `mock`).

`in_app` is not sent by the worker. It is the realtime `ticket.updated` event plus UI. It is still recorded as a `notifications` row with status `sent` for audit.

### 11.2 Web push
- VAPID keys are in env. The frontend registers `/sw.js`, calls `pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })`, and POSTs the subscription.
- Payload: `{ title, body, url: '/ticket/?id={ticketId}', tag: 'ticket-{id}', renotify: true, requireInteraction: trigger === 'called' }`.
- The service worker shows the notification. On click it focuses or opens `url`.
- A user can have several subscriptions. Send to all of them. Responses 404 or 410 → prune.

### 11.3 Templates (`backend/src/notifications/templates.ts`)
Keyed by `trigger`, English strings with `{var}` placeholders, as in PRD §9. Variables: `token, branch, service, counter, position, eta, time, mins`. SMS is capped at 160 characters. Voice uses the text-to-speech form, where tokens are spoken letter by letter (`A 0 4 2`).

### 11.4 Dev inbox
`/dev/inbox` in the web app polls `/v1/dev/inbox` and shows phone-style cards ("📞 Voice call to +91•••3210: 'Token A 0 4 2…'"). It's used in the demo to show channels that have no provider yet.

### 11.5 IVR confirmation — Phase 2 draft (not built)
- When `approaching.channels` includes `voice`, the provider places a call that plays: *"Hello {name}, this is Qless for {branch}. Your token {token} will be called in about {eta} minutes. Press 1 if you are at the centre. Press 2 if you need more time. Press 3 to cancel."*
- Webhook `POST /v1/webhooks/voice/:provider` (signature verified) → `{ notificationId, digit }`:
  - `1` → `tickets.confirmed_at = now()` (new column) and a ✓ shown to minions
  - `2` → defer by `userDefer.positions` (does not count towards `maxDefers`; configurable)
  - `3` → cancel
  - no input or no answer → retry once after 2 min; then flag the ticket as "unconfirmed" for the minion
- The exact semantics and provider (Exotel, Twilio, Plivo or other) are **still to be decided**. See PROJECT.md D1 and D2.

---

## 12. Auth, roles and security

### 12.1 Authentication
- Supabase Auth, **phone + SMS OTP**. The web app uses `supabase.auth.signInWithOtp({ phone })` then `verifyOtp({ phone, token, type: 'sms' })`.
- Phone input: users type 10 digits; the client normalises to `+91XXXXXXXXXX` (shared `normalizeIndianPhone`, also used by the API for staff phones).
- **Local and demo**: `backend/supabase/config.toml` → `[auth.sms.test_otp]` maps demo numbers to fixed codes, so no SMS is needed. Cloud demo: configure test phone numbers in the Supabase dashboard, or a Twilio Verify trial. Production needs DLT-registered templates through an Indian SMS provider.
- API verification: `jose.jwtVerify(token, createRemoteJWKSet(SUPABASE_JWKS_URL), { issuer: `${SUPABASE_URL}/auth/v1`, audience: 'authenticated' })`. If the project still uses the legacy HS256 secret, verify with `SUPABASE_JWT_SECRET`. Claims used: `sub` (user ID) and `phone`.
- Lazy user provisioning: `authMiddleware` upserts `users(id, phone)` on first sight (cached in memory for 5 min).

### 12.2 Authorisation
- `requireUser` → `c.var.user`.
- `requireStaff({ role?: 'admin', permission?: keyof MinionPermissions })` resolves the staff membership (by `X-Branch-Id` or the single membership) with `status='active'` → `c.var.staff`, `c.var.branchId`. Admin passes every permission check.
- **Every query in staff and admin routes is scoped by `branchId`.** Repository functions take `branchId` as a required argument, so it can't be forgotten.
- Ticket ownership: user ticket routes require `ticket.user_id = c.var.user.id`, else `404` (no existence leak).

### 12.3 Abuse controls
- Ticket creation: 5 requests/min per user and 30 requests/min per IP (in-memory token bucket; single API instance in Phase 1).
- Recall: 1 per 20 s per ticket. Simulate: dev only.
- Supabase Auth's built-in OTP rate limits.
- Geofence and limits as configured (§7.6).
- Phase 2: branch verification, and rotating-QR presence proof.

### 12.4 Privacy
- Full phone number: admin only. Minions see `phoneLast4`. Users see only their own data.
- Display and public endpoints show names only in `display.nameFormat`.
- Realtime has no personal data (§9).
- Location: only `geo_distance_m` and `geo_verified` are stored. **Raw coordinates are never stored.**

### 12.5 Transport and misc
- CORS allowlist: `WEB_ORIGIN` (comma-separated exact origins: the custom domain + `https://<project>.pages.dev`) plus `WEB_ORIGIN_PATTERN` (regex for Pages preview deployments, e.g. `^https://[a-z0-9-]+\.qless-web\.pages\.dev$`). HTTPS everywhere.
- Secrets live only in API env. The web app gets only the `NEXT_PUBLIC_*` publishable keys.
- Structured JSON logs (pino) with requestId, userId and branchId. No OTPs or full phone numbers in logs.

---

## 13. Frontend specification (`frontend`)

### 13.1 Principles
- **One Next.js app, four surfaces**, split by route groups with separate layouts. Each surface's bundle stays small (no admin code in user routes).
- **Static export, pure client of the API.** `next.config.ts` sets `output: 'export'`, `trailingSlash: true` and `images: { unoptimized: true }`. `next build` writes plain HTML/JS/CSS to `frontend/out`, which is deployed to **Cloudflare Pages**. Because there is no server at runtime, these are **not allowed**: Server Actions, route handlers (`app/api/*`), `middleware.ts`, `cookies()`/`headers()`, dynamic `fetch` in server components, ISR, `next/image` optimisation, and `redirects`/`rewrites`/`headers` in `next.config` (use Pages `public/_redirects` and `public/_headers` instead). Pages are client components (`'use client'`) under a static layout. All data comes from the Fly.io API at runtime.
- **No dynamic route segments** (`[slug]`, `[id]`). A static export can only pre-render known paths, and branches and tickets are created at runtime. IDs travel in the **query string** (`/ticket/?id=…`), read with `useSearchParams()` inside a `<Suspense>` boundary (required for static export). Short, pretty links for QR codes, SMS and push are kept by **Cloudflare Pages `_redirects`** (§13.2.1).
- **Mobile-first**; the admin is also usable on a laptop.
- **Mock-first development**: with `NEXT_PUBLIC_API_MOCKING=true`, MSW serves responses from `shared/fixtures`. Contract types come from `shared`.

### 13.2 Structure

```
frontend/
├─ public/
│  ├─ _redirects                         # Cloudflare Pages: pretty links → static pages (§13.2.1)
│  ├─ _headers                           # Cloudflare Pages: security + caching headers (§13.2.2)
│  ├─ sw.js  manifest.webmanifest  icons/  sounds/called.mp3
├─ src/
│  ├─ app/                               # every route is a static page; params via ?query
│  │  ├─ layout.tsx                      # html shell, fonts, Providers (QueryClient, Auth, Toaster)
│  │  ├─ page.tsx                        # /            landing: what is Qless + "enter branch code"
│  │  ├─ not-found.tsx                   # → out/404.html (served by Pages for unknown paths)
│  │  ├─ login/page.tsx                  # /login/?next=…        phone → OTP → name
│  │  ├─ (user)/
│  │  │  ├─ branch/page.tsx              # /branch/?s={slug}
│  │  │  ├─ service/page.tsx             # /service/?s={slug}&id={serviceId}   join / book
│  │  │  ├─ ticket/page.tsx              # /ticket/?id={ticketId}               live ticket
│  │  │  └─ me/page.tsx                  # /me/                                  my tickets + profile
│  │  ├─ minion/
│  │  │  ├─ page.tsx                     # /minion/                              guard → counter picker
│  │  │  └─ console/page.tsx             # /minion/console/?counter={counterId}
│  │  ├─ admin/
│  │  │  ├─ layout.tsx                   # sidebar shell, staff guard (role admin), client-side
│  │  │  ├─ onboarding/page.tsx          # /admin/onboarding/
│  │  │  ├─ page.tsx                     # /admin/                               live dashboard
│  │  │  ├─ services/page.tsx            # /admin/services/
│  │  │  ├─ services/new/page.tsx        # /admin/services/new/
│  │  │  ├─ services/edit/page.tsx       # /admin/services/edit/?id={serviceId}  (tabs)
│  │  │  ├─ services/slots/page.tsx      # /admin/services/slots/?id={serviceId}
│  │  │  ├─ counters/page.tsx
│  │  │  ├─ minions/page.tsx
│  │  │  ├─ insights/page.tsx
│  │  │  ├─ share/page.tsx               # QR codes, links, display link
│  │  │  └─ settings/page.tsx            # branch settings (incl. default geofence radius)
│  │  ├─ display/page.tsx                # /display/?s={slug}&services=a,b       TV board
│  │  └─ dev/inbox/page.tsx              # dev only (hidden unless NEXT_PUBLIC_DEV_TOOLS)
│  ├─ components/
│  │  ├─ ui/                             # shadcn primitives
│  │  ├─ common/  PhoneInput, OtpInput, StatusPill, Countdown, EmptyState, ErrorState, OfflineBanner, QrCode
│  │  ├─ user/    ServiceCard, JoinSheet, SlotPicker, HeatmapGrid, TicketHero, PositionMeter, CalledAlert, NotificationPrompt, RequirementsList
│  │  ├─ minion/  CurrentTicketCard, NextButton, ActionBar, UpNextList, ServicePicker, TransferDialog, CheckInSearch
│  │  ├─ admin/   ServiceConfigForm (tabs), ScheduleEditor, MapPicker, GeofenceRadiusField, LiveServiceTable, CounterGrid, MinionForm, SuggestionCard, InsightsCharts
│  │  └─ display/ NowServingGrid, UpNextColumn, AnnouncementTicker
│  ├─ lib/
│  │  ├─ routes.ts         # typed URL builders: routes.ticket(id) → '/ticket/?id=…', routes.pretty.ticket(id) → '/t/…'
│  │  ├─ useParam.ts       # useRequiredParam('id') → string | renders NotFound if missing (wraps useSearchParams)
│  │  ├─ api.ts            # createClient(contract, { baseUrl, getToken }) from shared; ApiError class
│  │  ├─ supabase.ts       # browser client (auth + realtime only)
│  │  ├─ auth.tsx          # AuthProvider, useSession(), requireAuth redirect helper
│  │  ├─ realtime.ts       # useBranchChannel(branchId), useTicketChannel(ticketId) → query invalidation + fallback poll
│  │  ├─ geo.ts            # getLocation({timeout: 10s, highAccuracy}) → LocationInput
│  │  ├─ push.ts           # registerSW, subscribePush, unsubscribe
│  │  ├─ speech.ts         # announce(tokenLabel, counterName) via speechSynthesis (en-IN voice if available)
│  │  ├─ errors.ts         # ErrorCode → user-friendly copy (+ details interpolation)
│  │  ├─ format.ts         # time in branch tz, durations, distance
│  │  └─ queryKeys.ts      # central TanStack Query keys
│  ├─ messages/en.ts       # all UI strings (i18n-ready)
│  └─ mocks/  browser.ts  handlers.ts (generated from contract + fixtures)
├─ next.config.ts           # output:'export', trailingSlash:true, images.unoptimized:true
└─ tailwind/postcss config
```

#### 13.2.1 Pretty links (`public/_redirects`)

**Shareable** URLs (printed QR codes, SMS, push notifications, invite text, display link) always use the short form. Pages redirects them (302) to the static page, so the browser ends up on the query-string URL that `useSearchParams` can read.

```
# public/_redirects  (Cloudflare Pages; first match wins; placeholders = one path segment)
/b/:slug/:serviceId   /service/?s=:slug&id=:serviceId   302
/b/:slug              /branch/?s=:slug                  302
/t/:ticketId          /ticket/?id=:ticketId             302
/d/:slug              /display/?s=:slug                 302
/m                    /minion/                          302
/a                    /admin/                           302
```

| Shareable link | Lands on | Used in |
|---|---|---|
| `{APP_URL}/b/{slug}` | `/branch/?s={slug}` | Branch QR code, links |
| `{APP_URL}/b/{slug}/{serviceId}` | `/service/?s={slug}&id={serviceId}` | Per-service QR code |
| `{APP_URL}/t/{ticketId}` | `/ticket/?id={ticketId}` | Push / SMS / voice-call links |
| `{APP_URL}/d/{slug}` | `/display/?s={slug}` | Display board link |
| `{APP_URL}/m` | `/minion/` | Minion invite text |

**In-app** navigation goes straight to the static URL through `lib/routes.ts`, with no redirect hop. Nobody writes URL strings by hand. `DisplayBoard.joinUrl` and notification payload URLs are built by the API in the pretty form.

#### 13.2.2 Headers (`public/_headers`)

```
/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: geolocation=(self), camera=(), microphone=()
  Content-Security-Policy: default-src 'self'; connect-src 'self' https://*.supabase.co wss://*.supabase.co https://<api-host>.fly.dev https://api.<domain>; img-src 'self' data: https://*.tile.openstreetmap.org; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'
/_next/static/*
  Cache-Control: public, max-age=31536000, immutable
/sw.js
  Cache-Control: no-cache
```
`<api-host>` and `<domain>` are filled in at M0. A wrong `connect-src` breaks every API call, so check this first if fetches fail after deployment.

### 13.3 Cross-cutting behaviour
- **Guards are client-side** (there's no middleware in a static export). A `<RequireAuth>` / `<RequireStaff>` wrapper waits for the Supabase session to load from localStorage and shows a skeleton until it does. The API remains the real security boundary.
- **Auth guard**: user pages that need auth (`/ticket/`, `/me/`, join and book actions) redirect to `/login/?next=<url-encoded current path+query>`. Browsing branch and service pages is public. Login asks for a name if `GET /v1/me` returns `name = null`.
- **Staff guard**: `/minion` and `/admin` call `GET /v1/staff/me`. `NOT_STAFF` → explainer screen. Admin with no branch → `/admin/onboarding`. Several memberships → branch switcher (stored in localStorage, sent as `X-Branch-Id`).
- **Query keys**: `['branch', slug]`, `['ticket', id]`, `['myTickets']`, `['slots', serviceId, date]`, `['heatmap', serviceId]`, `['console', counterId]`, `['admin','live']`, `['admin','services']`, `['admin','queue', serviceId]`, `['display', slug]`.
- **Realtime → invalidation map**: `queue.updated(serviceIds)` → `branch`, `console`, `admin.live`, `admin.queue(serviceIds)`, `display`, and the open `ticket` query. `ticket.updated` → `ticket(id)` and `myTickets`.
- **Errors**: `ApiError.code` is mapped through `lib/errors.ts` to friendly copy. `VALIDATION_FAILED` maps to form fields. `ACTIVE_TICKET_EXISTS` → "You're already in line — view ticket" button.
- **Offline**: `OfflineBanner` on `navigator.onLine === false`. Minion action buttons are disabled while offline or while a mutation is in flight.

### 13.4 Screen specs

**Branch page `/branch/?s={slug}`** (shared as `/b/{slug}`)
- Header: name, address (opens maps), open/closed today, announcement banner.
- Service cards: name, mode badge ("Walk-in" / "Book a slot" / both), waiting count, "~25 min", status. Tap → service page.
- States: loading skeleton · not found ("Check the QR code / link") · branch closed (show next opening).

**Service page `/service/?s={slug}&id={serviceId}`** (shared as `/b/{slug}/{serviceId}`)
- Description and requirements list.
- **Join queue** CTA (if mode allows and the service is open):
  1. Ensure auth → 2. if `requireAcknowledgement`, a checkbox gates the button → 3. if `presence.onJoin`, `getLocation()` with a spinner "Checking you're near {branch}…" and a client pre-check with `evaluateGeofence` → 4. `POST /tickets` → navigate to `routes.ticket(id)`.
  - Location denied: if the policy is block, show how to enable location (browser-specific tips) with a retry; otherwise continue (flagged).
- **Book a slot** CTA → `SlotPicker`: date chips (today … horizon), window list with remaining capacity and greyed-out full or past windows, and `HeatmapGrid` (when `showHeatmap`) highlighting the selected day's hours. Confirm sheet → `POST /tickets {type:'booking'}`.

**Ticket page `/ticket/?id={ticketId}`** (shared as `/t/{ticketId}`; the most important user screen)
- `TicketHero`: "Hi {name}", a large token, status pill, service and branch.
- By status:
  - `booked`: window time, check-in opens at …, a **Check in** button (enabled within the window; geofence flow if required), cancel.
  - `waiting`: **position** (#N) with a `PositionMeter`, people ahead, ETA, now serving; buttons **Push me back** (shows "back N places · K left") and **Leave queue**.
  - `called`: full-screen `CalledAlert` (pulsing colour, "Go to {counter}"). Plays `called.mp3` and `navigator.vibrate([300,100,300])` on transition. Needs one earlier user gesture to unlock audio; the "Turn on alerts" button doubles as the unlock.
  - `skipped`: countdown to `graceEndsAt`, an **I'm here** button → rejoin.
  - Terminal states: summary + "Back to {branch}".
- `NotificationPrompt` card when push isn't enabled (explains the iOS add-to-home-screen requirement).
- Subscribes to `ticket:{id}` and `branch:{branchId}`.

**Login `/login/`**: phone (10 digits, +91 fixed) → OTP (6 boxes, autofill `one-time-code`, resend after 30 s) → name (first time) → redirect.

**Minion counter picker `/minion`**: cards for allowed counters with status. Open → console. Shows "In use by {name}" if taken.

**Minion console `/minion/console/?counter={counterId}`**
- Top bar: counter name, a services chip list with waiting counts, a pause/close menu.
- `CurrentTicketCard`: huge token, name, service, "waiting 23 min", badges ("Location unverified", "Docs ✓", "Booked 10:00").
- `NextButton`: ≥ 30% of the viewport height, full width, label "NEXT" plus a sub-label for the next token. Sends `expectedCurrentTicketId`. Disabled while in flight. Haptic feedback on success. If the result is `stale`, the console refreshes silently.
- `ActionBar`: Skip, Recall, Transfer (if permitted) — each with a confirm only for Skip.
- `ServicePicker` ("Next from: All ▾") if `canChooseService` and the counter has more than one service.
- `UpNextList` (max 10): token, name, service, wait. Long-press → "Call now" if `canCallOutOfOrder`.
- `CheckInSearch` (if `canCheckIn`): search by token or last 4 digits → check in.
- Empty state: "No one waiting 🎉".
- Install prompt (PWA) on first visit.

**Admin onboarding**: step 1 name + type cards (Public service / Restaurant / Other, with a short description of the preset) → step 2 address + `MapPicker` (Leaflet, draggable pin, "use my location") + **`GeofenceRadiusField`** → step 3 operating hours (`ScheduleEditor`) → create → dashboard with a setup checklist.

**`GeofenceRadiusField`** (used in onboarding, branch settings and the service Presence tab): a number input in metres (50–50,000) plus a log-scale slider with quick chips (100 m · 250 m · 500 m · 1 km · 2 km · 5 km). The value is drawn live as a translucent **circle on the Leaflet map** around the branch pin, and the map auto-zooms to fit the circle. Helper text: *"People must be inside this circle to join (when presence checks are on). Indoor GPS can be off by 50–150 m; we allow for that."* In branch settings, changing the default shows a checkbox *"Also apply to all existing services"*, which sends `applyRadiusToAllServices`.

**Admin services `/admin/services/edit/?id={serviceId}`**: tabs matching the PRD §8 groups, each a section of `ServiceConfigForm` (react-hook-form + `zodResolver(ServiceConfig)`). The **Presence** tab has the three on/off toggles (join / booking / check-in), the `GeofenceRadiusField` (pre-filled from the branch default, with a "reset to branch default" link), and the location-unavailable policy. Unsaved-changes guard. Mode change shows or hides the Slots tab and the ratio field. Slots sub-page: a calendar list of windows with booked/capacity and inline edits for capacity and block.

**Admin live `/admin`**: `LiveServiceTable` (waiting, booked-not-arrived, now serving, avg wait, ETA, status toggle) · `CounterGrid` (status, minion, current, served) · totals · "Post announcement" · drill-down drawer with the service queue (remove ticket) · `SuggestionCard`s.

**Admin minions**: table (name, phone, status invited/active, counters, permissions) and an add/edit form. Copyable invite text: "Open {APP_URL}/m and log in with {phone}".

**Admin share**: QR codes for the branch and each service (SVG/PNG download, printable A4 poster with branch name and instructions), copy link, display board link (with service filter).

**Admin insights**: KPIs, a daily line chart, the heatmap, per-service and per-counter tables, suggestions. Charts use a lightweight library (e.g. Recharts).

**Display `/display/?s={slug}`** (shared as `/d/{slug}`): dark, high-contrast, 16:9. Left: `NowServingGrid` (counter → token + name, highlighted for 10 s after a call). Right: `UpNextColumn` per service + QR code to join. Bottom: `AnnouncementTicker`. A "Tap to enable sound" overlay on first load (browser autoplay policy). Voice uses `speechSynthesis` with an `en-IN` voice, repeated twice. Fullscreen button. Auto-reconnect.

### 13.5 Design system
- Tailwind theme tokens: `primary` (deep teal), status colours (waiting = blue, called = amber/pulsing, served = green, skipped = orange, ended = grey), always paired with an icon and label.
- Type: Inter (UI) with tabular numerals for tokens. Token font size: user hero 64 px, minion 96 px, display 120 px or more.
- Min tap target 48 px; minion targets 64 px or more.
- All copy lives in `messages/en.ts`.

### 13.6 PWA
- `manifest.webmanifest` (name Qless, start_url `/`, display `standalone`, theme colour).
- `sw.js`: push handler, notificationclick handler, and a minimal offline fallback page. No aggressive caching of API data.
- Minion pages call `navigator.wakeLock.request('screen')` when available.

---

## 14. Backend specification (`backend`)

### 14.1 Structure

```
backend/
├─ Dockerfile               # built from repo root (§15.3.2)
├─ fly.toml                 # Fly.io app config (§15.3.2)
├─ drizzle.config.ts
├─ drizzle/                 # SQL migrations (drizzle-kit output)
├─ src/
│  ├─ index.ts              # boots HTTP server (+ worker if RUN_WORKER=true)
│  ├─ worker.ts             # standalone worker entry (for later split via Fly [processes])
│  ├─ migrate.ts            # runs drizzle migrations + supabase/sql/rls.sql; Fly release_command
│  ├─ app.ts                # Hono app: middleware chain + route mounting
│  ├─ env.ts                # zod-validated process.env
│  ├─ db/
│  │  ├─ schema.ts          # Drizzle tables (source of truth)
│  │  ├─ client.ts          # postgres.js pool (DATABASE_URL), drizzle instance
│  │  └─ tx.ts              # withTx(fn) helper; effects collector
│  ├─ middleware/  requestId.ts  logger.ts  cors.ts  auth.ts  staff.ts  rateLimit.ts  errorHandler.ts
│  ├─ routes/               # thin: parse with contract schemas → call use-case → map DTO
│  │  ├─ public.ts  me.ts  tickets.ts  push.ts  staff.ts  minion.ts  dev.ts  webhooks.ts
│  │  └─ admin/  branch.ts  services.ts  slots.ts  counters.ts  minions.ts  live.ts  announcements.ts  insights.ts
│  ├─ usecases/             # business logic, transactional
│  │  ├─ tickets.ts         # join, book, cancel, defer, checkIn, rejoin
│  │  ├─ queue.ts           # openCounter, closeCounter, callNext, callSpecific, complete, skip, recall, restore, transfer
│  │  ├─ admin.ts           # branch/service/counter/minion CRUD with config merge
│  │  ├─ slots.ts           # generate, sweep
│  │  ├─ views.ts           # build TicketView / MinionConsole / AdminLive / DisplayBoard (read models)
│  │  └─ insights.ts
│  ├─ repo/                 # query helpers, always branch-scoped
│  ├─ realtime/publisher.ts # publish(topic, event, payload) via Supabase HTTP broadcast; no-op in tests
│  ├─ jobs/  boss.ts  registry.ts  handlers/*.ts
│  ├─ notifications/  dispatcher.ts  templates.ts  adapters/{webPush,mock}.ts
│  └─ lib/  errors.ts (AppError(code, details))  time.ts  phone.ts  ids.ts
└─ test/  unit/  integration/  helpers/(db reset, factories, auth token minting)
```

### 14.2 Request lifecycle
`requestId → logger → cors → errorHandler → (auth?) → (staff?) → rateLimit? → zod validate (contract) → use-case → DTO (validated against the response schema in dev/test) → JSON`.

### 14.3 Transactions and effects

```ts
// usecases return effects instead of performing side-effects inside the tx
type Effect =
  | { kind: 'publish'; topic: string; event: string; payload: unknown }
  | { kind: 'job'; name: JobName; data: unknown; options?: SendOptions };

export async function withTx<T>(fn: (tx: Tx, fx: Effect[]) => Promise<T>): Promise<T> {
  const fx: Effect[] = [];
  const result = await db.transaction(tx => fn(tx, fx));   // READ COMMITTED + explicit row locks
  await runEffects(fx);                                    // after commit; failures logged, not thrown
  return result;
}
```
- Lock order to avoid deadlocks: **counter → service_runtime (by service id asc) → tickets**.
- Retry the whole transaction once on serialization or deadlock errors (`40001`, `40P01`).
- pg-boss jobs can also be sent **inside** the transaction (pg-boss supports a custom `db` executor). Use this for `skip.graceExpire` and `slots.reminder` so that timers can't be lost.

### 14.4 Read models
`views.ts` builds DTOs with a small number of queries per view (e.g. `TicketView` = ticket + service + branch + waiting lane IDs for `projectOrder` + open counter count). Phase 1 has no caching. An optional 1 s in-memory cache per `(serviceId, version)` for the public branch view can be added if load requires it.

### 14.5 Worker
- `boss.start()`, register handlers from `jobs/registry.ts`, schedule crons on boot (idempotent).
- In Phase 1 the worker runs in the same process when `RUN_WORKER=true`. Graceful shutdown on SIGTERM: stop accepting HTTP, `boss.stop({ graceful: true })`.

### 14.6 Logging and health
- pino JSON logs. `/v1/health` checks a DB `select 1` and the pg-boss heartbeat.

---

## 15. Environments, configuration and deployment

### 15.1 Environment variables

`frontend` (`.env.local` locally; **Cloudflare Pages → Settings → Environment variables** for Production and Preview). Because the site is a static export, these are **baked in at build time**: changing one needs a redeploy. Never put secrets here.
| Var | Example |
|---|---|
| `NEXT_PUBLIC_APP_URL` | `https://qless.example.com` (or `https://qless-web.pages.dev`) |
| `NEXT_PUBLIC_API_URL` | `https://qless-api.fly.dev` (or `https://api.qless.example.com`) |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://xyz.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | (anon/publishable key) |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | … |
| `NEXT_PUBLIC_API_MOCKING` | `false` |
| `NEXT_PUBLIC_DEV_TOOLS` | `true` in demo (shows dev inbox and simulate buttons) |

`backend` (`.env` locally; **`fly secrets set …`** for secrets, `[env]` in `fly.toml` for non-secrets)
| Var | Notes |
|---|---|
| `PORT` | `8787` (matches `internal_port` in `fly.toml`) |
| `DATABASE_URL` | Supabase **transaction pooler** (port 6543) for app queries; set `prepare: false` in postgres.js |
| `DATABASE_DIRECT_URL` | Supabase **session pooler** (port 5432 on the pooler host, IPv4) for pg-boss and migrations. The direct DB host is IPv6-only unless you buy the IPv4 add-on. Fly machines do have outbound IPv6, so either works. |
| `SUPABASE_URL` | |
| `SUPABASE_SECRET_KEY` | service-role/secret key, used **only** for Realtime broadcast |
| `SUPABASE_JWKS_URL` | `${SUPABASE_URL}/auth/v1/.well-known/jwks.json` |
| `SUPABASE_JWT_SECRET` | optional legacy fallback |
| `WEB_ORIGIN` | CORS allowlist, comma-separated: `https://qless.example.com,https://qless-web.pages.dev` |
| `WEB_ORIGIN_PATTERN` | Regex for Pages preview URLs: `^https://[a-z0-9-]+\.qless-web\.pages\.dev$` |
| `APP_URL` | Same as the web's `NEXT_PUBLIC_APP_URL`. Used to build pretty links (`/t/{id}`, `/b/{slug}`) in notifications and the display board. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | `mailto:` address of the team |
| `NOTIFY_SMS_PROVIDER`, `NOTIFY_VOICE_PROVIDER`, `NOTIFY_WHATSAPP_PROVIDER` | `mock` |
| `RUN_WORKER` | `true` |
| `DEV_ROUTES_ENABLED` | `true` for the demo, `false` in prod |
| `LOG_LEVEL` | `info` |

### 15.2 Local development
```bash
pnpm i
cd backend && supabase start        # run from backend/; prints local URL, keys; Studio at :54323
cd ..                               # back to the repo root
cp backend/.env.example backend/.env && cp .env.example frontend/.env.local   # fill from supabase start output
pnpm db:migrate                     # drizzle-kit migrate (DATABASE_DIRECT_URL) + psql -f backend/supabase/sql/rls.sql
pnpm seed                           # demo branch, staff with test phones, 4 weeks history
pnpm dev                            # turbo: web :3000, api :8787 (+worker)
pnpm --filter @qless/shared test --watch
```
Test OTP numbers (local `config.toml`, mirrored in the cloud dashboard):
`+919000000001` → admin, `+919000000002` → minion 1, `+919000000003` → minion 2, `+919000000010..19` → users. OTP `123456`.

### 15.3 Deployment

| Piece | Where | How |
|---|---|---|
| Frontend | **Cloudflare Pages** (static) | Build `frontend` → upload `frontend/out` |
| Backend (API + worker) | **Fly.io**, app `qless-api`, region `bom` | Docker image from `backend/Dockerfile` |
| DB / Auth / Realtime | **Supabase** cloud, `ap-south-1` (Mumbai) | Migrations from CI or locally |

Fly's `bom` region and Supabase's `ap-south-1` are both in Mumbai, so API ↔ DB latency stays at a few milliseconds.

#### 15.3.1 Frontend → Cloudflare Pages
- **Pages project** `qless-web`, connected to the GitHub repo (Git integration) or deployed from CI with Wrangler:
  - Framework preset: *None* (static export, not the Next.js-on-Workers preset)
  - Root directory: `/` (monorepo root)
  - Build command: `pnpm install --frozen-lockfile && pnpm --filter web build`
  - Build output directory: `frontend/out`
  - Environment variables: `NODE_VERSION=22`, `PNPM_VERSION=9`, plus every `NEXT_PUBLIC_*` in §15.1, separately for **Production** and **Preview**
- CI alternative: `pnpm --filter web build && npx wrangler pages deploy frontend/out --project-name qless-web --branch $BRANCH`.
- `out/` contains `_redirects`, `_headers`, `404.html`, `sw.js` and `manifest.webmanifest` copied from `public/`.
- Every PR gets a preview URL `https://<hash>.qless-web.pages.dev`, which is allowed by the API through `WEB_ORIGIN_PATTERN`. Previews point at the **same staging API** (`NEXT_PUBLIC_API_URL` in Preview env).
- Custom domain (optional): `qless.example.com` → Pages. Add it to `WEB_ORIGIN`.
- **Build-time guard:** `next build` fails if any page uses a dynamic segment or server-only API. CI also runs `test -f frontend/out/ticket/index.html && test -f frontend/out/_redirects`.

#### 15.3.2 Backend → Fly.io
`backend/Dockerfile` is multi-stage and built **from the monorepo root** so it can reach `shared`:
```dockerfile
FROM node:22-slim AS build
RUN corepack enable
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json turbo.json ./
COPY shared/package.json shared/
COPY backend/package.json backend/
RUN pnpm install --frozen-lockfile --filter backend...
COPY shared shared
COPY backend backend
RUN pnpm --filter backend... build && pnpm deploy --filter backend --prod /out

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /out .
EXPOSE 8787
CMD ["node", "dist/index.js"]
```

`backend/fly.toml`:
```toml
app = "qless-api"
primary_region = "bom"

[build]
  dockerfile = "Dockerfile"

[env]
  PORT = "8787"
  RUN_WORKER = "true"
  NODE_ENV = "production"
  LOG_LEVEL = "info"

[deploy]
  release_command = "node dist/migrate.js"   # drizzle migrate + rls.sql against DATABASE_DIRECT_URL

[http_service]
  internal_port = 8787
  force_https = true
  auto_stop_machines = "off"      # the worker (timers, crons, notifications) must never sleep
  auto_start_machines = true
  min_machines_running = 1

  [[http_service.checks]]
    grace_period = "15s"
    interval = "15s"
    timeout = "5s"
    method = "GET"
    path = "/v1/health"

[[vm]]
  size = "shared-cpu-1x"
  memory = "512mb"
```

First-time setup:
```bash
fly apps create qless-api
fly secrets set -a qless-api \
  DATABASE_URL=… DATABASE_DIRECT_URL=… SUPABASE_URL=… SUPABASE_SECRET_KEY=… SUPABASE_JWKS_URL=… \
  VAPID_PUBLIC_KEY=… VAPID_PRIVATE_KEY=… VAPID_SUBJECT=mailto:… \
  WEB_ORIGIN=… WEB_ORIGIN_PATTERN=… APP_URL=… DEV_ROUTES_ENABLED=true
# deploy from the repo root so the Docker build context includes shared/
fly deploy . --config backend/fly.toml --dockerfile backend/Dockerfile --remote-only
fly scale count 1 -a qless-api     # Phase 1: exactly one machine (in-memory rate limiter; one worker)
```
- **Phase 1: one machine** runs both HTTP and the worker. pg-boss is safe with several instances, but the in-memory rate limiter and caches assume one. To scale later, split with Fly `[processes]` (`app = "node dist/index.js"` with `RUN_WORKER=false`, `worker = "node dist/worker.js"`) and move rate limiting into Postgres.
- Default URL is `https://qless-api.fly.dev`. Optional custom domain `api.qless.example.com` via `fly certs add`.
- Graceful shutdown on SIGTERM (Fly sends it on deploy): stop HTTP, `boss.stop({ graceful: true })`, close the DB pool. `kill_timeout` defaults to 5 s; set `kill_timeout = 30` if jobs run longer.
- Logs: `fly logs -a qless-api`.

#### 15.3.3 Database → Supabase
- Region `ap-south-1`. Migrations run as Fly's `release_command` on each deploy, or manually with `pnpm db:migrate` against `DATABASE_DIRECT_URL`.
- Auth → Phone provider enabled. Test phone numbers are configured for the demo (§15.2).
- Realtime: Broadcast enabled (it is by default). Allow the Pages origin(s) in Auth → URL configuration.

#### 15.3.4 CI/CD (GitHub Actions)
| Workflow | Trigger | Steps |
|---|---|---|
| `ci.yml` | PR | `pnpm i` → `lint` → `typecheck` → `test` (Postgres service container) → `web build` (catches static-export violations) |
| `deploy-api.yml` | push to `main` touching `backend/**` or `shared/**` | `superfly/flyctl-actions/setup-flyctl` → `flyctl deploy . --config backend/fly.toml --dockerfile backend/Dockerfile --remote-only` with secret `FLY_API_TOKEN` |
| `deploy-web.yml` | push to `main` touching `frontend/**` or `shared/**` (skip if using Pages Git integration) | build → `wrangler pages deploy frontend/out --project-name qless-web` with `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` |

**Deploy order** when the contract changes: deploy the API first (it stays backward compatible for one release), then the web app.

---

## 16. Testing strategy

| Layer | Tool | What |
|---|---|---|
| Domain (shared) | Vitest | `chooseLane`/`advanceCycle`/`projectOrder` (ratios 2:1, 1:0, 0:1, empty lanes), `keyAfterN`/`keyBehindBy` edge cases, `evaluateGeofence` (inside, edge with accuracy, outside, unavailable × policies), `generateWindows` (multi-range, partial trailing), `assertTransition` full matrix, `eta`, `normalizeIndianPhone`, config merge and presets validate |
| API integration | Vitest + real Postgres (local Supabase or a service container) | Each endpoint's happy path plus key errors. **Concurrency tests**: 2 counters × 50 parallel `next` calls → no ticket called twice; 30 parallel bookings for capacity 20 → exactly 20 succeed; 5 parallel joins by the same user → 1 succeeds |
| Contract | Vitest | Every `contract` key is implemented; responses parse with the response schemas; MSW fixtures parse with the schemas |
| E2E | Playwright | (1) user joins → minion Next ×N → user page shows called; (2) booking → check-in → served; (3) skip with grace → rejoin; (4) admin creates a service → it appears on the branch page. Geolocation is mocked through the Playwright context. |
| Manual demo | Checklist | PRD §13 script on real phones |

---

## 17. Parallel workstreams, milestones and definition of done

### 17.1 Milestone 0 — Contract freeze (everyone, first block of time)
Deliverables (merged to `main` before anyone splits off):
1. Monorepo scaffold (pnpm, turbo, tsconfig, eslint/prettier, CI skeleton).
2. `shared`: enums, config schemas + presets, all DTO schemas, `contract.ts`, `errors.ts`, `realtime.ts`, **fixtures for every response**, and the domain function **signatures** (with an implementation where trivial).
3. Drizzle `schema.ts` reviewed against §5.
4. A Supabase project (cloud) plus local `config.toml` with test OTPs.
5. Web: MSW wired to fixtures, so screens can be built on day one.

After M0, **changes to `shared` need a PR reviewed by one FE and one BE person.**

### 17.2 Workstreams

| WS | Owner | Scope | Depends on |
|---|---|---|---|
| **BE-1 Foundation & user flows** | Backend A | env, db client, migrations, auth middleware, `/me`, public endpoints, join/book/cancel/defer/check-in/rejoin, views (TicketView, BranchPublic), realtime publisher | M0 |
| **BE-2 Queue engine & minion** | Backend B (or A) | staff/me linking, counters open/close, callNext/complete/skip/recall/restore/transfer/callSpecific, MinionConsole, DisplayBoard, concurrency tests | BE-1 db + auth |
| **BE-3 Admin, jobs, notifications** | Backend B | admin CRUD with config merge, slots generate/sweep, pg-boss setup, notify evaluate/send, web push, mock adapter, dev inbox/simulate, day close, stats, insights and suggestions, seed script | BE-1 |
| **FE-1 User app** | Frontend A | login, branch, service (join/book/slots/heatmap), ticket page (all states), push opt-in + sw.js, my tickets | M0 (mocks) |
| **FE-2 Minion + display** | Frontend B | staff guard, counter picker, console, check-in search, display board + speech, PWA manifest | M0 (mocks) |
| **FE-3 Admin** | Frontend B (or A) | onboarding + map, services config form (all tabs), slots page, counters, minions, live dashboard, announcements, share/QR, insights, settings | M0 (mocks) |
| **Domain** | Whoever is free first | implement and test `shared/domain` | M0 |

With two people, one takes BE-1 → BE-2 → BE-3 and the other takes FE-1 → FE-2 → FE-3, both against the same contract.

### 17.3 Integration checkpoints
| CP | Goal | Exit criteria |
|---|---|---|
| **C1 Core loop** | Real user joins; real minion presses Next; user sees "called" live | E2E test 1 passes against the real API and DB |
| **C2 Slots & alerts** | Booking → check-in → hybrid ratio; approaching + called web push received on a phone | E2E 2 passes; a push arrives on Android Chrome |
| **C3 Admin drives behaviour** | Changing config in the admin UI changes behaviour (geofence radius, no-show policy, ratio) | Manual checklist |
| **C4 Demo ready** | Seeded cloud environment, display board, simulate, dev inbox, insights suggestion | PRD §13 script runs end to end twice without errors |

### 17.4 Definition of done (per feature)
- The contract schema is used on both sides; there are no `any` types at the boundary.
- Error states are handled in the UI with copy from `messages/en.ts`.
- Unit or integration tests exist for the business rules involved.
- Realtime invalidation is wired.
- Works on a 360 px wide screen.
- Every state change writes a `ticket_events` row.

---

## 18. Seed and demo data (`pnpm seed`)

- **Users**: an admin (`+919000000001`, "Meena"), minions (`…002` "Suresh", `…003` "Kiran"), and 10 test users.
- **Branch**: "Citizen Service Centre — Demo" (`csc-demo`), type `public_service`, Bengaluru coordinates (configurable by `SEED_LAT`/`SEED_LNG` so the demo venue sits inside the geofence), hours Mon–Sat 09:30–17:30.
- **Services**:
  - `A` *Aadhaar – New Enrolment*: `slots`, 30-min windows, capacity 6, avg 15 min.
  - `U` *Aadhaar – Update (Name/Address/DOB)*: `hybrid` 2:1, 60-min windows, capacity 12, avg 8 min, grace no-show policy 10 min.
  - `G` *General Enquiry*: `walk_in`, avg 4 min, push-back no-show policy.
- **Counters**: 1 & 2 → A, U · 3 → U, G · 4 → G. Minion Suresh → counters 1–2, Kiran → 3–4.
- **History**: 28 days of synthetic `tickets` + `ticket_events` with realistic hourly curves (morning peak 10–12, post-lunch peak 14–15, Monday heavier). Stats are rolled up so the heatmap and the insights suggestion work immediately. Service U is seeded with an actual average of about 11 min against the configured 8, so a suggestion appears.
- **Restaurant sample** (optional flag `--with-restaurant`): "Demo Bistro", a `restaurant` preset with "Table Waitlist", to show presets.
