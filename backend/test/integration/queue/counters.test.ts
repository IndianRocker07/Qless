import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeDb, db } from '../../../src/db/client';
import { counterSessions } from '../../../src/db/schema';
import { createApp } from '../../../src/app';
import { bearer, mintToken } from '../../helpers/auth';
import { insertBranch, insertCounter, insertService, insertStaff, insertUser } from '../../helpers/factories';
import { resetDb } from '../../helpers/pg';
import * as q from '../../../src/usecases/queue';
import { ctxOf, insertTicket, reloadCounter, setup } from './util';

describe('counters', () => {
  beforeAll(resetDb);
  afterAll(closeDb);

  it('open -> COUNTER_IN_USE for other minion -> close -> reopen; creates sessions', async () => {
    const s = await setup();
    const other = ctxOf(await insertStaff(s.branch.id, { counterIds: [s.counter.id] }));
    const con = await q.openCounter(s.minion, s.counter.id);
    expect(con.counter.status).toBe('open');
    expect(con.services).toHaveLength(1);
    await expect(q.openCounter(other, s.counter.id)).rejects.toMatchObject({ code: 'COUNTER_IN_USE' });
    await expect(q.openCounter(s.admin, s.counter.id)).rejects.toMatchObject({ code: 'COUNTER_IN_USE' });
    // same staff re-opening is idempotent
    await q.openCounter(s.minion, s.counter.id);
    await q.closeCounter(s.minion, s.counter.id);
    expect((await reloadCounter(s.counter.id)).status).toBe('closed');
    await q.openCounter(other, s.counter.id);
    expect((await reloadCounter(s.counter.id)).currentStaffId).toBe(other.id);
    const sessions = await db.select().from(counterSessions);
    expect(sessions.filter((x) => x.counterId === s.counter.id)).toHaveLength(2);
    expect(sessions.filter((x) => x.closedAt === null)).toHaveLength(1);
  });

  it('admin force takes over; minion must be assigned to counter; other-branch counter is 404', async () => {
    const s = await setup();
    await q.openCounter(s.minion, s.counter.id);
    const con = await q.openCounter(s.admin, s.counter.id, true);
    expect(con.counter.status).toBe('open');
    expect((await reloadCounter(s.counter.id)).currentStaffId).toBe(s.admin.id);

    const unassigned = ctxOf(await insertStaff(s.branch.id));
    await expect(q.openCounter(unassigned, s.counter.id)).rejects.toMatchObject({ code: 'FORBIDDEN' });

    const s2 = await setup();
    await expect(q.openCounter(s.admin, s2.counter.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(q.getConsole(s.admin, s2.counter.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('close keeps a called ticket called; next opener sees it as current', async () => {
    const s = await setup();
    const t = await insertTicket(s.branch, s.service);
    await q.openCounter(s.minion, s.counter.id);
    const r = await q.callNext(s.minion, s.counter.id, { expectedCurrentTicketId: null });
    expect(r.called?.id).toBe(t.id);
    await q.closeCounter(s.minion, s.counter.id);
    const other = ctxOf(await insertStaff(s.branch.id, { counterIds: [s.counter.id] }));
    const con = await q.openCounter(other, s.counter.id);
    expect(con.current?.id).toBe(t.id);
    expect(con.current?.status).toBe('called');
  });

  it('pause blocks calling (COUNTER_NOT_OPEN); resume restores', async () => {
    const s = await setup();
    await insertTicket(s.branch, s.service);
    await expect(q.callNext(s.minion, s.counter.id, { expectedCurrentTicketId: null })).rejects.toMatchObject({ code: 'COUNTER_NOT_OPEN' });
    await q.openCounter(s.minion, s.counter.id);
    expect((await q.pauseCounter(s.minion, s.counter.id)).counter.status).toBe('paused');
    await expect(q.callNext(s.minion, s.counter.id, { expectedCurrentTicketId: null })).rejects.toMatchObject({ code: 'COUNTER_NOT_OPEN' });
    expect((await q.resumeCounter(s.minion, s.counter.id)).counter.status).toBe('open');
    expect((await q.callNext(s.minion, s.counter.id, { expectedCurrentTicketId: null })).outcome).toBe('called');
  });

  it('another minion cannot call on a counter it does not hold', async () => {
    const s = await setup();
    const other = ctxOf(await insertStaff(s.branch.id, { counterIds: [s.counter.id] }));
    await q.openCounter(s.minion, s.counter.id);
    await expect(q.callNext(other, s.counter.id, { expectedCurrentTicketId: null })).rejects.toMatchObject({ code: 'COUNTER_NOT_OPEN' });
    // admin may operate any open counter
    await insertTicket(s.branch, s.service);
    expect((await q.callNext(s.admin, s.counter.id, { expectedCurrentTicketId: null })).outcome).toBe('called');
  });

  describe('HTTP', () => {
    it('getStaffMe links invited staff by phone, lists allowed counters; NOT_STAFF otherwise', async () => {
      const app = createApp();
      const user = await insertUser({ phone: '+919833300001' });
      const token = await mintToken({ sub: user.id, phone: user.phone });
      let res = await app.request('/v1/staff/me', { headers: bearer(token) });
      expect(res.status).toBe(403);
      expect(((await res.json()) as any).error.code).toBe('NOT_STAFF');

      const branch = await insertBranch();
      const svc = await insertService(branch);
      const c1 = await insertCounter(branch.id, { name: 'C1', serviceIds: [svc.id] });
      await insertCounter(branch.id, { name: 'C2', serviceIds: [svc.id] });
      const m = await insertStaff(branch.id, { phone: user.phone, status: 'invited', counterIds: [c1.id] });
      res = await app.request('/v1/staff/me', { headers: bearer(token) });
      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.memberships).toHaveLength(1);
      expect(body.memberships[0]).toMatchObject({ staffId: m.id, role: 'minion', branch: { id: branch.id } });
      expect(body.memberships[0].counters.map((c: any) => c.name)).toEqual(['C1']);

      // linked now
      const { staff } = await import('../../../src/db/schema');
      const { eq } = await import('drizzle-orm');
      const [row] = await db.select().from(staff).where(eq(staff.id, m.id));
      expect(row!.userId).toBe(user.id);
      expect(row!.status).toBe('active');

      // admin sees all counters
      const adminUser = await insertUser({ phone: '+919833300002' });
      await insertStaff(branch.id, { role: 'admin', phone: adminUser.phone, userId: adminUser.id });
      res = await app.request('/v1/staff/me', { headers: bearer(await mintToken({ sub: adminUser.id, phone: adminUser.phone })) });
      expect(((await res.json()) as any).memberships[0].counters).toHaveLength(2);
    });

    it('minion endpoints: open/next/complete + permission checks', async () => {
      const app = createApp();
      const s = await setup();
      const user = await insertUser({ phone: '+919833300003' });
      const { staff } = await import('../../../src/db/schema');
      const { eq } = await import('drizzle-orm');
      await db.update(staff).set({ userId: user.id, phone: user.phone }).where(eq(staff.id, s.minion.id));
      const h = { ...bearer(await mintToken({ sub: user.id, phone: user.phone })), 'content-type': 'application/json' };
      const t1 = await insertTicket(s.branch, s.service);
      await insertTicket(s.branch, s.service);

      let res = await app.request(`/v1/minion/counters/${s.counter.id}/open`, { method: 'POST', headers: h });
      expect(res.status).toBe(200);
      res = await app.request(`/v1/minion/counters/${s.counter.id}/next`, { method: 'POST', headers: h, body: JSON.stringify({ expectedCurrentTicketId: null }) });
      expect(res.status).toBe(200);
      const next = (await res.json()) as any;
      expect(next.outcome).toBe('called');
      expect(next.called.id).toBe(t1.id);
      expect(next.called.phone).toBeUndefined();
      expect(next.called.phoneLast4).toMatch(/^\d{4}$/);

      res = await app.request(`/v1/minion/counters/${s.counter.id}/call/${t1.id}`, { method: 'POST', headers: h, body: JSON.stringify({ expectedCurrentTicketId: t1.id }) });
      expect(res.status).toBe(403);
      res = await app.request(`/v1/minion/tickets/${t1.id}/transfer`, { method: 'POST', headers: h, body: JSON.stringify({ toServiceId: s.service.id }) });
      expect(res.status).toBe(403);

      res = await app.request(`/v1/minion/tickets/${t1.id}/complete`, { method: 'POST', headers: h });
      expect(res.status).toBe(200);
      expect(((await res.json()) as any).console.current).toBeNull();
      res = await app.request(`/v1/minion/counters/${s.counter.id}/close`, { method: 'POST', headers: h });
      expect(res.status).toBe(204);
    });
  });
});
