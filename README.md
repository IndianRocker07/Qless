# Qless — frontend demo

A warm, minimal frontend for **Qless**, the queue & appointment product described in
[PROJECT.md](./PROJECT.md), [PRD.md](./PRD.md) and [SPEC.md](./SPEC.md).

This build covers the two phone-first surfaces:

- **User** — browse a branch, join a walk-in queue or book a slot, follow a live ticket,
  check in, defer, leave, get called and rejoin after a skip.
- **Minion** — open a counter, press NEXT, skip, recall, transfer, check in bookings and
  pause/close the counter.

Everything runs in the browser against a typed in-memory mock database. There is no API,
Supabase, SMS or real push in this build.

---

## Run it

```bash
npm install
npm run dev
```

Then open **http://localhost:3000**.

The repo uses npm workspaces. `pnpm`/corepack are not required.

Production check:

```bash
npm run build
npm start
```

---

## Demo accounts

OTP is simulated. Any six digits are accepted; the screen shows the demo code **123456**.

| Role | Phone | Name |
|---|---|---|
| Visitor | `9000000001` | Ravi Kumar |
| Minion | `9876543210` | Suresh Babu |

Both are one-tap buttons on `/login`.

**Sessions are per tab** (`sessionStorage`), while the mock database is shared through
`localStorage`. That means one browser can run the visitor and the minion side by side.

---

## 5-minute walkthrough

1. **Visitor tab** — `/login` → *Visitor · Ravi* → the demo branch.
2. Open **Aadhaar – Update** → **Join the queue** → tick the documents → *Use demo location*
   → join. Note the token, position and ETA.
3. **Second tab** — `/minion` → *Minion · Suresh* → *Continue at this counter*.
   The current ticket is `U-041`.
4. Press **NEXT**. Watch the visitor tab update live: position drops and the now-serving
   token changes.
5. Try **Skip** on the current person, then use **Check in** with `U-046` or `0016`.
6. Back on the visitor tab, **Push me back** or **Leave queue**.
7. **Book a slot** on PAN Correction, then **check in** when the window is open.
8. **My tickets** (`/me`) shows active tickets and history.
9. The floating **flask button** opens demo controls: *Simulate a crowd*, *Reset demo data*.

For a called-alert demo, let the minion call a ticket that belongs to the signed-in visitor
(the PAN booking is a quick way), or keep pressing NEXT.

---

## Routes

| Route | Surface |
|---|---|
| `/` | Landing + branch code |
| `/login` | Phone → OTP → name (simulated) |
| `/b/[slug]` | Branch services (`/b/demo`) |
| `/b/[slug]/s/[serviceId]` | Service, docs, join & slot booking |
| `/t/[ticketId]` | Live ticket |
| `/me` | My tickets and profile |
| `/minion` | Counter picker |
| `/minion/counter/[counterId]` | Minion console |

---

## What is mocked

- **Database** — branch, services, counters, minion, tickets, slot windows, demand heatmap.
  Seeded with a live-looking queue and one month of shape for the heatmap.
- **Domain logic** — token sequencing, lane interleaving (booked : walk-in ratio), positions,
  ETAs, check-in windows, grace-period timers, defer, transfer, skip, recall, pause/close.
- **Auth** — simulated OTP, per-tab session, localStorage profiles.
- **Realtime** — every mutation writes `localStorage` and broadcasts on `BroadcastChannel`.
  TanStack Query invalidates automatically, so two tabs stay in sync. A 4–5 second poll is the
  fallback.
- **Location** — real browser geolocation with a demo “inside 500 m” override, so the flow can
  be demoed without GPS.
- **Sound** — Web Audio chime + vibration when a ticket is called (after one user gesture).

The single seam for a future backend is `apps/web/src/lib/api.ts`.

---

## Deliberately out of scope

- Admin surface, onboarding, insights, QR/share and the display board.
- Real API, Supabase, database, OTP/SMS/voice, web push and service worker.
- Restaurants, priority lanes, Hindi, payments.

---

## Structure

```
apps/web/src/
├─ app/                     routes (user + minion)
├─ components/
│  ├─ ui/                   shadcn-style primitives
│  ├─ common/               logo, status pill, states, demo panel
│  ├─ user/                 heatmap
│  └─ minion/               (console composes inline)
└─ lib/
   ├─ types.ts              domain + view types
   ├─ mock/seed.ts          seed data
   ├─ mock/store.ts         mock database, queue logic, realtime
   ├─ api.ts                async client seam (simulated latency)
   ├─ auth.tsx              per-tab session + profiles
   ├─ geo.ts, sound.ts      browser helpers
   └─ format.ts             IST time, durations, labels
```

Design tokens live in `src/app/globals.css` (Tailwind 4 `@theme`): cream canvas, coral primary,
teal support, Fraunces display type + Inter UI, status colour always paired with an icon and label.
