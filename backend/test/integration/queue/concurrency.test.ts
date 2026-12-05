import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { closeDb, db } from '../../../src/db/client';
import { tickets } from '../../../src/db/schema';
import { resetDb } from '../../helpers/pg';
import { insertCounter, insertStaff } from '../../helpers/factories';
import * as q from '../../../src/usecases/queue';
import { ctxOf, insertTicket, setup } from './util';

describe('call next concurrency', () => {
  beforeAll(resetDb);
  afterAll(closeDb);

  it('2 counters x 50 sequential-chained next calls in parallel: no ticket called twice', async () => {
    const s = await setup({ services: [{}] });
    const c2 = await insertCounter(s.branch.id, { serviceIds: [s.service.id] });
    const m2 = ctxOf(await insertStaff(s.branch.id, { counterIds: [c2.id] }));
    const N = 60;
    for (let i = 0; i < N; i++) await insertTicket(s.branch, s.service, { key: 1000 + i });
    await q.openCounter(s.minion, s.counter.id);
    await q.openCounter(m2, c2.id);

    const worker = async (staff: typeof m2, counterId: string) => {
      const called: string[] = [];
      let cur: string | null = null;
      for (let i = 0; i < 50; i++) {
        const r = await q.callNext(staff, counterId, { expectedCurrentTicketId: cur });
        expect(r.outcome === 'called' || r.outcome === 'empty').toBe(true);
        if (r.outcome === 'called') {
          called.push(r.called!.id);
          cur = r.called!.id;
        } else cur = null;
      }
      return called;
    };
    const [a, b] = await Promise.all([worker(s.minion, s.counter.id), worker(m2, c2.id)]);
    const all = [...a, ...b];
    expect(new Set(all).size).toBe(all.length);
    expect(all).toHaveLength(N);
    expect(a.length).toBeGreaterThan(0);
    expect(b.length).toBeGreaterThan(0);
    const rows = await db.select().from(tickets).where(eq(tickets.serviceId, s.service.id));
    expect(rows.every((r) => r.status === 'served' || r.status === 'called')).toBe(true);
    expect(rows.filter((r) => r.status === 'served' || r.status === 'called')).toHaveLength(N);
  });

  it('2 counters x 50 truly parallel next calls (same expected) -> exactly one call per counter, rest stale', async () => {
    const s = await setup();
    const c2 = await insertCounter(s.branch.id, { serviceIds: [s.service.id] });
    const m2 = ctxOf(await insertStaff(s.branch.id, { counterIds: [c2.id] }));
    for (let i = 0; i < 60; i++) await insertTicket(s.branch, s.service, { key: 1000 + i });
    await q.openCounter(s.minion, s.counter.id);
    await q.openCounter(m2, c2.id);
    const results = await Promise.all([
      ...Array.from({ length: 50 }, () => q.callNext(s.minion, s.counter.id, { expectedCurrentTicketId: null })),
      ...Array.from({ length: 50 }, () => q.callNext(m2, c2.id, { expectedCurrentTicketId: null })),
    ]);
    const called = results.filter((r) => r.outcome === 'called');
    expect(called).toHaveLength(2);
    expect(results.filter((r) => r.outcome === 'stale')).toHaveLength(98);
    expect(new Set(called.map((r) => r.called!.id)).size).toBe(2);
    expect((await db.select().from(tickets).where(eq(tickets.status, 'called'))).length).toBe(2);
  });

  it('multi-service overlapping counters: no deadlock and distinct tickets', async () => {
    const s = await setup({ services: [{ tokenPrefix: 'A' }, { tokenPrefix: 'B' }, { tokenPrefix: 'C' }] });
    const [sa, sb, sc] = s.services as [any, any, any];
    // counter 1 serves A,B,C (from setup); counter 2 serves C,B ; counter 3 serves A,C
    const c2 = await insertCounter(s.branch.id, { serviceIds: [sc.id, sb.id] });
    const c3 = await insertCounter(s.branch.id, { serviceIds: [sa.id, sc.id] });
    const m2 = ctxOf(await insertStaff(s.branch.id, { counterIds: [c2.id] }));
    const m3 = ctxOf(await insertStaff(s.branch.id, { counterIds: [c3.id] }));
    let total = 0;
    for (const svc of [sa, sb, sc]) for (let i = 0; i < 20; i++, total++) await insertTicket(s.branch, svc, { key: 1000 + total });
    await q.openCounter(s.minion, s.counter.id);
    await q.openCounter(m2, c2.id);
    await q.openCounter(m3, c3.id);
    const worker = async (staff: typeof m2, counterId: string) => {
      const called: string[] = [];
      let cur: string | null = null;
      for (let i = 0; i < 40; i++) {
        const r = await q.callNext(staff, counterId, { expectedCurrentTicketId: cur });
        if (r.outcome === 'called') {
          called.push(r.called!.id);
          cur = r.called!.id;
        } else cur = null;
      }
      return called;
    };
    const res = await Promise.all([worker(s.minion, s.counter.id), worker(m2, c2.id), worker(m3, c3.id)]);
    const all = res.flat();
    expect(new Set(all).size).toBe(all.length);
    expect(all).toHaveLength(total);
  });
});
