import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { suggestAvgServiceMinutes } from '@qless/shared';
import { closeDb, db } from '../../../src/db/client';
import { branches, counterServices, counters, serviceStatsHourly, services, slotWindows, staff, staffCounters, ticketEvents, tickets } from '../../../src/db/schema';
import { runSeed } from '../../../src/seed';
import { resetDb } from '../../helpers/pg';

describe('seed', () => {
  beforeAll(resetDb);
  afterAll(async () => {
    await resetDb();
    await closeDb();
  });

  it('seeds the demo branch, is idempotent and supports --reset / --with-restaurant', async () => {
    const r = await runSeed({ historyDays: 28 });
    expect(r.skipped).toBe(false);
    const [b] = await db.select().from(branches).where(eq(branches.slug, 'csc-demo'));
    expect(b).toBeTruthy();

    const svcs = await db.select().from(services).where(eq(services.branchId, b!.id));
    expect(svcs.map((s) => s.tokenPrefix).sort()).toEqual(['A', 'G', 'U']);
    const U = svcs.find((s) => s.tokenPrefix === 'U')!;
    expect(U.config).toMatchObject({ mode: 'hybrid', avgServiceMinutes: 8, queue: { bookedToWalkInRatio: [2, 1] }, slots: { windowMinutes: 60, capacityPerWindow: 12 }, noShow: { policy: 'grace', graceMinutes: 10 } });
    expect(svcs.find((s) => s.tokenPrefix === 'A')!.config).toMatchObject({ mode: 'slots', avgServiceMinutes: 15, slots: { windowMinutes: 30, capacityPerWindow: 6 } });
    expect(svcs.find((s) => s.tokenPrefix === 'G')!.config).toMatchObject({ mode: 'walk_in', avgServiceMinutes: 4, noShow: { policy: 'push_back' } });

    expect(await db.select().from(counters).where(eq(counters.branchId, b!.id))).toHaveLength(4);
    expect((await db.select().from(counterServices)).length).toBe(7);
    expect((await db.select().from(staffCounters)).length).toBe(4);
    const st = await db.select().from(staff).where(eq(staff.branchId, b!.id));
    expect(st.map((s) => s.phone).sort()).toEqual(['+919000000001', '+919000000002', '+919000000003']);

    const nTickets = (await db.select({ n: sql<number>`count(*)::int` }).from(tickets))[0]!.n;
    const nEvents = (await db.select({ n: sql<number>`count(*)::int` }).from(ticketEvents))[0]!.n;
    expect(nTickets).toBeGreaterThan(2000);
    expect(nEvents).toBeGreaterThan(nTickets);
    expect((await db.select().from(slotWindows)).length).toBeGreaterThan(0);

    // U actual service time ~11 min vs configured 8 -> suggestion appears
    const [agg] = await db
      .select({ s: sql<number>`sum(service_sec_sum)::int`, c: sql<number>`sum(service_count)::int` })
      .from(serviceStatsHourly)
      .where(eq(serviceStatsHourly.serviceId, U.id));
    const actual = agg!.s / agg!.c / 60;
    expect(actual).toBeGreaterThan(10);
    expect(actual).toBeLessThan(12);
    expect(suggestAvgServiceMinutes(8, agg!.s, agg!.c)).toBeGreaterThanOrEqual(10);

    // idempotent without --reset
    const again = await runSeed();
    expect(again.skipped).toBe(true);
    expect((await db.select({ n: sql<number>`count(*)::int` }).from(tickets))[0]!.n).toBe(nTickets);

    // reset + restaurant
    const r2 = await runSeed({ reset: true, withRestaurant: true, historyDays: 3 });
    expect(r2.skipped).toBe(false);
    expect((await db.select().from(branches)).map((x) => x.slug).sort()).toEqual(['csc-demo', 'demo-bistro']);
    expect((await db.select({ n: sql<number>`count(*)::int` }).from(tickets))[0]!.n).toBeLessThan(nTickets);
  });
});
