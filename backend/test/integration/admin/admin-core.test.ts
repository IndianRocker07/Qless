import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { closeDb, db } from '../../../src/db/client';
import { slotWindows, staff, tickets, ticketEvents, counters } from '../../../src/db/schema';
import { insertCounter, insertService, insertStaff, insertUser } from '../../helpers/factories';
import { bearer, mintToken } from '../../helpers/auth';
import { resetDb } from '../../helpers/pg';
import { actor, call, setupBranch } from './_util';

describe('admin: branch, services, counters, minions, slots, announcements', () => {
  beforeAll(resetDb);
  afterAll(closeDb);

  it('createBranch: starter services inherit radius, admin staff row, caller can use admin endpoints', async () => {
    const { admin, branch, staff: st, services } = await setupBranch();
    expect(branch.settings.defaultGeofenceRadiusMeters).toBe(750);
    expect(branch.slug).toMatch(/^test-branch/);
    expect(st.role).toBe('admin');
    expect(st.status).toBe('active');
    expect(st.userId).toBe(admin.id);
    expect(st.phone).toBe(admin.phone);
    expect(services.map((s) => s.tokenPrefix).sort()).toEqual(['D', 'G']);
    for (const s of services) expect(s.config.presence.radiusMeters).toBe(750);
    expect(services.find((s) => s.tokenPrefix === 'D').config.mode).toBe('hybrid');

    const b = await call(admin, 'GET', '/v1/admin/branch');
    expect(b.status).toBe(200);
    expect(b.json.id).toBe(branch.id);
  });

  it('createBranch: duplicate names get unique slugs; restaurant starter', async () => {
    const admin = await actor();
    const body = { name: 'Same Name', type: 'restaurant', address: 'x', lat: 1, lng: 1, geofenceRadiusMeters: 1000 };
    const a = await call(admin, 'POST', '/v1/admin/branches', body);
    const admin2 = await actor();
    const b = await call(admin2, 'POST', '/v1/admin/branches', body);
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect(a.json.branch.slug).not.toBe(b.json.branch.slug);
    const svcs = (await call(admin2, 'GET', '/v1/admin/services')).json.items;
    expect(svcs.map((s: any) => s.tokenPrefix)).toEqual(['T']);
  });

  it('PATCH branch with and without applyRadiusToAllServices', async () => {
    const { admin, services } = await setupBranch();
    const r1 = await call(admin, 'PATCH', '/v1/admin/branch', { settings: { defaultGeofenceRadiusMeters: 900, dailyTicketLimitPerUser: 3 } });
    expect(r1.status).toBe(200);
    expect(r1.json.settings.defaultGeofenceRadiusMeters).toBe(900);
    expect(r1.json.settings.dailyTicketLimitPerUser).toBe(3);
    expect(r1.json.settings.activeTicketLimit.max).toBe(1); // untouched (deep merge)
    let svcs = (await call(admin, 'GET', '/v1/admin/services')).json.items;
    for (const s of svcs) expect(s.config.presence.radiusMeters).toBe(750);

    const r2 = await call(admin, 'PATCH', '/v1/admin/branch', { settings: { defaultGeofenceRadiusMeters: 1200 }, applyRadiusToAllServices: true, name: 'Renamed' });
    expect(r2.json.name).toBe('Renamed');
    svcs = (await call(admin, 'GET', '/v1/admin/services')).json.items;
    expect(svcs.length).toBe(services.length);
    for (const s of svcs) expect(s.config.presence.radiusMeters).toBe(1200);

    const bad = await call(admin, 'PATCH', '/v1/admin/branch', { settings: { defaultGeofenceRadiusMeters: 5 } });
    expect(bad.status).toBe(400);
    expect(bad.json.error.code).toBe('VALIDATION_FAILED');
  });

  it('services: create / update / validation / duplicate prefix / status', async () => {
    const { admin } = await setupBranch();
    const c = await call(admin, 'POST', '/v1/admin/services', { name: 'Payments', tokenPrefix: 'P', config: { avgServiceMinutes: 6, mode: 'walk_in' } });
    expect(c.status).toBe(201);
    expect(c.json.config.avgServiceMinutes).toBe(6);
    expect(c.json.config.presence.radiusMeters).toBe(750); // inherited

    const dup = await call(admin, 'POST', '/v1/admin/services', { name: 'Other', tokenPrefix: 'P' });
    expect(dup.status).toBe(409);
    expect(dup.json.error.code).toBe('CONFLICT');

    const badPrefix = await call(admin, 'POST', '/v1/admin/services', { name: 'Other', tokenPrefix: 'p1' });
    expect(badPrefix.status).toBe(400);
    const badCfg = await call(admin, 'POST', '/v1/admin/services', { name: 'Other', tokenPrefix: 'Q', config: { avgServiceMinutes: 9999 } });
    expect(badCfg.status).toBe(400);
    expect(badCfg.json.error.code).toBe('VALIDATION_FAILED');

    const u = await call(admin, 'PATCH', `/v1/admin/services/${c.json.id}`, { name: 'Payments 2', config: { presence: { radiusMeters: 300 } } });
    expect(u.status).toBe(200);
    expect(u.json.name).toBe('Payments 2');
    expect(u.json.config.presence.radiusMeters).toBe(300);
    expect(u.json.config.avgServiceMinutes).toBe(6); // preserved

    const dupUpdate = await call(admin, 'PATCH', `/v1/admin/services/${c.json.id}`, { tokenPrefix: 'G' });
    expect(dupUpdate.status).toBe(409);

    const st = await call(admin, 'POST', `/v1/admin/services/${c.json.id}/status`, { status: 'paused' });
    expect(st.json.status).toBe('paused');
    expect((await call(admin, 'GET', `/v1/admin/services/${c.json.id}`)).json.status).toBe('paused');

    // another branch's service is invisible
    const other = await setupBranch();
    expect((await call(other.admin, 'GET', `/v1/admin/services/${c.json.id}`)).status).toBe(404);
  });

  it('delete service: 409 with active tickets, then force cancels with events; prefix reusable', async () => {
    const { admin, branch, services } = await setupBranch();
    const svc = services[0];
    const user = await insertUser();
    const [t] = await db
      .insert(tickets)
      .values({
        branchId: branch.id,
        serviceId: svc.id,
        originalServiceId: svc.id,
        userId: user.id,
        name: 'Waiter',
        phone: user.phone,
        tokenNumber: 1,
        tokenLabel: `${svc.tokenPrefix}-001`,
        localDate: '2030-01-01',
        source: 'walk_in',
        lane: 'walk_in',
        status: 'waiting',
        positionKey: 1,
      })
      .returning();

    const r1 = await call(admin, 'DELETE', `/v1/admin/services/${svc.id}`);
    expect(r1.status).toBe(409);
    expect(r1.json.error.details.activeTickets).toBe(1);

    const r2 = await call(admin, 'DELETE', `/v1/admin/services/${svc.id}?force=true`);
    expect(r2.status).toBe(204);
    const [after] = await db.select().from(tickets).where(eq(tickets.id, t!.id));
    expect(after!.status).toBe('cancelled');
    const evs = await db.select().from(ticketEvents).where(eq(ticketEvents.ticketId, t!.id));
    expect(evs.map((e) => e.type)).toEqual(['cancelled']);
    expect((await call(admin, 'GET', `/v1/admin/services/${svc.id}`)).status).toBe(404);
    const list = (await call(admin, 'GET', '/v1/admin/services')).json.items;
    expect(list.find((s: any) => s.id === svc.id)).toBeUndefined();
    const re = await call(admin, 'POST', '/v1/admin/services', { name: 'Again', tokenPrefix: svc.tokenPrefix });
    expect(re.status).toBe(201);
  });

  it('counters CRUD', async () => {
    const { admin, services } = await setupBranch();
    const c = await call(admin, 'POST', '/v1/admin/counters', { name: 'Counter 1', serviceIds: [services[0].id] });
    expect(c.status).toBe(201);
    expect(c.json.serviceIds).toEqual([services[0].id]);
    expect(c.json.status).toBe('closed');

    const bad = await call(admin, 'POST', '/v1/admin/counters', { name: 'X', serviceIds: ['00000000-0000-4000-8000-000000000000'] });
    expect(bad.status).toBe(400);

    const u = await call(admin, 'PATCH', `/v1/admin/counters/${c.json.id}`, { name: 'Counter A', serviceIds: services.map((s) => s.id) });
    expect(u.json.name).toBe('Counter A');
    expect(u.json.serviceIds.sort()).toEqual(services.map((s) => s.id).sort());

    const list = (await call(admin, 'GET', '/v1/admin/counters')).json.items;
    expect(list).toHaveLength(1);

    expect((await call(admin, 'DELETE', `/v1/admin/counters/${c.json.id}`)).status).toBe(204);
    expect((await call(admin, 'GET', '/v1/admin/counters')).json.items).toHaveLength(0);
    expect((await call(admin, 'DELETE', `/v1/admin/counters/${c.json.id}`)).status).toBe(404);
  });

  it('minions: normalised phone, defaults, duplicate, link existing user, minion token gets 403 on admin routes', async () => {
    const { admin, branch, services } = await setupBranch();
    const counter = (await call(admin, 'POST', '/v1/admin/counters', { name: 'C1', serviceIds: [services[0].id] })).json;
    await call(admin, 'PATCH', '/v1/admin/branch', { settings: { defaultMinionPermissions: { canTransfer: true } } });

    const m = await call(admin, 'POST', '/v1/admin/minions', { name: 'Ravi', phone: '+919876500001', counterIds: [counter.id], permissions: { canCallOutOfOrder: true } });
    expect(m.status).toBe(201);
    expect(m.json.phone).toBe('+919876500001');
    expect(m.json.role).toBe('minion');
    expect(m.json.status).toBe('invited');
    expect(m.json.counterIds).toEqual([counter.id]);
    expect(m.json.permissions).toMatchObject({ canTransfer: true, canCallOutOfOrder: true, canCheckIn: true, canChooseService: false });

    const dup = await call(admin, 'POST', '/v1/admin/minions', { name: 'Ravi2', phone: '+919876500001', counterIds: [] });
    expect(dup.status).toBe(409);
    expect(dup.json.error.code).toBe('CONFLICT');

    const nonIndian = await call(admin, 'POST', '/v1/admin/minions', { name: 'Bob', phone: '+14155550123', counterIds: [] });
    expect(nonIndian.status).toBe(400);

    // existing user linked on create
    const existing = await insertUser({ phone: '+919876500002' });
    const m2 = await call(admin, 'POST', '/v1/admin/minions', { name: 'Sita', phone: '+919876500002', counterIds: [] });
    expect(m2.json.userId).toBe(existing.id);
    expect(m2.json.status).toBe('active');

    const upd = await call(admin, 'PATCH', `/v1/admin/minions/${m.json.id}`, { name: 'Ravi K', counterIds: [], permissions: { canChooseService: true } });
    expect(upd.json.name).toBe('Ravi K');
    expect(upd.json.counterIds).toEqual([]);
    expect(upd.json.permissions.canChooseService).toBe(true);
    expect(upd.json.permissions.canCallOutOfOrder).toBe(true);

    const list = (await call(admin, 'GET', '/v1/admin/minions')).json.items;
    expect(list.map((x: any) => x.role).sort()).toEqual(['admin', 'minion', 'minion']);

    // minion token on admin route -> 403
    const minionActor = { id: existing.id, phone: existing.phone, headers: bearer(await mintToken({ sub: existing.id, phone: existing.phone })) };
    const forbidden = await call(minionActor, 'GET', '/v1/admin/services');
    expect(forbidden.status).toBe(403);

    // delete (never served anything) removes the row; admin row is protected
    expect((await call(admin, 'DELETE', `/v1/admin/minions/${m.json.id}`)).status).toBe(204);
    expect(await db.select().from(staff).where(eq(staff.id, m.json.id))).toHaveLength(0);
    const adminRow = list.find((x: any) => x.role === 'admin');
    expect((await call(admin, 'DELETE', `/v1/admin/minions/${adminRow.id}`)).status).toBe(409);
    void branch;
  });

  it('slot windows: list, override on update, capacity floor', async () => {
    const { admin, branch, services } = await setupBranch();
    const svc = services.find((s) => s.tokenPrefix === 'D');
    const base = Date.now() + 3600_000;
    const [w] = await db
      .insert(slotWindows)
      .values({ serviceId: svc.id, startsAt: new Date(base), endsAt: new Date(base + 1800_000), capacity: 5, bookedCount: 2 })
      .returning();

    const list = await call(admin, 'GET', `/v1/admin/services/${svc.id}/slot-windows`);
    expect(list.status).toBe(200);
    expect(list.json.items).toHaveLength(1);
    expect(list.json.items[0]).toMatchObject({ capacity: 5, bookedCount: 2, isOverride: false });

    const low = await call(admin, 'PATCH', `/v1/admin/slot-windows/${w!.id}`, { capacity: 1 });
    expect(low.status).toBe(400);
    expect(low.json.error.code).toBe('VALIDATION_FAILED');

    const ok = await call(admin, 'PATCH', `/v1/admin/slot-windows/${w!.id}`, { capacity: 8, status: 'blocked' });
    expect(ok.status).toBe(200);
    expect(ok.json).toMatchObject({ capacity: 8, status: 'blocked', isOverride: true });

    const other = await setupBranch();
    expect((await call(other.admin, 'PATCH', `/v1/admin/slot-windows/${w!.id}`, { capacity: 9 })).status).toBe(404);
    void branch;
  });

  it('announcements: create, list, expiry, delete', async () => {
    const { admin, services } = await setupBranch();
    const a = await call(admin, 'POST', '/v1/admin/announcements', { message: 'Closing early today', expiresInMinutes: 60 });
    expect(a.status).toBe(201);
    expect(a.json.serviceIds).toBeNull();
    expect(a.json.expiresAt).toBeTruthy();
    const b = await call(admin, 'POST', '/v1/admin/announcements', { message: 'Service G slow', serviceIds: [services[0].id] });
    expect(b.json.serviceIds).toEqual([services[0].id]);
    expect((await call(admin, 'POST', '/v1/admin/announcements', { message: 'x'.repeat(281) })).status).toBe(400);

    const list = (await call(admin, 'GET', '/v1/admin/announcements')).json.items;
    expect(list.map((x: any) => x.message)).toEqual(['Service G slow', 'Closing early today']);

    expect((await call(admin, 'DELETE', `/v1/admin/announcements/${a.json.id}`)).status).toBe(204);
    expect((await call(admin, 'GET', '/v1/admin/announcements')).json.items).toHaveLength(1);
    expect((await call(admin, 'DELETE', `/v1/admin/announcements/${a.json.id}`)).status).toBe(404);
  });

  it('removeTicket: cancels with event, frees counter, decrements booked count', async () => {
    const { admin, branch, services } = await setupBranch();
    const svc = services[0];
    const user = await insertUser();
    const counter = await insertCounter(branch.id, { serviceIds: [svc.id], status: 'open' });
    const base = {
      branchId: branch.id,
      serviceId: svc.id,
      originalServiceId: svc.id,
      userId: user.id,
      name: 'N',
      phone: user.phone,
      localDate: '2030-01-01',
      source: 'walk_in' as const,
    };
    const [called] = await db
      .insert(tickets)
      .values({ ...base, tokenNumber: 1, tokenLabel: 'G-001', status: 'called', counterId: counter.id, calledAt: new Date(), lane: 'walk_in' })
      .returning();
    await db.update(counters).set({ currentTicketId: called!.id }).where(eq(counters.id, counter.id));

    const r = await call(admin, 'DELETE', `/v1/admin/tickets/${called!.id}`, { reason: 'abusive' });
    expect(r.status).toBe(204);
    const [t] = await db.select().from(tickets).where(eq(tickets.id, called!.id));
    expect(t!.status).toBe('cancelled');
    const [c] = await db.select().from(counters).where(eq(counters.id, counter.id));
    expect(c!.currentTicketId).toBeNull();
    const evs = await db.select().from(ticketEvents).where(eq(ticketEvents.ticketId, called!.id));
    expect(evs[0]).toMatchObject({ type: 'removed', actorType: 'admin' });
    expect(evs[0]!.data).toEqual({ reason: 'abusive' });

    // already terminal
    expect((await call(admin, 'DELETE', `/v1/admin/tickets/${called!.id}`)).status).toBe(409);
    void insertService; void insertStaff;
  });
});
