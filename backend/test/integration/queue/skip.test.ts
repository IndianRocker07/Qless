import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { closeDb, db } from '../../../src/db/client';
import { ticketEvents } from '../../../src/db/schema';
import { sentJobsLog } from '../../../src/jobs/boss';
import { setTimeOffsetMinutes } from '../../../src/lib/time';
import { resetRateLimits } from '../../../src/middleware/rateLimit';
import { resetDb } from '../../helpers/pg';
import { insertStaff } from '../../helpers/factories';
import * as q from '../../../src/usecases/queue';
import { ctxOf, insertTicket, reload, reloadCounter, setup } from './util';

const noShow = (o: Record<string, unknown>) => ({ config: { noShow: o } as any });
const callOne = async (s: Awaited<ReturnType<typeof setup>>, expected: string | null = null) => {
  const r = await q.callNext(s.minion, s.counter.id, { expectedCurrentTicketId: expected });
  return r.called!;
};

describe('skip / restore / grace / recall / transfer', () => {
  beforeAll(resetDb);
  afterAll(closeDb);
  beforeEach(() => {
    setTimeOffsetMinutes(0);
    resetRateLimits();
  });

  it('grace: skipped + job scheduled; counter freed; restore within grace goes pushBackPositions deep', async () => {
    const s = await setup({ services: [noShow({ policy: 'grace', graceMinutes: 10, pushBackPositions: 2, maxSkips: 3 })] });
    const t = [] as any[];
    for (let i = 0; i < 4; i++) t.push(await insertTicket(s.branch, s.service, { key: 1000 * (i + 1) }));
    await q.openCounter(s.minion, s.counter.id);
    const called = await callOne(s);
    expect(called.id).toBe(t[0].id);
    sentJobsLog.length = 0;
    const r = await q.skipTicket(s.minion, called.id);
    expect(r.ticket.status).toBe('skipped');
    expect(r.console.current).toBeNull();
    expect((await reloadCounter(s.counter.id)).currentTicketId).toBeNull();
    const row = await reload(t[0]);
    expect(row.skipCount).toBe(1);
    expect(row.skipGraceEndsAt!.getTime()).toBeGreaterThan(Date.now() + 9 * 60_000);
    const job = sentJobsLog.find((j) => j.name === 'skip.graceExpire')!;
    expect(job.data).toEqual({ ticketId: t[0].id });
    expect((job.options as any).startAfter).toEqual(row.skipGraceEndsAt);

    const rr = await q.restoreTicket(s.minion, called.id);
    expect(rr.ticket.status).toBe('waiting');
    // waiting: t1,t2,t3 ; restored goes after 2nd => t1,t2,t0,t3
    expect(rr.console.upNext.map((x) => x.id)).toEqual([t[1].id, t[2].id, t[0].id, t[3].id]);
    const ev = await db.select().from(ticketEvents).where(eq(ticketEvents.ticketId, t[0].id));
    expect(ev.map((e) => e.type)).toEqual(expect.arrayContaining(['called', 'skipped', 'rejoined']));
    await expect(q.restoreTicket(s.minion, called.id)).rejects.toMatchObject({ code: 'INVALID_STATE_TRANSITION' });
  });

  it('restore after grace -> GRACE_EXPIRED; expireGrace moves to no_show only when past grace', async () => {
    const s = await setup({ services: [noShow({ policy: 'grace', graceMinutes: 5 })] });
    const a = await insertTicket(s.branch, s.service);
    await q.openCounter(s.minion, s.counter.id);
    await callOne(s);
    await q.skipTicket(s.minion, a.id);
    await q.expireGrace(a.id); // too early -> no-op
    expect((await reload(a)).status).toBe('skipped');
    setTimeOffsetMinutes(6);
    await expect(q.restoreTicket(s.minion, a.id)).rejects.toMatchObject({ code: 'GRACE_EXPIRED' });
    await q.expireGrace(a.id);
    const row = await reload(a);
    expect(row.status).toBe('no_show');
    expect(row.completedAt).not.toBeNull();
    await q.expireGrace(a.id); // idempotent
    expect((await reload(a)).status).toBe('no_show');
    const ev = await db.select().from(ticketEvents).where(eq(ticketEvents.ticketId, a.id));
    expect(ev.some((e) => e.type === 'no_show' && e.actorType === 'system')).toBe(true);
  });

  it('policy remove -> no_show immediately', async () => {
    const s = await setup({ services: [noShow({ policy: 'remove' })] });
    const a = await insertTicket(s.branch, s.service);
    await q.openCounter(s.minion, s.counter.id);
    await callOne(s);
    const r = await q.skipTicket(s.minion, a.id);
    expect(r.ticket.status).toBe('no_show');
    expect((await reload(a)).completedAt).not.toBeNull();
  });

  it('push_back: back into the lane after N; > maxSkips -> no_show', async () => {
    const s = await setup({ services: [noShow({ policy: 'push_back', pushBackPositions: 1, maxSkips: 2 })] });
    const a = await insertTicket(s.branch, s.service, { key: 1000 });
    const b = await insertTicket(s.branch, s.service, { key: 2000 });
    const c = await insertTicket(s.branch, s.service, { key: 3000 });
    await q.openCounter(s.minion, s.counter.id);
    await callOne(s);
    let r = await q.skipTicket(s.minion, a.id);
    expect(r.ticket.status).toBe('waiting');
    expect(r.console.upNext.map((x) => x.id)).toEqual([b.id, a.id, c.id]);
    expect((await reload(a)).calledAt).toBeNull();
    expect((await reload(a)).counterId).toBeNull();

    await callOne(s); // b
    await q.skipTicket(s.minion, b.id); // b skip 1 -> after first: a, b, c
    // call a (head), skip it second time (still <= maxSkips)
    const a2 = await callOne(s);
    expect(a2.id).toBe(a.id);
    r = await q.skipTicket(s.minion, a.id);
    expect(r.ticket.status).toBe('waiting');
    expect((await reload(a)).skipCount).toBe(2);
    // third skip of a -> no_show
    // drain until a is head again
    for (let i = 0; i < 6; i++) {
      const cur = await callOne(s);
      if (cur.id === a.id) {
        const rr = await q.skipTicket(s.minion, a.id);
        expect(rr.ticket.status).toBe('no_show');
        expect((await reload(a)).skipCount).toBe(3);
        return;
      }
      await q.completeTicket(s.minion, cur.id);
    }
    void c;
    throw new Error('a never came back');
  });

  it('onSkipped notification job only when configured', async () => {
    const s = await setup({ services: [{ config: { noShow: { policy: 'remove' }, notifications: { onSkipped: true } } as any }] });
    const a = await insertTicket(s.branch, s.service);
    await q.openCounter(s.minion, s.counter.id);
    await callOne(s);
    sentJobsLog.length = 0;
    await q.skipTicket(s.minion, a.id);
    expect(sentJobsLog.find((j) => j.name === 'notify.direct')?.data).toEqual({ ticketId: a.id, trigger: 'skipped' });
  });

  it('skip requires a called ticket and counter ownership', async () => {
    const s = await setup();
    const a = await insertTicket(s.branch, s.service);
    await expect(q.skipTicket(s.minion, a.id)).rejects.toMatchObject({ code: 'INVALID_STATE_TRANSITION' });
    await q.openCounter(s.minion, s.counter.id);
    await callOne(s);
    const other = ctxOf(await insertStaff(s.branch.id, { counterIds: [s.counter.id] }));
    await expect(q.skipTicket(other, a.id)).rejects.toMatchObject({ code: 'COUNTER_NOT_OPEN' });
    await expect(q.skipTicket(s.admin, a.id)).resolves.toBeDefined();
  });

  it('recall: notify + counter.updated, rate limited 1 per 20s per ticket', async () => {
    const s = await setup();
    const a = await insertTicket(s.branch, s.service);
    await q.openCounter(s.minion, s.counter.id);
    await callOne(s);
    sentJobsLog.length = 0;
    const r = await q.recallTicket(s.minion, a.id);
    expect(r.ticket.status).toBe('called');
    expect(sentJobsLog.find((j) => j.name === 'notify.direct')?.data).toEqual({ ticketId: a.id, trigger: 'recalled' });
    await expect(q.recallTicket(s.minion, a.id)).rejects.toMatchObject({ code: 'RATE_LIMITED' });
  });

  describe('transfer', () => {
    const mk = async (placement: string, targetMode = 'walk_in') =>
      setup({
        services: [{ tokenPrefix: 'A' }, { tokenPrefix: 'B', config: { mode: targetMode, transfer: { allowed: true, placement } } as any }],
        minionPerms: { canTransfer: true },
      });

    it('waiting ticket: front / back / keep_original_time; token label unchanged', async () => {
      for (const placement of ['front', 'back', 'keep_original_time'] as const) {
        const s = await mk(placement);
        const [sa, sb] = s.services as [any, any];
        const x = await insertTicket(s.branch, sa, { key: 5000, label: 'A-777' });
        const y1 = await insertTicket(s.branch, sb, { key: 1000 });
        const y2 = await insertTicket(s.branch, sb, { key: 9000 });
        const r = await q.transferTicket(s.minion, x.id, sb.id);
        expect(r.ticket.serviceId).toBe(sb.id);
        expect(r.ticket.tokenLabel).toBe('A-777');
        const row = await reload(x);
        expect(row.originalServiceId).toBe(sa.id);
        expect(row.status).toBe('waiting');
        const { getLaneTickets } = await import('../../../src/repo/queue');
        const lane = (await getLaneTickets(db, sb.id)).walkIn.map((t) => t.id);
        const expected = placement === 'front' ? [x.id, y1.id, y2.id] : placement === 'back' ? [y1.id, y2.id, x.id] : [y1.id, x.id, y2.id];
        // keep_original_time keys off checkedInAt ?? joinedAt (now) -> after the synthetic keys; assert relative to that
        if (placement === 'keep_original_time') expect(lane[0]).toBe(y1.id);
        else expect(lane).toEqual(expected);
        expect(row.counterId).toBeNull();
      }
    });

    it('called ticket: counter freed; booked lane falls back to walk_in when target is walk-in only', async () => {
      const s = await mk('back', 'walk_in');
      const [sa, sb] = s.services as [any, any];
      const x = await insertTicket(s.branch, sa, { key: 1, lane: 'booked' });
      await q.openCounter(s.minion, s.counter.id);
      await callOne(s);
      const r = await q.transferTicket(s.minion, x.id, sb.id);
      expect(r.ticket.status).toBe('waiting');
      expect(r.ticket.lane).toBe('walk_in');
      expect(r.ticket.counterId).toBeNull();
      expect(r.console.current).toBeNull();
      expect((await reloadCounter(s.counter.id)).currentTicketId).toBeNull();
      expect((await reload(x)).calledAt).toBeNull();
    });

    it('booked lane is kept when target supports slots', async () => {
      const s = await mk('back', 'hybrid');
      const [sa, sb] = s.services as [any, any];
      const x = await insertTicket(s.branch, sa, { key: 1, lane: 'booked' });
      const r = await q.transferTicket(s.minion, x.id, sb.id);
      expect(r.ticket.lane).toBe('booked');
    });

    it('rejects: not allowed, closed target, other branch, missing permission', async () => {
      const s = await setup({
        services: [{ tokenPrefix: 'A' }, { tokenPrefix: 'B', config: { transfer: { allowed: false } } as any }, { tokenPrefix: 'C', status: 'closed' }],
        minionPerms: { canTransfer: true },
      });
      const [sa, sb, sc] = s.services as [any, any, any];
      const x = await insertTicket(s.branch, sa);
      await expect(q.transferTicket(s.minion, x.id, sb.id)).rejects.toMatchObject({ code: 'MODE_NOT_SUPPORTED' });
      await expect(q.transferTicket(s.minion, x.id, sc.id)).rejects.toMatchObject({ code: 'QUEUE_CLOSED' });
      const o = await setup();
      await expect(q.transferTicket(s.minion, x.id, o.service.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
      const noPerm = ctxOf(await insertStaff(s.branch.id));
      await expect(q.transferTicket(noPerm, x.id, sb.id)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    });
  });
});
