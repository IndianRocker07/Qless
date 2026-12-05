# Qless — Product Requirements Document

**Version:** 1.0 (Phase 1 / hackathon)  ·  **Date:** 2026-12-05  ·  **Related:** [PROJECT.md](./PROJECT.md), [SPEC.md](./SPEC.md)

Priority key: **P0** must ship for the demo · **P1** ship if time allows (stretch) · **P2** Phase 2, noted and not built now.

---

## 1. Problem statement

**Public service centres (India).** Citizens visiting Aadhaar, passport, RTO, municipal or bank centres stand in physical lines for hours with no visibility into wait times. Many arrive at the busiest time because they have no data about demand. Staff spend effort managing the crowd. Existing appointment systems are rigid: they book a fixed time and still leave a crowd at the door.

**Restaurants.** Waiting at the door is the same problem with shorter timescales, and walk-in fairness matters more.

**Qless** turns any branch into a remotely joinable, self-updating queue. The branch head controls how strict, open or automated it is.

## 2. Goals

| # | Goal | Measured by |
|---|---|---|
| G1 | A user can get into a queue in **under 60 seconds** from scanning the QR code (including OTP) | Time from landing to ticket created |
| G2 | Users **don't need to wait physically** until they are close to their turn | % of users served who received an approaching alert |
| G3 | A Minion can operate the queue with **one tap per person** | Taps per served ticket ≈ 1 |
| G4 | An Admin can set up a working branch in **under 10 minutes** | Onboarding to first ticket |
| G5 | **Spam-resistant**: no remote queue flooding | Geofence rejections, active-ticket limit hits |
| G6 | Works for public services **and** restaurants through configuration, not code forks | Both presets demoable |

## 3. Non-goals (Phase 1)

- Native mobile apps. The product is web and PWA only.
- Payments, deposits, billing or pricing.
- Real SMS or voice provider integration and IVR. The interface and a mock exist; real providers are Phase 2.
- Priority lanes, tickets for people without smartphones, restaurant table matching. All Phase 2 and noted.
- Multi-branch organisations and chains. One admin owns one branch.
- Hindi and regional languages. English only, but strings are kept i18n-ready.
- Integration with government systems (UIDAI and others).

## 4. Personas

**Ravi — the citizen (User).** 34, needs an Aadhaar address update. Uses an Android phone with WhatsApp and UPI. Hates losing a workday. Wants to know when to leave home and to not lose his place if he steps out for tea.

**Meena — the branch head (Admin).** Runs a citizen service centre with 4 counters and 3 services. Wants the crowd under control, fewer arguments at the door, and numbers she can show her superiors. Comfortable with a laptop, not technical.

**Suresh — the guard or peon (Minion).** Stands at the door or sits at a counter. Has a basic Android phone. Must be able to use the app with no training: a big button, big text, nothing to configure.

**Arjun — the restaurant host (future Minion and Admin).** Weekend rush of 40-minute waits. Only wants people who are actually nearby in the line.

## 5. Branch types and presets

When creating a branch, the Admin picks a type. The type only **pre-fills defaults**; every setting stays editable per branch and per service.

| Setting | `public_service` preset | `restaurant` preset |
|---|---|---|
| Default service mode | `hybrid` (slots + walk-ins) | `walk_in` |
| Geofence on walk-in join | On, 500 m | On, 1000 m |
| Geofence on slot booking | **Off** (book from home) | n/a |
| Geofence on check-in | On, 500 m | n/a |
| If location denied or unavailable | Block | Block |
| Booked : walk-in ratio | 2 : 1 | n/a |
| Avg service time | 10 min | 45 min (table turn) |
| Approaching alert | 3 people ahead | 10 min ahead |
| No-show policy | Grace 10 min | Push back 2 places, max 1 skip |
| User defer | 1×, 3 places | 1×, 2 places |
| Document checklist | Enabled (empty, admin fills it) | Off |
| Demand heatmap shown to users | On | On |
| Active tickets per user | 1 per branch | 1 per branch |

