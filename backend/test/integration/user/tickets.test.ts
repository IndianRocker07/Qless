import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, db } from '../../../src/db/client';
import { dailyUserCounts, pushSubscriptions, services, slotWindows, ticketEvents, tickets, users } from '../../../src/db/schema';
import { sentJobsLog } from '../../../src/jobs/boss';
import { clearPublishedLog, publishedLog } from '../../../src/realtime/publisher';
import { createTicket } from '../../../src/usecases/tickets';
import { resetDb } from '../../helpers/pg';
import { addWindow, api, FAR, makeUser, NEAR, resetRateLimits, world } from './util';

const join = (u: any, serviceId: string, extra: Record<string, unknown> = {}) =>
  api('POST', '/v1/tickets', u, { type: 'walk_in', serviceId, location: NEAR, ...extra });
const events = async (ticketId: string) =>
  (await db.select().from(ticketEvents).where(eq(ticketEvents.ticketId, ticketId)).orderBy(ticketEvents.id)).map((e) => e.type);

describe('user tickets', () => {
  beforeAll(resetDb);
  afterAll(closeDb);
  beforeEach(() => {
    resetRateLimits();
    clearPublishedLog();
    sentJobsLog.length = 0;
  });

  describe('walk-in join', () => {
    it('happy path: A-001, TicketView, events, effects', async () => {
      const { branch, service } = await world();
      const u = await makeUser('Asha Rao');
      const r = await join(u, service.id);
      expect(r.status).toBe(201);
      const t = r.json;
      expect(t).toMatchObject({
        tokenLabel: 'A-001',
        name: 'Asha Rao',
        status: 'waiting',
        lane: 'walk_in',
        source: 'walk_in',
        position: 1,
        peopleAhead: 0,
        geoVerified: true,
        slotWindow: null,
        counter: null,
        service: { id: service.id },
        branch: { id: branch.id, slug: branch.slug },
        allowedActions: ['cancel', 'defer'],
        realtime: { ticketTopic: `ticket:${t.id}`, branchTopic: `branch:${branch.id}` },
      });
      expect(typeof t.etaMinutes).toBe('number');
      expect(t.defer).toMatchObject({ enabled: true, remaining: 1 });
      const [row] = await db.select().from(tickets).where(eq(tickets.id, t.id));
      expect(row!.geoDistanceM).toBeGreaterThanOrEqual(0);
      expect(row!.positionKey).toBeGreaterThan(0);
      expect(await events(t.id)).toEqual(['created']);
      expect(publishedLog.some((m) => m.event === 'queue.updated' && m.topic === `branch:${branch.id}`)).toBe(true);
      expect(publishedLog.some((m) => m.event === 'ticket.updated' && m.topic === `ticket:${t.id}`)).toBe(true);
      expect(sentJobsLog.some((j) => j.name === 'notify.evaluate' && (j.data as any).serviceId === service.id)).toBe(true);
      const [dc] = await db.select().from(dailyUserCounts).where(eq(dailyUserCounts.userId, u.id));
      expect(dc!.count).toBe(1);

      const g = await api('GET', `/v1/tickets/${t.id}`, u);
      expect(g.status).toBe(200);
      expect(g.json.id).toBe(t.id);
      const l = await api('GET', '/v1/tickets?scope=active', u);
      expect(l.json.items).toHaveLength(1);
    });

    it('second joiner gets next token and position', async () => {
      const { service } = await world();
      const a = await makeUser();
      const b = await makeUser();
      await join(a, service.id);
      const r = await join(b, service.id);
      expect(r.json.tokenLabel).toBe('A-002');
      expect(r.json.position).toBe(2);
      expect(r.json.peopleAhead).toBe(1);
    });

    it('someone elses ticket is 404', async () => {
      const { service } = await world();
      const a = await makeUser();
      const b = await makeUser();
      const t = (await join(a, service.id)).json;
      expect((await api('GET', `/v1/tickets/${t.id}`, b)).status).toBe(404);
      expect((await api('POST', `/v1/tickets/${t.id}/cancel`, b, {})).status).toBe(404);
    });

    it('geofence outside -> GEOFENCE_OUTSIDE with details', async () => {
      const { service } = await world();
      const u = await makeUser();
      const r = await join(u, service.id, { location: FAR });
      expect(r.status).toBe(422);
      expect(r.json.error.code).toBe('GEOFENCE_OUTSIDE');
      expect(r.json.error.details.distanceM).toBeGreaterThan(1000);
      expect(r.json.error.details.radiusM).toBe(500);
    });

    it('location unavailable: block -> LOCATION_REQUIRED, allow_flagged -> geoVerified false', async () => {
      const blocked = await world();
      const u1 = await makeUser();
      const r1 = await join(u1, blocked.service.id, { location: { unavailable: true, reason: 'denied' } });
      expect(r1.json.error.code).toBe('LOCATION_REQUIRED');
      const none = await join(u1, blocked.service.id, { location: undefined });
      expect(none.json.error.code).toBe('LOCATION_REQUIRED');

      const flagged = await world({ config: { presence: { onLocationUnavailable: 'allow_flagged' } } });
      const u2 = await makeUser();
      const r2 = await join(u2, flagged.service.id, { location: { unavailable: true, reason: 'timeout' } });
      expect(r2.status).toBe(201);
      expect(r2.json.geoVerified).toBe(false);
      const [row] = await db.select().from(tickets).where(eq(tickets.id, r2.json.id));
      expect(row!.geoDistanceM).toBeNull();
    });

    it('ACTIVE_TICKET_EXISTS returns ticketId', async () => {
      const { service } = await world();
      const u = await makeUser();
      const t = (await join(u, service.id)).json;
      const r = await join(u, service.id);
      expect(r.status).toBe(409);
      expect(r.json.error.code).toBe('ACTIVE_TICKET_EXISTS');
      expect(r.json.error.details.ticketId).toBe(t.id);
    });

    it('PROFILE_INCOMPLETE / DOCS_ACK_REQUIRED', async () => {
      const { service } = await world();
      const noName = await makeUser(null);
      expect((await join(noName, service.id)).json.error.code).toBe('PROFILE_INCOMPLETE');

      const w = await world({ config: { requirements: { items: ['ID proof'], requireAcknowledgement: true } } });
      const u = await makeUser();
      expect((await join(u, w.service.id)).json.error.code).toBe('DOCS_ACK_REQUIRED');
      expect((await join(u, w.service.id, { docsAcknowledged: true })).status).toBe(201);
    });

    it('QUEUE_FULL / QUEUE_PAUSED / MODE_NOT_SUPPORTED', async () => {
      const full = await world({ config: { queue: { maxWaiting: 1 } } });
      expect((await join(await makeUser(), full.service.id)).status).toBe(201);
      expect((await join(await makeUser(), full.service.id)).json.error.code).toBe('QUEUE_FULL');

      const paused = await world();
      await db.update(services).set({ status: 'paused' }).where(eq(services.id, paused.service.id));
      expect((await join(await makeUser(), paused.service.id)).json.error.code).toBe('QUEUE_PAUSED');

      const slotsOnly = await world({ config: { mode: 'slots' } });
      expect((await join(await makeUser(), slotsOnly.service.id)).json.error.code).toBe('MODE_NOT_SUPPORTED');
    });

    it('OUTSIDE_HOURS returns nextOpenAt', async () => {
      const closed = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, [{ start: '00:00', end: '00:01' }]]));
      const { service } = await world({ settings: { operatingHours: closed } });
      const r = await join(await makeUser(), service.id);
      expect(r.status).toBe(409);
      expect(r.json.error.code).toBe('OUTSIDE_HOURS');
      expect(typeof r.json.error.details.nextOpenAt).toBe('string');
    });

    it('DAILY_LIMIT_REACHED', async () => {
      const { service } = await world({ settings: { dailyTicketLimitPerUser: 1 } });
      const u = await makeUser();
      const t = (await join(u, service.id)).json;
      await api('POST', `/v1/tickets/${t.id}/cancel`, u, {});
      const r = await join(u, service.id);
      expect(r.status).toBe(429);
      expect(r.json.error.code).toBe('DAILY_LIMIT_REACHED');
    });

    it('5 parallel joins by the same user -> exactly 1 succeeds', async () => {
      const { service } = await world();
      const u = await makeUser();
      const rs = await Promise.all(Array.from({ length: 5 }, () => join(u, service.id)));
      expect(rs.filter((r) => r.status === 201)).toHaveLength(1);
      expect(rs.filter((r) => r.json.error?.code === 'ACTIVE_TICKET_EXISTS')).toHaveLength(4);
    });

    it('rate limit: 6th request in a minute is RATE_LIMITED', async () => {
      const { service } = await world();
      const u = await makeUser();
      let last: any;
      for (let i = 0; i < 6; i++) last = await join(u, service.id, { location: FAR });
      expect(last.json.error.code).toBe('RATE_LIMITED');
    });
  });

  describe('booking', () => {
    it('books a slot: booked_count, events, jobs', async () => {
      const { service } = await world();
      const w = await addWindow(service.id, { startOffsetMin: 180 });
      const u = await makeUser();
      const r = await api('POST', '/v1/tickets', u, { type: 'booking', serviceId: service.id, slotWindowId: w.id });
      expect(r.status).toBe(201);
      expect(r.json).toMatchObject({ status: 'booked', lane: null, source: 'booking', position: null, etaMinutes: null, allowedActions: ['cancel', 'check_in'] });
      expect(r.json.slotWindow.startsAt).toBe(w.startsAt.toISOString());
      expect(r.json.slotWindow.checkInOpensAt).toBe(new Date(w.startsAt.getTime() - 15 * 60_000).toISOString());
      const [win] = await db.select().from(slotWindows).where(eq(slotWindows.id, w.id));
      expect(win!.bookedCount).toBe(1);
      expect(await events(r.json.id)).toEqual(['booked']);
      expect(sentJobsLog.some((j) => j.name === 'notify.direct' && (j.data as any).trigger === 'booking_confirmed')).toBe(true);
      const rem = sentJobsLog.find((j) => j.name === 'slots.reminder');
      expect(rem).toBeTruthy();
      expect((rem!.options as any).startAfter.getTime()).toBe(w.startsAt.getTime() - 60 * 60_000);
    });

    it('SLOT_NOT_BOOKABLE for blocked, cutoff-passed, unknown windows', async () => {
      const { service } = await world();
      const blocked = await addWindow(service.id, { startOffsetMin: 180, status: 'blocked' });
      const soon = await addWindow(service.id, { startOffsetMin: 10 });
      const u = await makeUser();
      for (const id of [blocked.id, soon.id, crypto.randomUUID()]) {
        const r = await api('POST', '/v1/tickets', u, { type: 'booking', serviceId: service.id, slotWindowId: id });
        expect(r.json.error.code).toBe('SLOT_NOT_BOOKABLE');
      }
    });

    it('cutoff 0: in-progress slot bookable, ended slot rejected', async () => {
      const { service } = await world({ config: { slots: { bookingCutoffMinutes: 0 } } });
      const running = await addWindow(service.id, { startOffsetMin: -10 });
      const next = await addWindow(service.id, { startOffsetMin: 20 });
      const ended = await addWindow(service.id, { startOffsetMin: -45 });
      const u = await makeUser();
      expect((await api('POST', '/v1/tickets', u, { type: 'booking', serviceId: service.id, slotWindowId: ended.id })).json.error.code).toBe('SLOT_NOT_BOOKABLE');
      expect((await api('POST', '/v1/tickets', u, { type: 'booking', serviceId: service.id, slotWindowId: running.id })).status).toBe(201);
      const u2 = await makeUser();
      expect((await api('POST', '/v1/tickets', u2, { type: 'booking', serviceId: service.id, slotWindowId: next.id })).status).toBe(201);
    });

    it('30 parallel bookings for capacity 20 -> exactly 20 succeed', async () => {
      const { service } = await world({ config: { slots: { capacityPerWindow: 20 } } });
      const w = await addWindow(service.id, { startOffsetMin: 180, capacity: 20 });
      const us = await Promise.all(Array.from({ length: 30 }, () => makeUser()));
      const rs = await Promise.allSettled(
        us.map((u) => createTicket({ userId: u.id, bypassRateLimit: true, body: { type: 'booking', serviceId: service.id, slotWindowId: w.id } })),
      );
      const ok = rs.filter((r): r is PromiseFulfilledResult<any> => r.status === 'fulfilled');
      const bad = rs.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      expect(ok).toHaveLength(20);
      expect(bad).toHaveLength(10);
      expect(bad.every((b) => b.reason.code === 'SLOT_FULL')).toBe(true);
      const [win] = await db.select().from(slotWindows).where(eq(slotWindows.id, w.id));
      expect(win!.bookedCount).toBe(20);
      expect(new Set(ok.map((o) => o.value.tokenLabel)).size).toBe(20);
    });

    it('cancel decrements booked_count; frees the slot', async () => {
      const { service } = await world();
      const w = await addWindow(service.id, { startOffsetMin: 180, capacity: 1 });
      const a = await makeUser();
      const b = await makeUser();
      const t = (await api('POST', '/v1/tickets', a, { type: 'booking', serviceId: service.id, slotWindowId: w.id })).json;
      expect((await api('POST', '/v1/tickets', b, { type: 'booking', serviceId: service.id, slotWindowId: w.id })).json.error.code).toBe('SLOT_FULL');
      const c = await api('POST', `/v1/tickets/${t.id}/cancel`, a, {});
      expect(c.status).toBe(200);
      expect(c.json.status).toBe('cancelled');
      expect(c.json.allowedActions).toEqual([]);
      const [win] = await db.select().from(slotWindows).where(eq(slotWindows.id, w.id));
      expect(win!.bookedCount).toBe(0);
      expect(await events(t.id)).toEqual(['booked', 'cancelled']);
      expect((await api('POST', '/v1/tickets', b, { type: 'booking', serviceId: service.id, slotWindowId: w.id })).status).toBe(201);
      expect((await api('POST', `/v1/tickets/${t.id}/cancel`, a, {})).json.error.code).toBe('INVALID_STATE_TRANSITION');
    });
  });

  describe('check-in', () => {
    async function booked(startOffsetMin: number, lengthMin = 30, config: Record<string, unknown> = {}) {
      const { service, branch } = await world({ config });
      const w = await addWindow(service.id, { startOffsetMin: 180 });
      const u = await makeUser();
      const t = (await api('POST', '/v1/tickets', u, { type: 'booking', serviceId: service.id, slotWindowId: w.id })).json;
      const startsAt = new Date(Date.now() + startOffsetMin * 60_000);
      await db.update(slotWindows).set({ startsAt, endsAt: new Date(startsAt.getTime() + lengthMin * 60_000) }).where(eq(slotWindows.id, w.id));
      return { service, branch, u, t, startsAt };
    }

    it('too early', async () => {
      const { u, t, startsAt } = await booked(120);
      const r = await api('POST', `/v1/tickets/${t.id}/check-in`, u, { location: NEAR });
      expect(r.status).toBe(409);
      expect(r.json.error.code).toBe('CHECKIN_TOO_EARLY');
      expect(r.json.error.details.opensAt).toBe(new Date(startsAt.getTime() - 15 * 60_000).toISOString());
    });

    it('early-but-open: key = window start, lane booked', async () => {
      const { u, t, startsAt } = await booked(10);
      const r = await api('POST', `/v1/tickets/${t.id}/check-in`, u, { location: NEAR });
      expect(r.status).toBe(200);
      expect(r.json).toMatchObject({ status: 'waiting', lane: 'booked', position: 1 });
      const [row] = await db.select().from(tickets).where(eq(tickets.id, t.id));
      expect(row!.positionKey).toBe(startsAt.getTime());
      expect(row!.checkedInAt).not.toBeNull();
      expect(await events(t.id)).toEqual(['booked', 'checked_in']);
    });

    it('in window: key = now; outside geofence rejected', async () => {
      const { u, t, startsAt } = await booked(-5);
      expect((await api('POST', `/v1/tickets/${t.id}/check-in`, u, { location: FAR })).json.error.code).toBe('GEOFENCE_OUTSIDE');
      const r = await api('POST', `/v1/tickets/${t.id}/check-in`, u, { location: NEAR });
      expect(r.json).toMatchObject({ status: 'waiting', lane: 'booked' });
      const [row] = await db.select().from(tickets).where(eq(tickets.id, t.id));
      expect(row!.positionKey).toBeGreaterThan(startsAt.getTime());
    });

    it('late: convert_to_walk_in, or CHECKIN_WINDOW_CLOSED with expire', async () => {
      const a = await booked(-90);
      const r = await api('POST', `/v1/tickets/${a.t.id}/check-in`, a.u, { location: NEAR });
      expect(r.status).toBe(200);
      expect(r.json.lane).toBe('walk_in');
      expect(await events(a.t.id)).toEqual(['booked', 'checked_in', 'converted_to_walk_in']);

      const b = await booked(-90, 30, { slots: { onMissedWindow: 'expire' } });
      const r2 = await api('POST', `/v1/tickets/${b.t.id}/check-in`, b.u, { location: NEAR });
      expect(r2.json.error.code).toBe('CHECKIN_WINDOW_CLOSED');
    });

    it('leaving after check-in (never called) gives the slot seat back', async () => {
      const { u, t } = await booked(10);
      expect((await api('POST', `/v1/tickets/${t.id}/check-in`, u, { location: NEAR })).json.status).toBe('waiting');
      const [row] = await db.select().from(tickets).where(eq(tickets.id, t.id));
      const windowId = row!.slotWindowId!;
      const [before] = await db.select().from(slotWindows).where(eq(slotWindows.id, windowId));
      expect(before!.bookedCount).toBe(1);
      expect((await api('POST', `/v1/tickets/${t.id}/cancel`, u, {})).json.status).toBe('cancelled');
      const [after] = await db.select().from(slotWindows).where(eq(slotWindows.id, windowId));
      expect(after!.bookedCount).toBe(0);
    });

    it('check-in on a waiting ticket is INVALID_STATE_TRANSITION', async () => {
      const { service } = await world();
      const u = await makeUser();
      const t = (await join(u, service.id)).json;
      expect((await api('POST', `/v1/tickets/${t.id}/check-in`, u, { location: NEAR })).json.error.code).toBe('INVALID_STATE_TRANSITION');
    });
  });

  describe('defer / cancel / rejoin', () => {
    it('defer moves position back and consumes the allowance', async () => {
      const { service } = await world({ config: { userDefer: { enabled: true, positions: 2, maxDefers: 1 } } });
      const us = await Promise.all([makeUser(), makeUser(), makeUser(), makeUser()]);
      const ts: any[] = [];
      for (const u of us) ts.push((await join(u, service.id)).json);
      const r = await api('POST', `/v1/tickets/${ts[0].id}/defer`, us[0], { expectedVersion: 0 });
      expect(r.status).toBe(200);
      expect(r.json.position).toBe(3);
      expect(r.json.version).toBe(1);
      expect(r.json.defer.remaining).toBe(0);
      expect(r.json.allowedActions).toEqual(['cancel']);
      expect(await events(ts[0].id)).toEqual(['created', 'deferred']);
      expect((await api('GET', `/v1/tickets/${ts[1].id}`, us[1])).json.position).toBe(1);
      const again = await api('POST', `/v1/tickets/${ts[0].id}/defer`, us[0], {});
      expect(again.json.error.code).toBe('DEFER_LIMIT_REACHED');
    });

    it('defer disabled -> DEFER_NOT_ALLOWED', async () => {
      const { service } = await world({ config: { userDefer: { enabled: false } } });
      const u = await makeUser();
      const t = (await join(u, service.id)).json;
      expect(t.allowedActions).toEqual(['cancel']);
      expect((await api('POST', `/v1/tickets/${t.id}/defer`, u, {})).json.error.code).toBe('DEFER_NOT_ALLOWED');
    });

    it('stale expectedVersion -> VERSION_CONFLICT with current view', async () => {
      const { service } = await world();
      const u = await makeUser();
      const t = (await join(u, service.id)).json;
      const r = await api('POST', `/v1/tickets/${t.id}/cancel`, u, { expectedVersion: 7 });
      expect(r.status).toBe(409);
      expect(r.json.error.code).toBe('VERSION_CONFLICT');
      expect(r.json.error.details.current.id).toBe(t.id);
      expect(r.json.error.details.current.status).toBe('waiting');
    });

    it('cancel a waiting ticket frees the active slot', async () => {
      const { service } = await world();
      const u = await makeUser();
      const t = (await join(u, service.id)).json;
      sentJobsLog.length = 0;
      const c = await api('POST', `/v1/tickets/${t.id}/cancel`, u, {});
      expect(c.json.status).toBe('cancelled');
      expect(sentJobsLog.some((j) => j.name === 'notify.evaluate')).toBe(true);
      expect((await api('GET', '/v1/tickets?scope=active', u)).json.items).toHaveLength(0);
      expect((await api('GET', '/v1/tickets?scope=recent', u)).json.items).toHaveLength(1);
    });

    it('rejoin within grace puts the ticket back; after grace -> GRACE_EXPIRED', async () => {
      const { service } = await world({ config: { noShow: { pushBackPositions: 1 } } });
      const us = await Promise.all([makeUser(), makeUser(), makeUser()]);
      const ts: any[] = [];
      for (const u of us) ts.push((await join(u, service.id)).json);
      await db.update(tickets).set({ status: 'skipped', skipGraceEndsAt: new Date(Date.now() + 5 * 60_000), skipCount: 1 }).where(eq(tickets.id, ts[0].id));
      const view = (await api('GET', `/v1/tickets/${ts[0].id}`, us[0])).json;
      expect(view.allowedActions).toEqual(['cancel', 'rejoin']);
      expect(view.skip.graceEndsAt).toBeTruthy();
      const r = await api('POST', `/v1/tickets/${ts[0].id}/rejoin`, us[0]);
      expect(r.status).toBe(200);
      expect(r.json.status).toBe('waiting');
      expect(r.json.position).toBe(2);
      expect(r.json.skip).toBeNull();
      expect(await events(ts[0].id)).toEqual(['created', 'rejoined']);

      await db.update(tickets).set({ status: 'skipped', skipGraceEndsAt: new Date(Date.now() - 1000) }).where(eq(tickets.id, ts[1].id));
      const e = await api('POST', `/v1/tickets/${ts[1].id}/rejoin`, us[1]);
      expect(e.status).toBe(409);
      expect(e.json.error.code).toBe('GRACE_EXPIRED');
    });
  });

  describe('me + push', () => {
    it('GET/PATCH /me, name update unblocks join', async () => {
      const { service } = await world();
      const u = await makeUser(null);
      expect((await api('GET', '/v1/me', u)).json).toMatchObject({ id: u.id, name: null, staffMemberships: [] });
      expect((await join(u, service.id)).json.error.code).toBe('PROFILE_INCOMPLETE');
      const p = await api('PATCH', '/v1/me', u, { name: '  Ravi Kumar ' });
      expect(p.json.name).toBe('Ravi Kumar');
      expect((await api('GET', '/v1/me', u)).json.name).toBe('Ravi Kumar');
      expect((await join(u, service.id)).status).toBe(201);
      const [row] = await db.select().from(users).where(eq(users.id, u.id));
      expect(row!.name).toBe('Ravi Kumar');
    });

    it('push subscription upsert by endpoint, then delete', async () => {
      const u = await makeUser();
      const endpoint = 'https://push.example.com/abc';
      expect((await api('POST', '/v1/push-subscriptions', u, { endpoint, keys: { p256dh: 'k1', auth: 'a1' } })).status).toBe(204);
      expect((await api('POST', '/v1/push-subscriptions', u, { endpoint, keys: { p256dh: 'k2', auth: 'a2' } })).status).toBe(204);
      const rows = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint));
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ userId: u.id, p256dh: 'k2', auth: 'a2' });
      expect((await api('DELETE', '/v1/push-subscriptions', u, { endpoint })).status).toBe(204);
      expect(await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint))).toHaveLength(0);
    });
  });
});

