import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeDb, db } from '../../../src/db/client';
import { announcements, services } from '../../../src/db/schema';
import { resetDb } from '../../helpers/pg';
import { addWindow, api, makeUser, NEAR, world } from './util';

describe('public endpoints', () => {
  beforeAll(resetDb);
  afterAll(closeDb);

  it('branch: services, counts, hours, announcement; 404 unknown/deleted', async () => {
    const { branch, service } = await world({ prefix: 'Q' });
    const u = await makeUser();
    await api('POST', '/v1/tickets', u, { type: 'walk_in', serviceId: service.id, location: NEAR });
    await db.insert(announcements).values({ branchId: branch.id, message: 'Lunch break 1pm' });
    const r = await api('GET', `/v1/public/branches/${branch.slug}`, null);
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ id: branch.id, isOpenNow: true, announcement: { message: 'Lunch break 1pm' } });
    expect(r.json.todayHours).toEqual([{ start: '00:00', end: '23:59' }]);
    expect(r.json.services).toHaveLength(1);
    expect(r.json.services[0]).toMatchObject({ id: service.id, tokenPrefix: 'Q', waitingCount: 1, mode: 'hybrid', showHeatmap: true });
    expect(typeof r.json.services[0].etaMinutes).toBe('number');
    expect(r.json.services[0].presence.radiusMeters).toBe(500);

    expect((await api('GET', '/v1/public/branches/nope', null)).status).toBe(404);
    await db.update(services).set({ isDeleted: true }).where(eq(services.id, service.id));
    expect((await api('GET', `/v1/public/branches/${branch.slug}`, null)).json.services).toHaveLength(0);
  });

  it('branch: hides waiting count / eta when configured', async () => {
    const { branch } = await world({ config: { publicDisplay: { showWaitingCount: false, showEta: false } } });
    const r = await api('GET', `/v1/public/branches/${branch.slug}`, null);
    expect(r.json.services[0]).toMatchObject({ waitingCount: null, etaMinutes: null });
  });

  it('slots: statuses open/full/blocked/past with remaining', async () => {
    const { service } = await world();
    const open = await addWindow(service.id, { startOffsetMin: 120, capacity: 5 });
    const full = await addWindow(service.id, { startOffsetMin: 150, capacity: 1 });
    const blocked = await addWindow(service.id, { startOffsetMin: 180, status: 'blocked' });
    const past = await addWindow(service.id, { startOffsetMin: -60 });
    const soon = await addWindow(service.id, { startOffsetMin: 10 });
    const u = await makeUser();
    await api('POST', '/v1/tickets', u, { type: 'booking', serviceId: service.id, slotWindowId: full.id });
    const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' });
    const dates = new Set([open, full, blocked, past, soon].map((w) => fmt.format(w.startsAt)));
    const all: any[] = [];
    for (const d of dates) {
      const r = await api('GET', `/v1/public/services/${service.id}/slots?date=${d}`, null);
      expect(r.status).toBe(200);
      expect(r.json.date).toBe(d);
      all.push(...r.json.windows);
    }
    const by = (id: string) => all.find((w) => w.id === id);
    expect(by(open.id)).toMatchObject({ status: 'open', remaining: 5, capacity: 5 });
    expect(by(full.id)).toMatchObject({ status: 'full', remaining: 0 });
    expect(by(blocked.id).status).toBe('blocked');
    expect(by(past.id).status).toBe('past');
    expect(by(soon.id).status).toBe('closed'); // inside 30-min lead time: closed, not past
    expect((await api('GET', `/v1/public/services/${service.id}/slots?date=bad`, null)).status).toBe(400);
    expect((await api('GET', `/v1/public/services/${crypto.randomUUID()}/slots?date=2026-01-01`, null)).status).toBe(404);
  });

  it('heatmap: 404 when hidden, shape when shown', async () => {
    const hidden = await world({ config: { publicDisplay: { showHeatmap: false } } });
    expect((await api('GET', `/v1/public/services/${hidden.service.id}/heatmap`, null)).status).toBe(404);
    const shown = await world();
    const r = await api('GET', `/v1/public/services/${shown.service.id}/heatmap`, null);
    expect(r.status).toBe(200);
    expect(r.json.matrix).toHaveLength(7);
    expect(r.json.today).toHaveLength(24);
  });
});