## 6. User journeys

### 6.1 User (citizen or customer)

**U1 — Join a walk-in queue (P0)**
1. Scans the QR code at the gate, or opens a shared link → **Branch page**: name, address, open/closed, list of services with *waiting count* and *estimated wait*, and any announcement banner.
2. Taps a service → **Service page**: description, document checklist ("Bring: Aadhaar card, address proof"), live waiting and ETA, and actions available for this mode.
3. Taps **Join queue** → if not logged in: **phone number → OTP → name** (name asked only the first time).
4. If the admin requires an acknowledgement, a checkbox appears: *"I have the documents listed above"*.
5. If a geofence is required: the browser asks for location → the server verifies it.
   - Inside radius → continue.
   - Outside → "You need to be within {radius} of {branch}. You're about 2.4 km away." ({radius} is whatever the admin set.)
   - Denied or unavailable → **blocked** or **allowed but flagged as unverified**, depending on the admin's setting.
6. Ticket created → **Ticket page**: *"Hi Ravi — Token A-042"*, position (#7), ETA (~35 min), status, and buttons **Push me back** and **Leave queue**. The user is prompted to **turn on notifications** and to **add to home screen**.

**U2 — Book a slot from home (P0)**
1. Branch → service (mode `slots` or `hybrid`) → **Book a slot**.
2. Picks a date (within the booking horizon) → sees **slot windows** (e.g. 10:00–11:00) with remaining capacity, plus a **demand heatmap** (busy hours by weekday from history) as guidance only.
3. Login (if needed) → picks a window → confirms → **Booked ticket**: token, window, check-in instructions, and an optional reminder before the window.
4. No geofence by default for booking. The admin can turn it on.

**U3 — Check in for a booking (P0)**
1. On arrival (from `early check-in` minutes before the window start until `late grace` minutes after the window end), the user opens the ticket → **I've arrived — check in**.
2. Geofence check, if enabled for check-in → the ticket moves to `waiting` in the **booked lane**.
3. Late arrival past the grace: depending on admin setting, the ticket **expires** or **converts to a walk-in** at the back of the walk-in lane.
4. A Minion can also check a booked user in at the door, if the admin allows it.

**U4 — Waiting and getting called (P0)**
- The ticket page updates live: position, ETA, "now serving" for the service.
- **Approaching alert** (when ≤ N people or ≤ N minutes ahead): web push + in-app banner. *"You're 3rd in line at {branch}. Please head to the waiting area."* Fired once, and again after a defer.
- **Called**: full-screen in-app alert with sound and vibration + web push: *"Token A-042 — go to Counter 3 now."*
- **Served**: thank-you screen. A rating is P2.

**U5 — Defer or cancel (P0)**
- **Push me back**: moves the user back N places (admin setting), up to M times. The confirmation screen shows the new position.
- **Leave queue**: confirms, then cancels. The place is freed immediately.

**U6 — Skipped (P0)**
- If the Minion marks the user as not present:
  - **Grace policy**: the ticket page shows *"You were called but not present. Tap 'I'm here' within 08:42 to get back in line."* Tapping puts them back after the next N people. When the timer runs out → no-show.
  - **Push-back policy**: automatically moved back N places, with a message explaining why. After the max number of skips → no-show.
  - **Remove policy**: no-show immediately.

**U7 — Transferred (P0)**
- If the Minion transfers the ticket to another service, the user sees *"Moved to Aadhaar – Biometric Update. Your place is kept."* The token label stays the same.

**U8 — My tickets (P1)**
- A list of active and recent tickets across branches.

### 6.2 Minion

**M1 — Log in and open a counter (P0)**
1. Opens `/minion` (the admin shares the link, and it can be installed as a PWA) → phone OTP.
2. The phone number must have been added by an Admin. Otherwise: *"This number isn't registered with any branch. Ask your branch admin to add you."*
3. Picks a counter from those the admin assigned → **Open counter**.

**M2 — Operate the queue (P0)**
- **Console**: a large **current ticket** card (token, name, service, waiting time, flags such as "location unverified") and an **Up next** list of 5–10.
- **NEXT** (huge button): completes the current ticket and calls the next. If nobody is current, it just calls the next. Protected against double taps.
- **SKIP**: the current person isn't here. Applies the no-show policy.
- **RECALL**: re-notifies the current person.
- **TRANSFER** (if permitted): picks the target service.
- **Next from: [service ▾]** (if the counter serves several services and the admin permits it): the Minion chooses which service to call from. Otherwise the oldest waiting across the counter's services is called.
- **Call specific ticket** (only if permitted): call someone out of order from the Up next list.
- **Check in booking** (if permitted): search by token or phone (last 4 digits) and check in.
- **Pause / close counter**.

### 6.3 Admin

**A1 — Onboarding (P0)**
1. `/admin` → phone OTP → *"Create your branch"*: name, type (Public service / Restaurant / Other), address, **location on a map** (or "use my current location"), **geofence radius** (a slider plus a number in metres, drawn as a circle on the map; preset 500 m for public service and 1000 m for restaurant), operating hours.
2. Lands on the dashboard with a checklist: add services → add counters → add minions → print QR.

**A2 — Configure services (P0)**
- Create a service: name, description, **token prefix** (e.g. `A`), **mode**, avg service time, and all settings in the §8 matrix, grouped into tabs: *Basics · Queue · Slots · Presence (geofence) · Notifications · No-shows & defer · Requirements · Transfers*.
- Slot schedule: weekly template (e.g. Mon–Sat 09:30–13:00, 14:00–17:00), window length, capacity per window, booking horizon. Individual windows can be overridden (change capacity, block).
- Pause, resume and close a service.

**A3 — Counters and minions (P0)**
- Counters: name, which services they serve.
- Minions: add by **name + phone**, assign allowed counters, set permissions (choose service, call out of order, transfer, check in, pause). Disable or remove.

**A4 — Live dashboard (P0)**
- Per service: waiting, booked-not-arrived, now serving, avg wait today, longest current wait.
- Per counter: open/closed, minion, current ticket, served today.
- The full queue list for a service (with names and last 4 digits of the phone), with the ability to **remove** a ticket.
- **Announcement**: a message shown on user ticket pages and the display board (e.g. "Server down, expect 20 min delay").
- The admin can also act as a Minion (any counter).

**A5 — Insights (P1, the core suggestion is P0)**
- Today vs the last 7 and 28 days: joined, served, no-show %, cancel %, avg wait, avg service time, throughput per counter.
- Heatmap: arrivals by weekday × hour.
- **Suggestions**: *"Actual average service time for Aadhaar Update is 6.2 min (set: 4 min) over 143 tickets. Update?"* → one-click apply.

**A6 — Share (P0)**
- Downloadable and printable **QR codes** for the branch and per service, a shareable link, and the **display board link**.

### 6.4 Display board (P0)
- Full-screen page for a TV: **Now serving** per counter (token + name in the admin-chosen format), **Up next** per service, **QR code to join**, and an announcement ticker.
- On a new call: a chime + voice announcement through the browser's speech synthesis: *"Token A 0 4 2, please go to counter 3."* The admin can turn this off.

## 7. Functional requirements

### 7.1 User
| ID | Requirement | Pri |
|---|---|---|
| U-01 | Public branch page from QR code or link (`/b/{slug}`), no login needed to browse | P0 |
| U-02 | Service list with live waiting count, ETA and open/paused/closed status | P0 |
| U-03 | Phone OTP login (+91) and name capture; session persists | P0 |
| U-04 | Join walk-in queue, applying all admin rules (hours, limits, geofence, docs ack, max queue) | P0 |
| U-05 | Book a slot window with live capacity; demand heatmap as guidance | P0 |
| U-06 | Check in for a booking within the check-in window (with optional geofence) | P0 |
| U-07 | Live ticket page: token, name, status, position, people ahead, ETA, counter when called | P0 |
| U-08 | Defer (push back N) within limits | P0 |
| U-09 | Cancel ticket | P0 |
| U-10 | Rejoin after skip within the grace period | P0 |
| U-11 | Web push opt-in; in-app sound and vibration alert when called | P0 |
| U-12 | Approaching and called notifications per admin channel config | P0 |
| U-13 | Document checklist shown; acknowledgement checkbox if the admin requires it | P0 |
| U-14 | Announcement banner | P0 |
| U-15 | My tickets list | P1 |
| U-16 | Add-to-home-screen prompt (PWA) | P1 |
| U-17 | Rating after service | P2 |
| U-18 | Hindi UI | P2 |

### 7.2 Minion
| ID | Requirement | Pri |
|---|---|---|
| M-01 | OTP login restricted to phones added by an Admin | P0 |
| M-02 | Choose and open one of the assigned counters; close or pause it | P0 |
| M-03 | Next = complete current + call next, atomic, safe against double taps and simultaneous counters | P0 |
| M-04 | Skip with the admin's no-show policy | P0 |
| M-05 | Recall (re-notify) | P0 |
| M-06 | Transfer to another service (permission) | P0 |
| M-07 | Choose which service to call from (permission) | P0 |
| M-08 | Call a specific ticket out of order (permission) | P1 |
| M-09 | Check in bookings by token or phone last 4 digits (permission) | P1 |
| M-10 | Works on low-end Android and slow networks: large targets, offline banner, safe retry | P0 |
| M-11 | Create tickets for people without smartphones (printed or spoken token) | **P2** |
| M-12 | Full offline action queue | P2 |
| M-13 | Restaurant: match party size to table | **P2 (TBD)** |

### 7.3 Admin
| ID | Requirement | Pri |
|---|---|---|
| A-01 | Self-serve branch creation with type preset, map location, hours | P0 |
| A-02 | Service CRUD with full config (§8) and validation | P0 |
| A-03 | Slot schedule template, window generation, per-window override | P0 |
| A-04 | Counter CRUD and counter ↔ service mapping | P0 |
| A-05 | Minion management by phone, counter assignment, permissions | P0 |
| A-06 | Live dashboard (services, counters, queue list) | P0 |
| A-07 | Remove a ticket from the queue | P0 |
| A-08 | Pause, resume and close a service | P0 |
| A-09 | Announcements | P0 |
| A-10 | QR codes and display link | P0 |
| A-11 | Branch-level settings: active-ticket limit and scope, daily limit, display name format, voice announcements | P0 |
| A-12 | Service-time suggestion (actual vs configured) with one-click apply | P0 |
| A-16 | **Admin sets the geofence radius**: a branch default chosen at onboarding, plus a per-service override, both with a live map circle preview; "apply to all services" when the default changes | P0 |
| A-13 | Insights dashboard and heatmap | P1 |
| A-14 | Priority lanes configuration | **P2** |
| A-15 | Notification provider selection, SMS/voice/IVR settings | **P2** |

### 7.4 Platform
| ID | Requirement | Pri |
|---|---|---|
| X-01 | Realtime updates to users, minions, admin and display (≤ 2 s typical) with polling fallback | P0 |
| X-02 | Notification channel abstraction; web push real; SMS and voice mocked with a dev inbox | P0 |
| X-03 | Background jobs: notification evaluation and sending, skip-grace expiry, slot generation, missed windows, end-of-day close, stats rollup | P0 |
| X-04 | Audit trail of every ticket event | P0 |
| X-05 | Demo seed: a demo branch with 4 weeks of synthetic history, and a "simulate crowd" button | P0 |

## 8. Admin configuration matrix

Every setting has a default (from the branch-type preset) and is validated by the shared schema (SPEC §6).

**Branch-level**
| Setting | Options | Default |
|---|---|---|
| Operating hours | Weekly schedule (multiple ranges per day) | Mon–Sat 09:30–17:30 |
| **Default geofence radius** | Metres, 50 m – 50 km, set on the map with a circle preview. New services inherit it. | 500 m (restaurant 1000 m) |
| Active tickets per user | Max N, scope `branch` or `service` | 1 per branch |
| Daily tickets per user | N | 3 |
| Display name format | `first_name_initial` (Ravi K.) · `masked` (R*** K.) · `token_only` | `first_name_initial` |
| Voice announcements on display | on/off | on |
| Default minion permissions | see below | choose service ✓, transfer ✓, check-in ✓, out-of-order ✗, pause ✗ |

**Service-level**
| Group | Setting | Options |
|---|---|---|
| Basics | Name, description, token prefix (1–3 letters), mode | `walk_in` · `slots` · `hybrid` |
| Queue | Avg service minutes | 1–240 |
| | Max waiting (queue cap) | number or none |
| | Ratio booked : walk-in (hybrid) | e.g. 2:1 |
| Presence | Geofence on join / booking / check-in | three on/off toggles |
| | **Radius (admin-set)** | 50 m – 50 km. Starts at the branch default; the admin can change it per service, with the circle shown on the map. |
| | When location is denied or unavailable | `block` · `allow_flagged` |
| Slots | Window length, capacity per window, weekly schedule (defaults to branch hours) | |
| | Booking horizon (days), booking cutoff (min before start) | |
| | Early check-in (min), late grace (min) | |
| | On missed window | `expire` · `convert_to_walk_in` |
| No-shows | Policy | `grace` · `push_back` · `remove` |
| | Grace minutes, push-back places, max skips | |
| Defer | Enabled, places per defer, max defers | |
| Notifications | Channels | in-app (always) · web push · SMS (P2) · voice call (P2) |
| | Approaching alert basis + threshold | `people_ahead` N or `minutes_ahead` N |
| | Notify on called / on skipped | on/off |
| | Slot reminder | N min before window, or off |
| Requirements | Checklist items; require acknowledgement | list; on/off |
| Public | Show demand heatmap to users | on/off |
| Transfers | Allowed; placement in target queue | `keep_original_time` · `front` · `back` |
| Restaurant (P2) | Party size, table types | reserved, TBD |

**Minion permissions** (per Minion, defaulting to the branch defaults): `canChooseService`, `canCallOutOfOrder`, `canTransfer`, `canCheckIn`, `canPauseCounter`.

## 9. Notifications

| Trigger | When | Default channels | Copy (English) |
|---|---|---|---|
| Booking confirmed | Ticket booked | in-app | "Booked: {service}, {date} {window}. Token {token}." |
| Slot reminder | N min before window | push | "Your {service} slot at {branch} starts at {time}. Check in when you arrive." |
| Approaching | ≤ N ahead / ≤ N min | push (+ SMS or voice in P2) | "You're #{pos} at {branch} (~{eta} min). Please head over." |
| Called | Minion calls the ticket | push + in-app alarm (+ voice in P2) | "Token {token}: go to {counter} now." |
| Skipped (grace) | Minion skips | push | "You missed your call. Tap 'I'm here' within {mins} min to rejoin." |
| Transferred | Transfer | push | "Moved to {service}. Your place is kept." |
| Removed / expired | Admin removes, or end of day | in-app | "Your ticket {token} has ended." |
| IVR confirm (P2) | Approaching, voice | voice | "Press 1 if you are at the centre, 2 if you need more time, 3 to cancel." |

## 10. Non-functional requirements

| Area | Requirement |
|---|---|
| Performance | API p95 < 300 ms; "Next" round trip < 1 s; realtime fan-out < 2 s |
| Correctness | Two counters pressing Next at once never get the same ticket; slot capacity is never oversold; active-ticket limit holds under concurrent requests |
| Mobile | First load < 200 KB JS on user routes where possible; works on 3G; tap targets ≥ 48 px; Minion Next button ≥ 30% of the screen height |
| Reliability | If realtime drops, clients poll every 20 s and refetch on regaining focus; jobs retry with backoff |
| Privacy | Full phone numbers visible only to the branch Admin; Minions see the last 4 digits; realtime payloads carry no personal data; the display shows names only in the admin-chosen format |
| Security | All writes server-side; JWT verified on every request; role checks per branch; rate limits on join and OTP |
| Accessibility | WCAG AA contrast; status is never shown by colour alone; screen-reader labels |
| Time | All times stored in UTC and displayed in the branch timezone (`Asia/Kolkata`) |
| i18n | All user-facing strings in a messages file (English only for now) |

## 11. Phase 2 backlog (explicitly noted)

1. **Walk-ins without smartphones**: Minion or kiosk creates a ticket (optional phone number) and prints or speaks the token. Default off.
2. **Priority lanes**: seniors, disabled people, pregnant women and others; admin-defined categories; Minion marks the ticket; served in an interleaved lane.
3. **Notification provider**: real SMS, voice call and WhatsApp. Provider is still to be decided.
4. **IVR confirmation** on approaching calls (press 1/2/3). Semantics are still to be finalised. Draft in SPEC §11.5.
5. **Restaurant table and party-size matching**: still to be decided. `party_size` is reserved in the data model.
6. Hindi and regional languages.
7. Rotating-QR proof of presence on the display board.
8. Minion offline outbox.
9. Ratings and feedback.
10. Multi-branch organisations.
11. Billing (parked).

## 12. Risks and mitigations

| Risk | Mitigation |
|---|---|
| **SMS OTP delivery in India** needs DLT-registered templates with the provider | Phase 1 uses Supabase **test phone numbers** with fixed OTPs for the demo, and a Twilio Verify trial for real numbers. Production needs DLT registration. |
| **GPS spoofing** defeats the geofence | Acceptable for MVP; flag low-accuracy fixes; Phase 2 rotating-QR presence proof |
| **iOS web push** works only for installed PWAs (iOS 16.4+) | In-app alarm while the page is open, prompt to add to home screen, SMS/voice in Phase 2 |
| **Browser geolocation indoors** is inaccurate | The accuracy tolerance is included in the distance check; the admin chooses block or allow-flagged |
| Anyone can create a branch | Acceptable for the hackathon; Phase 2 adds branch verification |
| Cold history means an empty heatmap | Seed script generates 4 weeks of synthetic history |

## 13. Demo script (target: 5 minutes)

1. **Admin** (laptop): onboard "Citizen Service Centre — Demo" as a Public service → three services appear from the preset → add Counter 1 and Counter 2 → add a Minion phone → open the **display board** on a second screen.
2. **User** (phone): scan the QR code → pick "Aadhaar – Update" → OTP → location check passes → token **U-007**, position #4, ETA 32 min. Turn on notifications.
3. **Simulate crowd** (dev button) → the queue fills; the display board updates.
4. **Minion** (second phone): open Counter 1 → **Next** ×2 → the display announces *"Token U 0 0 5, counter 1"* → the user's phone gets the **approaching** push at #2 → **Next** → the user's phone rings with **"Go to Counter 1"**.
5. Show **Skip with grace** on another ticket → that user taps "I'm here" → back in line.
6. **Book a slot** from "home": a location outside the radius is allowed for booking but blocked for walk-in join. Check the heatmap.
7. **Admin insights**: a service-time suggestion → apply. Show the dev inbox where the "voice call" was simulated.
