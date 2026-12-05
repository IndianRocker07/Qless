import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeDb } from '../../../src/db/client';
import { sentJobsLog } from '../../../src/jobs/boss';
import { clearPublishedLog, publishedLog } from '../../../src/realtime/publisher';
import { insertStaff } from '../../helpers/factories';
import { resetDb } from '../../helpers/pg';
import * as q from '../../../src/usecases/queue';
import { ctxOf, insertTicket, reload, reloadCounter, runtimeOf, setup } from './util';

const next = (s: { minion: any; counter: { id: string } }, expected: string | null, serviceId?: string) =>
  q.callNext(s.minion, s.counter.id, { expectedCurrentTicketId: expected, serviceId });

describe('call next', () => {
  beforeAll(resetDb);
  afterAll(closeDb);

  it('next -> called; next again completes previous; then empty', async () => {
    const s = await setup();
    const a = await insertTicket(s.branch, s.service, { key: 1000 });
    const b = await insertTicket(s.branch, s.service, { key: 2000 });
    await q.openCounter(s.minion, s.counter.id);
    clearPublishedLog();
    sentJobsLog.length = 0;

    const r1 = await next(s, null);
    expect(r1.outcome).toBe('called');
    expect(r1.called?.id).toBe(a.id);
    expect(r1.completed).toBeUndefined();
    expect(r1.console.current?.id).toBe(a.id);
    expect(r1.console.upNext.map((t) => t.id)).toEqual([b.id]);
    expect((await reload(a)).status).toBe('called');
    expect((await reload(a)).positionKey).toBeNull();
    expect((await reloadCounter(s.counter.id)).currentTicketId).toBe(a.id);
    expect(publishedLog.map((m) => m.event)).toEqual(expect.arrayContaining(['queue.updated', 'ticket.updated', 'counter.updated']));
    expect(sentJobsLog.map((j) => j.name)).toEqual(expect.arrayContaining(['notify.direct', 'notify.evaluate']));

    const r2 = await next(s, a.id);
    expect(r2.outcome).toBe('called');
    expect(r2.completed?.id).toBe(a.id);
    expect(r2.completed?.status).toBe('served');
    expect(r2.called?.id).toBe(b.id);
    expect(r2.console.stats.servedToday).toBe(1);
    const served = await reload(a);
    expect(served.servedBy).toBe(s.minion.id);
    expect(served.completedAt).not.toBeNull();

    const r3 = await next(s, b.id);
    expect(r3.outcome).toBe('empty');
    expect(r3.completed?.id).toBe(b.id);
    expect(r3.console.current).toBeNull();
    expect((await reloadCounter(s.counter.id)).currentTicketId).toBeNull();
    // empty again with nothing current
    expect((await next(s, null)).outcome).toBe('empty');
  });

  it('stale double-tap returns outcome stale and changes nothing', async () => {
    const s = await setup();
    const a = await insertTicket(s.branch, s.service, { key: 1 });
    await insertTicket(s.branch, s.service, { key: 2 });
    await q.openCounter(s.minion, s.counter.id);
    await next(s, null);
    const r = await next(s, null); // stale: counter already has `a`
    expect(r.outcome).toBe('stale');
    expect(r.console.current?.id).toBe(a.id);
    expect((await reload(a)).status).toBe('called');
  });

  it('notify.direct called is skipped when onCalled=false', async () => {
    const s = await setup({ services: [{ config: { notifications: { onCalled: false } } as any }] });
    await insertTicket(s.branch, s.service);
    await q.openCounter(s.minion, s.counter.id);
    sentJobsLog.length = 0;
    await next(s, null);
    expect(sentJobsLog.some((j) => j.name === 'notify.direct')).toBe(false);
  });

  it('hybrid ratio 2:1 ordering across calls', async () => {
    const s = await setup({ services: [{ config: { mode: 'hybrid', queue: { bookedToWalkInRatio: [2, 1] } } as any }] });
    const B = [] as any[];
    const W = [] as any[];
    for (let i = 0; i < 4; i++) B.push(await insertTicket(s.branch, s.service, { lane: 'booked', key: 100 + i, label: `B${i + 1}` }));
    for (let i = 0; i < 3; i++) W.push(await insertTicket(s.branch, s.service, { lane: 'walk_in', key: 1 + i, label: `W${i + 1}` }));
    await q.openCounter(s.minion, s.counter.id);
    const first = await next(s, null);
    // projected order shown in console matches what will be called
    const projected = [first.called!.tokenLabel, ...first.console.upNext.map((t) => t.tokenLabel)];
    const order: string[] = [first.called!.tokenLabel];
    let cur = first.called!.id;
    for (;;) {
      const r = await next(s, cur);
      if (r.outcome !== 'called') break;
      order.push(r.called!.tokenLabel);
      cur = r.called!.id;
    }
    expect(order).toEqual(['B1', 'B2', 'W1', 'B3', 'B4', 'W2', 'W3']);
    expect(projected).toEqual(order);
  });

  it('multiple services are merged oldest-first; closed services excluded', async () => {
    const s = await setup({ services: [{ tokenPrefix: 'A' }, { tokenPrefix: 'B' }, { tokenPrefix: 'C', status: 'closed' }] });
    const [sa, sb, sc] = s.services as [any, any, any];
    const a1 = await insertTicket(s.branch, sa, { key: 100 });
    const b1 = await insertTicket(s.branch, sb, { key: 200 });
    const a2 = await insertTicket(s.branch, sa, { key: 300 });
    const b2 = await insertTicket(s.branch, sb, { key: 400 });
    await insertTicket(s.branch, sc, { key: 1 });
    await q.openCounter(s.minion, s.counter.id);
    const first = await next(s, null);
    expect(first.called?.id).toBe(a1.id);
    expect(first.console.upNext.map((t) => t.id)).toEqual([b1.id, a2.id, b2.id]);
    const ids = [first.called!.id];
    let cur = first.called!.id;
    for (;;) {
      const r = await next(s, cur);
      if (r.outcome !== 'called') break;
      ids.push(r.called!.id);
      cur = r.called!.id;
    }
    expect(ids).toEqual([a1.id, b1.id, a2.id, b2.id]);
  });

  it('serviceId needs canChooseService and must be on the counter', async () => {
    const s = await setup({ services: [{ tokenPrefix: 'A' }, { tokenPrefix: 'B' }] });
    const [sa, sb] = s.services as [any, any];
    await insertTicket(s.branch, sa, { key: 1 });
    const b1 = await insertTicket(s.branch, sb, { key: 2 });
    await q.openCounter(s.minion, s.counter.id);
    await expect(next(s, null, sb.id)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const chooser = ctxOf(await insertStaff(s.branch.id, { permissions: { canChooseService: true }, counterIds: [s.counter.id] }));
    await q.closeCounter(s.minion, s.counter.id);
    await q.openCounter(chooser, s.counter.id);
    const r = await q.callNext(chooser, s.counter.id, { serviceId: sb.id, expectedCurrentTicketId: null });
    expect(r.called?.id).toBe(b1.id);
  });

  it('cycle + version advance on runtime', async () => {
    const s = await setup({ services: [{ config: { mode: 'hybrid', queue: { bookedToWalkInRatio: [1, 1] } } as any }] });
    await insertTicket(s.branch, s.service, { lane: 'booked', key: 1 });
    await insertTicket(s.branch, s.service, { lane: 'walk_in', key: 2 });
    await q.openCounter(s.minion, s.counter.id);
    const v0 = Number((await runtimeOf(s.service.id))?.version ?? 0);
    await next(s, null);
    const rt = (await runtimeOf(s.service.id))!;
    expect([rt.bookedInCycle, rt.walkInInCycle]).toEqual([1, 0]);
    expect(Number(rt.version)).toBeGreaterThan(v0);
  });

  it('callSpecific: FORBIDDEN without canCallOutOfOrder; works with it; completes current', async () => {
    const s = await setup();
    const a = await insertTicket(s.branch, s.service, { key: 1 });
    const b = await insertTicket(s.branch, s.service, { key: 2 });
    const c = await insertTicket(s.branch, s.service, { key: 3 });
    await q.openCounter(s.minion, s.counter.id);
    expect(() => q.callSpecific(s.minion, s.counter.id, c.id, { expectedCurrentTicketId: null })).toThrowError(/permission/i);
    const r0 = await next(s, null);
    expect(r0.called?.id).toBe(a.id);
    // admin may call out of order
    const r = await q.callSpecific(s.admin, s.counter.id, c.id, { expectedCurrentTicketId: a.id });
    expect(r.outcome).toBe('called');
    expect(r.called?.id).toBe(c.id);
    expect(r.completed?.id).toBe(a.id);
    expect(r.console.upNext.map((t) => t.id)).toEqual([b.id]);
    // not waiting anymore -> invalid transition
    await expect(q.callSpecific(s.admin, s.counter.id, a.id, { expectedCurrentTicketId: c.id })).rejects.toMatchObject({ code: 'INVALID_STATE_TRANSITION' });
    // stale
    expect((await q.callSpecific(s.admin, s.counter.id, b.id, { expectedCurrentTicketId: null })).outcome).toBe('stale');

    const perm = ctxOf(await insertStaff(s.branch.id, { permissions: { canCallOutOfOrder: true }, counterIds: [s.counter.id] }));
    await q.closeCounter(s.admin, s.counter.id);
    await q.openCounter(perm, s.counter.id);
    const r2 = await q.callSpecific(perm, s.counter.id, b.id, { expectedCurrentTicketId: c.id });
    expect(r2.called?.id).toBe(b.id);
  });

  it('complete without calling next', async () => {
    const s = await setup();
    const a = await insertTicket(s.branch, s.service, { key: 1 });
    const b = await insertTicket(s.branch, s.service, { key: 2 });
    await q.openCounter(s.minion, s.counter.id);
    await next(s, null);
    const r = await q.completeTicket(s.minion, a.id);
    expect(r.console.current).toBeNull();
    expect(r.console.upNext.map((t) => t.id)).toEqual([b.id]);
    expect((await reload(a)).status).toBe('served');
    await expect(q.completeTicket(s.minion, a.id)).rejects.toMatchObject({ code: 'INVALID_STATE_TRANSITION' });
  });

  it('other-branch ticket -> 404', async () => {
    const s = await setup();
    const s2 = await setup();
    const t = await insertTicket(s2.branch, s2.service);
    await expect(q.completeTicket(s.admin, t.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(q.skipTicket(s.admin, t.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await q.openCounter(s.admin, s.counter.id);
    await expect(q.callSpecific(s.admin, s.counter.id, t.id, { expectedCurrentTicketId: null })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('console upNext is capped at 10 and counts per lane', async () => {
    const s = await setup();
    for (let i = 0; i < 12; i++) await insertTicket(s.branch, s.service, { key: i + 1 });
    await insertTicket(s.branch, s.service, { lane: 'booked', key: 50 });
    await q.openCounter(s.minion, s.counter.id);
    const con = await q.getConsole(s.minion, s.counter.id);
    expect(con.upNext).toHaveLength(10);
    expect(con.services[0]).toMatchObject({ waitingCount: 13, bookedWaitingCount: 1, walkInWaitingCount: 12 });
  });

  it('searchTickets by token label and last-4 phone (today, this branch)', async () => {
    const s = await setup();
    const s2 = await setup();
    const t = await insertTicket(s.branch, s.service, { status: 'booked', lane: null, phone: '+919876541234', label: 'A-042' });
    await insertTicket(s.branch, s.service, { phone: '+919876540000', label: 'A-043' });
    await insertTicket(s2.branch, s2.service, { phone: '+919876541234', label: 'A-042' });
    const byLabel = await q.searchTickets(s.minion, 'a-042');
    expect(byLabel.map((x) => x.id)).toEqual([t.id]);
    const byPhone = await q.searchTickets(s.minion, '1234');
    expect(byPhone.map((x) => x.id)).toEqual([t.id]);
    expect(byPhone[0]!.phoneLast4).toBe('1234');
    expect(JSON.stringify(byPhone)).not.toContain('+9198765');
    expect(await q.searchTickets(s.minion, '9999')).toEqual([]);
  });
});
