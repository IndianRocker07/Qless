import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, db } from '../../../src/db/client';
import { counterSessions, counters, serviceStatsHourly, ticketEvents, tickets } from '../../../src/db/schema';
import { sentJobsLog } from '../../../src/jobs/boss';
import { handlers } from '../../../src/jobs/registry';
import { now } from '../../../src/lib/time';
import { publishedLog, clearPublishedLog } from '../../../src/realtime/publisher';
import { closeDay } from '../../../src/usecases/dayClose';
import { rollupAllStats, rollupStats } from '../../../src/usecases/stats';
import { addDays, localDate } from '@qless/shared';
import { insertBranch, insertCounter, insertService, insertStaff } from '../../helpers/factories';
import { resetDb } from '../../helpers/pg';
import { insertTicket } from './_helpers';

const everyDay = (s: string, e: string) => {
  const d = [{ start: s, end: e }];
  return { mon: d, tue: d, wed: d, thu: d, fri: d, sat: d, sun: d };
};

describe('day.close', () => {
  beforeEach(resetDb);
  afterAll(closeDb);

  it('expires open tickets, auto-serves called ones and closes counters/sessions once the day is over', async () => {
    const branch = await insertBranch({ settings: { operatingHours: everyDay('00:00', '00:01') } as never });
    const svc = await insertService(branch, { config: { mode: 'walk_in' } as never });
    const st = await insertStaff(branch.id);
    const counter = await insertCounter(branch.id, { serviceIds: [svc.id], status: 'open' });
    const [session] = await db.insert(counterSessions).values({ counterId: counter.id, staffId: st.id, openedAt: new Date(now().getTime() - 25 * 3_600_000) }).returning();
    const waiting = await insertTicket(branch, svc, { status: 'waiting' });
    const booked = await insertTicket(branch, svc, { status: 'booked', lane: null, positionKey: null, source: 'booking' });
    const skipped = await insertTicket(branch, svc, { status: 'skipped', lane: null, positionKey: null });
    const called = await insertTicket(branch, svc, { status: 'called', lane: null, positionKey: null, counterId: counter.id, calledAt: now() });
    const served = await insertTicket(branch, svc, { status: 'served', lane: null, positionKey: null });
    await db.update(counters).set({ currentTicketId: called.id }).where(eq(counters.id, counter.id));

    clearPublishedLog();
    sentJobsLog.length = 0;
    const r = await closeDay();
    expect(r).toMatchObject({ expired: 3, served: 1, countersClosed: 1 });

    const status = async (id: string) => (await db.select().from(tickets).where(eq(tickets.id, id)))[0]!;
    for (const t of [waiting, booked, skipped]) {
      const row = await status(t.id);
      expect(row.status).toBe('expired');
      expect(row.completedAt).not.toBeNull();
    }
    expect((await status(called.id)).status).toBe('served');
    expect((await status(served.id)).status).toBe('served');
    const ev = await db.select().from(ticketEvents).where(eq(ticketEvents.ticketId, called.id));
    expect(ev[0]).toMatchObject({ type: 'served', data: { autoClosed: true } });

    const [c] = await db.select().from(counters).where(eq(counters.id, counter.id));
    expect(c).toMatchObject({ status: 'closed', currentTicketId: null, currentStaffId: null });
    expect((await db.select().from(counterSessions).where(eq(counterSessions.id, session!.id)))[0]!.closedAt).not.toBeNull();
    expect(sentJobsLog.filter((j) => j.name === 'notify.direct' && (j.data as { trigger: string }).trigger === 'ended')).toHaveLength(3);
    expect(publishedLog.some((m) => m.event === 'queue.updated')).toBe(true);
    expect(publishedLog.some((m) => m.event === 'counter.updated')).toBe(true);

    expect(await closeDay()).toMatchObject({ expired: 0, served: 0, countersClosed: 0 });
    await handlers['day.close']({});
  });

  it('leaves today alone before day end but closes past dates', async () => {
    const branch = await insertBranch({ settings: { operatingHours: everyDay('00:00', '23:59') } as never });
    const svc = await insertService(branch, { config: { mode: 'walk_in' } as never });
    const today = await insertTicket(branch, svc, { status: 'waiting' });
    const old = await insertTicket(branch, svc, { status: 'waiting', localDate: addDays(localDate(now(), branch.timezone), -1) });
    await closeDay();
    const get = async (id: string) => (await db.select().from(tickets).where(eq(tickets.id, id)))[0]!.status;
    expect(await get(old.id)).toBe('expired');
    expect(await get(today.id)).toBe('waiting');
  });
});

describe('stats.rollup', () => {
  beforeEach(resetDb);
  afterAll(closeDb);

  it('aggregates events into hourly buckets, idempotently', async () => {
    const branch = await insertBranch();
    const svc = await insertService(branch);
    const X = now().getTime() - 5 * 60_000;
    const at = (minAgo: number) => new Date(X - minAgo * 60_000);
    // walk-in served: wait 10 min, service 12 min
    await insertTicket(branch, svc, {
      status: 'served', joinedAt: at(30), calledAt: at(20), completedAt: at(8),
      events: [{ type: 'created', at: at(30) }, { type: 'called', at: at(20) }, { type: 'served', at: at(8) }],
    });
    // booking, checked in, no show: wait (checked_in -> called) 10 min
    await insertTicket(branch, svc, {
      status: 'no_show', source: 'booking', lane: 'booked', joinedAt: at(180), checkedInAt: at(25), calledAt: at(15), completedAt: at(5),
      events: [{ type: 'booked', at: at(180) }, { type: 'checked_in', at: at(25) }, { type: 'called', at: at(15) }, { type: 'no_show', at: at(5) }],
    });
    // cancelled
    await insertTicket(branch, svc, { status: 'cancelled', joinedAt: at(40), completedAt: at(35), events: [{ type: 'created', at: at(40) }, { type: 'cancelled', at: at(35) }] });
    // auto-closed served: counted as served but excluded from service-time
    await insertTicket(branch, svc, {
      status: 'served', joinedAt: at(50), calledAt: at(45), completedAt: at(1),
      events: [{ type: 'created', at: at(50) }, { type: 'served', at: at(1), data: { autoClosed: true } }],
    });

    const sum = async () => {
      const rows = await db.select().from(serviceStatsHourly).where(eq(serviceStatsHourly.serviceId, svc.id));
      const t = { joined: 0, booked: 0, served: 0, noShow: 0, cancelled: 0, waitSecSum: 0, waitCount: 0, serviceSecSum: 0, serviceCount: 0 };
      for (const r of rows) for (const k of Object.keys(t) as Array<keyof typeof t>) t[k] += Number(r[k]);
      return t;
    };
    await rollupStats({ fromHoursAgo: 6 });
    const expected = { joined: 3, booked: 1, served: 2, noShow: 1, cancelled: 1, waitSecSum: 600 + 600 + 300, waitCount: 3, serviceSecSum: 12 * 60, serviceCount: 1 };
    expect(await sum()).toEqual(expected);
    await rollupStats({ fromHoursAgo: 6 });
    expect(await sum()).toEqual(expected);
    await handlers['stats.rollup']({});
    expect(await sum()).toEqual(expected);
    // full history variant gives the same numbers
    await rollupAllStats();
    expect(await sum()).toEqual(expected);
  });
});
