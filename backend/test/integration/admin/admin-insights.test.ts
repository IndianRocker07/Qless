import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, localDate } from '@qless/shared';
import { closeDb, db } from '../../../src/db/client';
import { counters, serviceStatsHourly, tickets } from '../../../src/db/schema';
import { buildHeatmap } from '../../../src/views/heatmap';
import { eq } from 'drizzle-orm';
import { insertCounter, insertStaff, insertUser } from '../../helpers/factories';
import { resetDb } from '../../helpers/pg';
import { call, setupBranch } from './_util';

const TZ = 'Asia/Kolkata';

describe('admin: live, queue, insights, suggestions, heatmap', () => {
  beforeAll(resetDb);
  afterAll(closeDb);

  it('live dashboard shape + queue endpoint (projected order, include=booked)', async () => {
    const { admin, branch, services } = await setupBranch();
    const svc = services.find((s) => s.tokenPrefix === 'D'); // hybrid
    const today = localDate(new Date(), branch.timezone);
    const minion = await insertStaff(branch.id, { name: 'Ravi', status: 'active' });
    const counter = await insertCounter(branch.id, { serviceIds: [svc.id], status: 'open' });
    await db.update(counters).set({ currentStaffId: minion.id }).where(eq(counters.id, counter.id));
    const u = await insertUser();
    const mk = (n: number, status: any, extra: Record<string, unknown> = {}) => ({
      branchId: branch.id,
      serviceId: svc.id,
      originalServiceId: svc.id,
      userId: u.id,
      name: `P${n}`,
      phone: '+919800000001',
      tokenNumber: n,
      tokenLabel: `D-00${n}`,
      localDate: today,
      source: 'walk_in' as const,
      lane: 'walk_in' as const,
      status,
      ...extra,
    });
    const t0 = new Date(Date.now() - 20 * 60_000);
    const rows = await db
      .insert(tickets)
      .values([
        mk(1, 'waiting', { positionKey: 1, joinedAt: t0 }),
        mk(2, 'waiting', { positionKey: 2, joinedAt: new Date(Date.now() - 5 * 60_000) }),
        mk(3, 'called', { counterId: counter.id, calledAt: new Date(), joinedAt: new Date(Date.now() - 30 * 60_000) }),
        mk(4, 'served', { counterId: counter.id, calledAt: new Date(Date.now() - 600_000), completedAt: new Date(Date.now() - 300_000), joinedAt: new Date(Date.now() - 40 * 60_000) }),
        mk(5, 'cancelled'),
        mk(6, 'no_show'),
        mk(7, 'booked', { source: 'booking', lane: 'booked' }),
      ])
      .returning();
    await db.update(counters).set({ currentTicketId: rows[2]!.id }).where(eq(counters.id, counter.id));

    const live = await call(admin, 'GET', '/v1/admin/live');
    expect(live.status).toBe(200);
    const s = live.json.services.find((x: any) => x.id === svc.id);
    expect(s).toMatchObject({ waiting: 2, bookedNotArrived: 1, calledNow: 1 });
    expect(s.longestWaitMin).toBeGreaterThanOrEqual(19.9);
    expect(s.avgWaitTodayMin).not.toBeNull();
    expect(s.etaNewJoinerMin).toBeGreaterThan(0);
    const c = live.json.counters.find((x: any) => x.id === counter.id);
    expect(c.minion).toEqual({ id: minion.id, name: 'Ravi' });
    expect(c.current.tokenLabel).toBe('D-003');
    expect(c.current.phone).toBeUndefined(); // StaffTicket (not admin) in live
    expect(c.servedToday).toBe(1);
    expect(live.json.totals).toEqual({ joinedToday: 6, servedToday: 1, noShowToday: 1, cancelledToday: 1 });

    const q = await call(admin, 'GET', `/v1/admin/services/${svc.id}/queue`);
    expect(q.json.items.map((t: any) => t.tokenLabel)).toEqual(['D-001', 'D-002']);
    expect(q.json.items[0].phone).toBe('+919800000001'); // full phone for admin
    const qb = await call(admin, 'GET', `/v1/admin/services/${svc.id}/queue?include=booked`);
    expect(qb.json.items.map((t: any) => t.tokenLabel)).toEqual(['D-001', 'D-002', 'D-007']);
  });

  it('insights + suggestions from service_stats_hourly; heatmap 7x24', async () => {
    const { admin, branch, services } = await setupBranch();
    const svc = services[0];
    const other = services[1]!;
    const today = localDate(new Date(), branch.timezone);
    const rows = [];
    for (let d = 1; d <= 6; d++) {
      rows.push({
        serviceId: svc.id,
        localDate: addDays(today, -d),
        hour: 10,
        joined: 10,
        booked: 2,
        served: 8,
        noShow: 2,
        cancelled: 1,
        waitSecSum: 8 * 600,
        waitCount: 8,
        serviceSecSum: 8 * 660, // 11 min each; 48 samples total
        serviceCount: 8,
      });
    }
    // today's hour 9
    rows.push({ serviceId: svc.id, localDate: today, hour: 9, joined: 4, booked: 0, served: 3, noShow: 0, cancelled: 0, waitSecSum: 300, waitCount: 3, serviceSecSum: 3 * 480, serviceCount: 3 });
    await db.insert(serviceStatsHourly).values(rows);
    // service with matching actual -> no suggestion
    await db.insert(serviceStatsHourly).values({
      serviceId: other.id, localDate: addDays(today, -1), hour: 11, joined: 30, booked: 0, served: 30, noShow: 0, cancelled: 0,
      waitSecSum: 0, waitCount: 30, serviceSecSum: 30 * other.config.avgServiceMinutes * 60, serviceCount: 30,
    });
    await call(admin, 'PATCH', `/v1/admin/services/${svc.id}`, { config: { avgServiceMinutes: 8 } });

    const ins = await call(admin, 'GET', '/v1/admin/insights');
    expect(ins.status).toBe(200);
    expect(ins.json.range).toEqual({ from: addDays(today, -6), to: today });
    expect(ins.json.daily).toHaveLength(7);
    expect(ins.json.totals.joined).toBe(6 * 10 + 4 + 30);
    expect(ins.json.totals.noShow).toBe(12);
    const bs = ins.json.byService.find((x: any) => x.serviceId === svc.id);
    expect(bs.configuredAvgServiceMin).toBe(8);
    expect(bs.avgServiceMin).toBeCloseTo((6 * 8 * 660 + 3 * 480) / (6 * 8 + 3) / 60, 0);
    expect(bs.noShowRate).toBeCloseTo(12 / (48 + 3 + 12), 2);
    expect(ins.json.heatmap.matrix).toHaveLength(7);
    for (const row of ins.json.heatmap.matrix) expect(row).toHaveLength(24);
    expect(ins.json.heatmap.waitMatrix).toHaveLength(7);
    expect(ins.json.heatmap.today).toHaveLength(24);
    expect(ins.json.heatmap.today[9]).toBe(4);
    expect(ins.json.byCounter).toEqual([]);

    const filtered = await call(admin, 'GET', `/v1/admin/insights?serviceId=${other.id}&from=${addDays(today, -2)}&to=${today}`);
    expect(filtered.json.totals.joined).toBe(30);
    expect(filtered.json.daily).toHaveLength(3);
    expect((await call(admin, 'GET', `/v1/admin/insights?from=${today}&to=${addDays(today, -1)}`)).status).toBe(400);

    const sug = await call(admin, 'GET', '/v1/admin/insights/suggestions');
    expect(sug.status).toBe(200);
    expect(sug.json.items).toHaveLength(1);
    expect(sug.json.items[0]).toMatchObject({ serviceId: svc.id, field: 'avgServiceMinutes', current: 8, sampleSize: 51 });
    expect(sug.json.items[0].suggested).toBeGreaterThanOrEqual(10.5);
    expect(sug.json.items[0].suggested).toBeLessThanOrEqual(11);

    const applied = await call(admin, 'POST', '/v1/admin/insights/suggestions/apply', { serviceId: svc.id, field: 'avgServiceMinutes', value: 11 });
    expect(applied.status).toBe(200);
    expect(applied.json.config.avgServiceMinutes).toBe(11);
    expect((await call(admin, 'GET', '/v1/admin/insights/suggestions')).json.items).toHaveLength(0);
  });

  it('insights byCounter from served tickets', async () => {
    const { admin, branch, services } = await setupBranch();
    const svc = services[0];
    const counter = await insertCounter(branch.id, { name: 'Desk', serviceIds: [svc.id] });
    const u = await insertUser();
    const today = localDate(new Date(), branch.timezone);
    const called = new Date(Date.now() - 600_000);
    await db.insert(tickets).values({
      branchId: branch.id, serviceId: svc.id, originalServiceId: svc.id, userId: u.id, name: 'A', tokenNumber: 1, tokenLabel: 'G-001',
      localDate: today, source: 'walk_in', lane: 'walk_in', status: 'served', counterId: counter.id, calledAt: called, completedAt: new Date(called.getTime() + 9 * 60_000),
    });
    const ins = await call(admin, 'GET', '/v1/admin/insights');
    expect(ins.json.byCounter).toEqual([{ counterId: counter.id, name: 'Desk', served: 1, avgServiceMin: 9 }]);
  });

  it('buildHeatmap averages weekday x hour over previous weeks, null where no data', async () => {
    const { branch, services } = await setupBranch();
    const svc = services[0];
    const now = new Date();
    const today = localDate(now, branch.timezone);
    // two rows on the same weekday (7 days apart), hour 14
    await db.insert(serviceStatsHourly).values([
      { serviceId: svc.id, localDate: addDays(today, -7), hour: 14, joined: 4, booked: 0, waitSecSum: 600, waitCount: 1 },
      { serviceId: svc.id, localDate: addDays(today, -14), hour: 14, joined: 8, booked: 0, waitSecSum: 1800, waitCount: 1 },
    ]);
    const hm = await buildHeatmap(db, { serviceIds: [svc.id], tz: TZ, now });
    expect(hm.weeks).toBe(4);
    expect(hm.matrix).toHaveLength(7);
    const flat = hm.matrix.flat().filter((v) => v !== null);
    expect(flat).toEqual([6]);
    expect(hm.waitMatrix.flat().filter((v) => v !== null)).toEqual([20]); // (600+1800)/2/60
    const empty = await buildHeatmap(db, { serviceIds: [], tz: TZ, now });
    expect(empty.matrix.flat().every((v) => v === null)).toBe(true);
  });
});
