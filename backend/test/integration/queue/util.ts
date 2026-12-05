import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { localDate, type Lane, type TicketStatus } from '@qless/shared';
import { db } from '../../../src/db/client';
import { counters, serviceRuntime, tickets, type StaffRow, type TicketRow } from '../../../src/db/schema';
import { now } from '../../../src/lib/time';
import { ADMIN_PERMISSIONS } from '@qless/shared';
import type { StaffCtx } from '../../../src/types';
import { insertBranch, insertCounter, insertService, insertStaff } from '../../helpers/factories';

let seq = 0;

export async function insertTicket(
  branch: { id: string; timezone?: string },
  service: { id: string; tokenPrefix: string },
  o: { lane?: Lane | null; status?: TicketStatus; key?: number | null; name?: string; phone?: string | null; n?: number; label?: string; slotWindowId?: string } = {},
): Promise<TicketRow> {
  const n = o.n ?? ++seq + 100;
  const status = o.status ?? 'waiting';
  const lane = o.lane === undefined ? 'walk_in' : o.lane;
  const [row] = await db
    .insert(tickets)
    .values({
      branchId: branch.id,
      serviceId: service.id,
      originalServiceId: service.id,
      name: o.name ?? `Person ${n}`,
      phone: o.phone === undefined ? `+91990000${String(1000 + n).slice(-4)}` : o.phone,
      tokenNumber: n,
      tokenLabel: o.label ?? `${service.tokenPrefix}-${String(n).padStart(3, '0')}`,
      localDate: localDate(now(), branch.timezone ?? 'Asia/Kolkata'),
      source: lane === 'booked' ? 'booking' : 'walk_in',
      lane,
      status,
      positionKey: status === 'waiting' ? (o.key === undefined ? Date.now() + n : o.key) : null,
      ...(o.slotWindowId ? { slotWindowId: o.slotWindowId } : {}),
    })
    .returning();
  return row!;
}

export const ctxOf = (s: StaffRow): StaffCtx => ({
  id: s.id,
  branchId: s.branchId,
  role: s.role,
  permissions: s.role === 'admin' ? ADMIN_PERMISSIONS : s.permissions,
  userId: s.userId ?? randomUUID(),
  name: s.name,
});

/** Branch + service(s) + a counter serving them + a minion allowed on it. */
export async function setup(opts: { services?: Array<Parameters<typeof insertService>[1]>; minionPerms?: NonNullable<Parameters<typeof insertStaff>[1]>['permissions']; branch?: Parameters<typeof insertBranch>[0] } = {}) {
  const branch = await insertBranch(opts.branch ?? {});
  const svcs = [];
  for (const cfg of opts.services ?? [{}]) svcs.push(await insertService(branch, cfg));
  const counter = await insertCounter(branch.id, { serviceIds: svcs.map((s) => s.id) });
  const minionRow = await insertStaff(branch.id, { role: 'minion', counterIds: [counter.id], ...(opts.minionPerms ? { permissions: opts.minionPerms } : {}) });
  const adminRow = await insertStaff(branch.id, { role: 'admin' });
  return { branch, services: svcs, service: svcs[0]!, counter, minionRow, adminRow, minion: ctxOf(minionRow), admin: ctxOf(adminRow) };
}

export async function reload<T extends TicketRow | { id: string }>(t: T): Promise<TicketRow> {
  const [r] = await db.select().from(tickets).where(eq(tickets.id, t.id));
  return r!;
}
export async function reloadCounter(id: string) {
  const [r] = await db.select().from(counters).where(eq(counters.id, id));
  return r!;
}
export async function runtimeOf(serviceId: string) {
  const [r] = await db.select().from(serviceRuntime).where(eq(serviceRuntime.serviceId, serviceId));
  return r;
}
