import { randomBytes } from 'node:crypto';
import { and, asc, desc, eq, gt, gte, inArray, isNull, lt, ne, or, sql, type SQL } from 'drizzle-orm';
import {
  ACTIVE_TICKET_STATUSES,
  ADMIN_PERMISSIONS,
  addDays,
  localDate,
  materializeBranchSettings,
  materializeServiceConfig,
  normalizeIndianPhone,
  starterServicesFor,
  zonedToUtc,
  type Announcement,
  type BranchAdmin,
  type BranchSettings,
  type CounterAdmin,
  type CreateAnnouncementBody,
  type CreateBranchBody,
  type CreateBranchResult,
  type CreateCounterBody,
  type CreateMinionBody,
  type CreateServiceBody,
  type DeepPartial,
  type ListSlotWindowsQuery,
  type MinionAdmin,
  type ServiceAdmin,
  type ServiceConfig,
  type ServiceStatus,
  type SlotWindowAdmin,
  type StaffTicketAdmin,
  type UpdateBranchBody,
  type UpdateCounterBody,
  type UpdateMinionBody,
  type UpdateServiceBody,
  type UpdateSlotWindowBody,
} from '@qless/shared';
import { db, type DbLike, type Tx } from '../db/client';
import {
  announcements,
  branches,
  counterServices,
  counterSessions,
  counters,
  services,
  slotWindows,
  staff,
  staffCounters,
  tickets,
  users,
  type AnnouncementRow,
  type BranchRow,
  type CounterRow,
  type ServiceRow,
  type SlotWindowRow,
  type StaffRow,
  type TicketRow,
} from '../db/schema';
import { withTx, type Effects } from '../db/tx';
import { AppError } from '../lib/errors';
import { now } from '../lib/time';
import { bumpServiceVersion, getProjectedOrder, insertTicketEvent } from '../repo/queue';
import type { AuthUser, StaffCtx } from '../types';
import { toStaffTicket } from '../views/staffTicket';

const iso = (d: Date) => d.toISOString();
const isUniqueViolation = (e: unknown): boolean => {
  const err = e as { code?: string; cause?: { code?: string } } | null;
  return err?.code === '23505' || err?.cause?.code === '23505';
};

// ---------------------------------------------------------------- views

export function toBranchAdmin(b: BranchRow): BranchAdmin {
  return {
    id: b.id,
    slug: b.slug,
    name: b.name,
    type: b.type,
    address: b.address,
    lat: b.lat,
    lng: b.lng,
    timezone: b.timezone,
    settings: b.settings,
    isActive: b.isActive,
    createdAt: iso(b.createdAt),
    updatedAt: iso(b.updatedAt),
  };
}

export function toServiceAdmin(s: ServiceRow): ServiceAdmin {
  return {
    id: s.id,
    branchId: s.branchId,
    name: s.name,
    description: s.description,
    tokenPrefix: s.tokenPrefix,
    status: s.status,
    sortOrder: s.sortOrder,
    config: s.config,
    createdAt: iso(s.createdAt),
    updatedAt: iso(s.updatedAt),
  };
}

export function toSlotWindowAdmin(w: SlotWindowRow): SlotWindowAdmin {
  return {
    id: w.id,
    serviceId: w.serviceId,
    startsAt: iso(w.startsAt),
    endsAt: iso(w.endsAt),
    capacity: w.capacity,
    bookedCount: w.bookedCount,
    status: w.status,
    isOverride: w.isOverride,
  };
}

export function toCounterAdmin(c: CounterRow, serviceIds: string[]): CounterAdmin {
  return {
    id: c.id,
    branchId: c.branchId,
    name: c.name,
    status: c.status,
    serviceIds,
    currentStaffId: c.currentStaffId,
    sortOrder: c.sortOrder,
    createdAt: iso(c.createdAt),
  };
}

export function toMinionAdmin(s: StaffRow, counterIds: string[]): MinionAdmin {
  return {
    id: s.id,
    branchId: s.branchId,
    userId: s.userId,
    name: s.name,
    phone: s.phone,
    role: s.role,
    status: s.status,
    permissions: s.permissions,
    counterIds,
    createdAt: iso(s.createdAt),
  };
}

export function toAnnouncement(a: AnnouncementRow): Announcement {
  return {
    id: a.id,
    message: a.message,
    serviceIds: a.serviceIds,
    expiresAt: a.expiresAt ? iso(a.expiresAt) : null,
    createdBy: a.createdBy,
    createdAt: iso(a.createdAt),
  };
}

// ---------------------------------------------------------------- loaders

export async function loadBranch(d: DbLike, branchId: string): Promise<BranchRow> {
  const [b] = await d.select().from(branches).where(eq(branches.id, branchId));
  if (!b) throw new AppError('NOT_FOUND');
  return b;
}

export async function loadService(d: DbLike, branchId: string, id: string): Promise<ServiceRow> {
  const [s] = await d
    .select()
    .from(services)
    .where(and(eq(services.id, id), eq(services.branchId, branchId), eq(services.isDeleted, false)));
  if (!s) throw new AppError('NOT_FOUND');
  return s;
}

async function assertServicesInBranch(d: DbLike, branchId: string, ids: string[]): Promise<string[]> {
  const unique = [...new Set(ids)];
  if (!unique.length) return unique;
  const rows = await d
    .select({ id: services.id })
    .from(services)
    .where(and(eq(services.branchId, branchId), eq(services.isDeleted, false), inArray(services.id, unique)));
  if (rows.length !== unique.length) throw new AppError('VALIDATION_FAILED', { message: 'Unknown serviceIds', field: 'serviceIds' });
  return unique;
}

async function assertCountersInBranch(d: DbLike, branchId: string, ids: string[]): Promise<string[]> {
  const unique = [...new Set(ids)];
  if (!unique.length) return unique;
  const rows = await d
    .select({ id: counters.id })
    .from(counters)
    .where(and(eq(counters.branchId, branchId), eq(counters.isDeleted, false), inArray(counters.id, unique)));
  if (rows.length !== unique.length) throw new AppError('VALIDATION_FAILED', { message: 'Unknown counterIds', field: 'counterIds' });
  return unique;
}

// ---------------------------------------------------------------- branch

function slugify(name: string): string {
  const s = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  return s || 'branch';
}

async function uniqueSlug(tx: Tx, name: string): Promise<string> {
  const base = slugify(name);
  let candidate = base;
  for (let i = 0; i < 8; i++) {
    const [hit] = await tx.select({ id: branches.id }).from(branches).where(eq(branches.slug, candidate));
    if (!hit) return candidate;
    candidate = `${base}-${randomBytes(2).toString('hex')}`;
  }
  return `${base}-${randomBytes(4).toString('hex')}`;
}

export async function createBranch(user: AuthUser, body: CreateBranchBody): Promise<CreateBranchResult> {
  return withTx(async (tx, fx) => {
    const slug = await uniqueSlug(tx, body.name);
    const settings = materializeBranchSettings(body.type, {
      defaultGeofenceRadiusMeters: body.geofenceRadiusMeters,
      ...(body.operatingHours ? { operatingHours: body.operatingHours } : {}),
    });
    const [branch] = await tx
      .insert(branches)
      .values({
        slug,
        name: body.name,
        type: body.type,
        address: body.address,
        lat: body.lat,
        lng: body.lng,
        settings,
        createdBy: user.id,
      })
      .returning();
    const [admin] = await tx
      .insert(staff)
      .values({
        branchId: branch!.id,
        userId: user.id,
        phone: user.phone,
        name: user.name?.trim() || 'Admin',
        role: 'admin',
        status: 'active',
        permissions: ADMIN_PERMISSIONS,
      })
      .returning();

    for (const [i, st] of starterServicesFor(body.type).entries()) {
      const config = materializeServiceConfig(body.type, settings, { mode: st.mode });
      const [svc] = await tx
        .insert(services)
        .values({
          branchId: branch!.id,
          name: st.name,
          description: st.description ?? null,
          tokenPrefix: st.tokenPrefix,
          sortOrder: i + 1,
          config,
        })
        .returning();
      if (config.mode !== 'walk_in') fx.job('slots.generate', { serviceId: svc!.id });
    }
    return { branch: toBranchAdmin(branch!), staff: toMinionAdmin(admin!, []) };
  });
}

export async function updateBranch(branchId: string, body: UpdateBranchBody): Promise<BranchAdmin> {
  return withTx(async (tx, fx) => {
    const [branch] = await tx.select().from(branches).where(eq(branches.id, branchId)).for('update');
    if (!branch) throw new AppError('NOT_FOUND');
    const settings: BranchSettings = body.settings
      ? materializeBranchSettings(branch.type, body.settings as DeepPartial<BranchSettings>, branch.settings)
      : branch.settings;
    const [updated] = await tx
      .update(branches)
      .set({
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.address !== undefined ? { address: body.address } : {}),
        ...(body.lat !== undefined ? { lat: body.lat } : {}),
        ...(body.lng !== undefined ? { lng: body.lng } : {}),
        settings,
        updatedAt: now(),
      })
      .where(eq(branches.id, branchId))
      .returning();

    if (body.applyRadiusToAllServices) {
      const rows = await tx.select().from(services).where(and(eq(services.branchId, branchId), eq(services.isDeleted, false)));
      for (const s of rows) {
        const config: ServiceConfig = { ...s.config, presence: { ...s.config.presence, radiusMeters: settings.defaultGeofenceRadiusMeters } };
        await tx.update(services).set({ config, updatedAt: now() }).where(eq(services.id, s.id));
      }
      if (rows.length) fx.queueUpdated(branchId, rows.map((r) => r.id));
    }
    return toBranchAdmin(updated!);
  });
}

// ---------------------------------------------------------------- services

export async function listServices(branchId: string): Promise<ServiceAdmin[]> {
  const rows = await db
    .select()
    .from(services)
    .where(and(eq(services.branchId, branchId), eq(services.isDeleted, false)))
    .orderBy(asc(services.sortOrder), asc(services.createdAt));
  return rows.map(toServiceAdmin);
}

export async function getService(branchId: string, id: string): Promise<ServiceAdmin> {
  return toServiceAdmin(await loadService(db, branchId, id));
}

async function assertPrefixFree(tx: Tx, branchId: string, prefix: string, exceptId?: string): Promise<void> {
  const conds = [eq(services.branchId, branchId), eq(services.tokenPrefix, prefix)];
  if (exceptId) conds.push(ne(services.id, exceptId));
  const [hit] = await tx.select({ id: services.id }).from(services).where(and(...conds));
  if (hit) throw new AppError('CONFLICT', { field: 'tokenPrefix', message: `Token prefix ${prefix} is already used` });
}

export async function createService(branchId: string, body: CreateServiceBody): Promise<ServiceAdmin> {
  try {
    return await withTx(async (tx, fx) => {
      const branch = await loadBranch(tx, branchId);
      await assertPrefixFree(tx, branchId, body.tokenPrefix);
      const config = materializeServiceConfig(branch.type, branch.settings, body.config);
      const [max] = await tx
        .select({ m: sql<number>`coalesce(max(${services.sortOrder}), 0)::int` })
        .from(services)
        .where(eq(services.branchId, branchId));
      const [row] = await tx
        .insert(services)
        .values({
          branchId,
          name: body.name,
          description: body.description ?? null,
          tokenPrefix: body.tokenPrefix,
          sortOrder: (max?.m ?? 0) + 1,
          config,
        })
        .returning();
      if (config.mode !== 'walk_in') fx.job('slots.generate', { serviceId: row!.id });
      return toServiceAdmin(row!);
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new AppError('CONFLICT', { field: 'tokenPrefix' });
    throw e;
  }
}

export async function updateService(branchId: string, id: string, body: UpdateServiceBody): Promise<ServiceAdmin> {
  try {
    return await withTx(async (tx, fx) => {
      const branch = await loadBranch(tx, branchId);
      const [existing] = await tx
        .select()
        .from(services)
        .where(and(eq(services.id, id), eq(services.branchId, branchId), eq(services.isDeleted, false)))
        .for('update');
      if (!existing) throw new AppError('NOT_FOUND');
      if (body.tokenPrefix !== undefined && body.tokenPrefix !== existing.tokenPrefix) await assertPrefixFree(tx, branchId, body.tokenPrefix, id);
      const config = body.config ? materializeServiceConfig(branch.type, branch.settings, body.config, existing.config) : existing.config;
      const [row] = await tx
        .update(services)
        .set({
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.description !== undefined ? { description: body.description } : {}),
          ...(body.tokenPrefix !== undefined ? { tokenPrefix: body.tokenPrefix } : {}),
          config,
          updatedAt: now(),
        })
        .where(eq(services.id, id))
        .returning();
      if (body.config) {
        if (config.mode !== 'walk_in') fx.job('slots.generate', { serviceId: id });
        await bumpServiceVersion(tx, id);
        fx.queueUpdated(branchId, [id]);
      }
      return toServiceAdmin(row!);
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new AppError('CONFLICT', { field: 'tokenPrefix' });
    throw e;
  }
}

export async function setServiceStatus(branchId: string, id: string, status: ServiceStatus): Promise<ServiceAdmin> {
  return withTx(async (tx, fx) => {
    await loadService(tx, branchId, id);
    const [row] = await tx.update(services).set({ status, updatedAt: now() }).where(eq(services.id, id)).returning();
    await bumpServiceVersion(tx, id);
    fx.serviceStatus(branchId, id, status).queueUpdated(branchId, [id]);
    return toServiceAdmin(row!);
  });
}

/**
 * Cancel active tickets (admin action). Lock order: counters -> service_runtime -> tickets.
 * `eventType` is 'removed' for a single removal, 'cancelled' for bulk cancellation (service deletion).
 */
async function cancelTickets(
  tx: Tx,
  fx: Effects,
  opts: { branchId: string; staffId: string; where: SQL | undefined; eventType: 'removed' | 'cancelled'; reason?: string | null },
): Promise<TicketRow[]> {
  const candidates = await tx.select().from(tickets).where(opts.where);
  if (!candidates.length) return [];
  const counterIds = [...new Set(candidates.map((t) => t.counterId).filter((x): x is string => !!x))].sort();
  if (counterIds.length) await tx.select({ id: counters.id }).from(counters).where(inArray(counters.id, counterIds)).orderBy(asc(counters.id)).for('update');
  const serviceIds = [...new Set(candidates.map((t) => t.serviceId))].sort();
  for (const sid of serviceIds) await bumpServiceVersion(tx, sid);
  const locked = await tx
    .select()
    .from(tickets)
    .where(and(inArray(tickets.id, candidates.map((t) => t.id)), inArray(tickets.status, [...ACTIVE_TICKET_STATUSES])))
    .for('update');

  for (const t of locked) {
    await tx
      .update(tickets)
      .set({ status: 'cancelled', counterId: null, skipGraceEndsAt: null, version: sql`${tickets.version} + 1`, updatedAt: now() })
      .where(eq(tickets.id, t.id));
    if (t.status === 'booked' && t.slotWindowId) {
      await tx
        .update(slotWindows)
        .set({ bookedCount: sql`greatest(${slotWindows.bookedCount} - 1, 0)` })
        .where(eq(slotWindows.id, t.slotWindowId));
    }
    if (t.status === 'called') {
      const cleared = await tx
        .update(counters)
        .set({ currentTicketId: null, updatedAt: now() })
        .where(eq(counters.currentTicketId, t.id))
        .returning({ id: counters.id });
      for (const c of cleared) fx.counterUpdated(c.id);
    }
    await insertTicketEvent(tx, {
      ticketId: t.id,
      branchId: opts.branchId,
      serviceId: t.serviceId,
      type: opts.eventType,
      actorType: 'admin',
      actorId: opts.staffId,
      counterId: t.counterId,
      data: opts.reason ? { reason: opts.reason } : {},
    });
    fx.ticketUpdated(t.id, opts.eventType);
  }
  fx.queueUpdated(opts.branchId, serviceIds);
  return locked;
}

export async function deleteService(staffCtx: StaffCtx, id: string, force: boolean): Promise<void> {
  const branchId = staffCtx.branchId;
  await withTx(async (tx, fx) => {
    const svc = await loadService(tx, branchId, id);
    const activeWhere = and(eq(tickets.serviceId, id), eq(tickets.branchId, branchId), inArray(tickets.status, [...ACTIVE_TICKET_STATUSES]));
    const [cnt] = await tx.select({ n: sql<number>`count(*)::int` }).from(tickets).where(activeWhere);
    const active = cnt?.n ?? 0;
    if (active > 0 && !force) {
      throw new AppError('CONFLICT', { activeTickets: active, message: 'Service has active tickets; retry with ?force=true to cancel them' });
    }
    if (active > 0) {
      await cancelTickets(tx, fx, { branchId, staffId: staffCtx.id, where: activeWhere, eventType: 'cancelled', reason: 'service_deleted' });
    }
    await tx.delete(counterServices).where(eq(counterServices.serviceId, id));
    // Release the token prefix (unique per branch) so it can be reused; tickets keep their own token labels.
    await tx
      .update(services)
      .set({ isDeleted: true, tokenPrefix: `${svc.tokenPrefix}~${id.slice(0, 8)}`, updatedAt: now() })
      .where(eq(services.id, id));
    fx.queueUpdated(branchId, [id]);
  });
}

export async function removeTicket(staffCtx: StaffCtx, ticketId: string, reason?: string): Promise<void> {
  await withTx(async (tx, fx) => {
    const [t] = await tx.select().from(tickets).where(and(eq(tickets.id, ticketId), eq(tickets.branchId, staffCtx.branchId)));
    if (!t) throw new AppError('NOT_FOUND');
    if (!(ACTIVE_TICKET_STATUSES as readonly string[]).includes(t.status)) {
      throw new AppError('INVALID_STATE_TRANSITION', { status: t.status });
    }
    await cancelTickets(tx, fx, {
      branchId: staffCtx.branchId,
      staffId: staffCtx.id,
      where: and(eq(tickets.id, ticketId), eq(tickets.branchId, staffCtx.branchId)),
      eventType: 'removed',
      reason: reason ?? null,
    });
  });
}

// ---------------------------------------------------------------- slot windows

export async function listSlotWindows(branchId: string, serviceId: string, q: ListSlotWindowsQuery): Promise<SlotWindowAdmin[]> {
  const branch = await loadBranch(db, branchId);
  await loadService(db, branchId, serviceId);
  const tz = branch.timezone;
  const from = q.from ?? localDate(now(), tz);
  const conds = [eq(slotWindows.serviceId, serviceId), gte(slotWindows.startsAt, zonedToUtc(from, '00:00', tz))];
  if (q.to) conds.push(lt(slotWindows.startsAt, zonedToUtc(addDays(q.to, 1), '00:00', tz)));
  const rows = await db.select().from(slotWindows).where(and(...conds)).orderBy(asc(slotWindows.startsAt));
  return rows.map(toSlotWindowAdmin);
}

export async function updateSlotWindow(branchId: string, id: string, body: UpdateSlotWindowBody): Promise<SlotWindowAdmin> {
  return withTx(async (tx, fx) => {
    const [r] = await tx
      .select({ w: slotWindows })
      .from(slotWindows)
      .innerJoin(services, eq(services.id, slotWindows.serviceId))
      .where(and(eq(slotWindows.id, id), eq(services.branchId, branchId), eq(services.isDeleted, false)))
      .for('update', { of: slotWindows });
    if (!r) throw new AppError('NOT_FOUND');
    const w = r.w;
    if (body.capacity !== undefined && body.capacity < w.bookedCount) {
      throw new AppError('VALIDATION_FAILED', { field: 'capacity', message: `Capacity cannot be below booked count (${w.bookedCount})` });
    }
    const [row] = await tx
      .update(slotWindows)
      .set({
        ...(body.capacity !== undefined ? { capacity: body.capacity } : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
        isOverride: true,
      })
      .where(eq(slotWindows.id, id))
      .returning();
    fx.queueUpdated(branchId, [w.serviceId]);
    return toSlotWindowAdmin(row!);
  });
}

// ---------------------------------------------------------------- counters

async function counterServiceMap(d: DbLike, counterIds: string[]): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>(counterIds.map((id) => [id, []]));
  if (!counterIds.length) return map;
  const rows = await d
    .select({ counterId: counterServices.counterId, serviceId: counterServices.serviceId })
    .from(counterServices)
    .innerJoin(services, eq(services.id, counterServices.serviceId))
    .where(and(inArray(counterServices.counterId, counterIds), eq(services.isDeleted, false)))
    .orderBy(asc(services.sortOrder));
  for (const r of rows) map.get(r.counterId)?.push(r.serviceId);
  return map;
}

export async function listCounters(branchId: string): Promise<CounterAdmin[]> {
  const rows = await db
    .select()
    .from(counters)
    .where(and(eq(counters.branchId, branchId), eq(counters.isDeleted, false)))
    .orderBy(asc(counters.sortOrder), asc(counters.createdAt));
  const map = await counterServiceMap(db, rows.map((r) => r.id));
  return rows.map((r) => toCounterAdmin(r, map.get(r.id) ?? []));
}

export async function createCounter(branchId: string, body: CreateCounterBody): Promise<CounterAdmin> {
  return withTx(async (tx) => {
    const serviceIds = await assertServicesInBranch(tx, branchId, body.serviceIds);
    const [max] = await tx
      .select({ m: sql<number>`coalesce(max(${counters.sortOrder}), 0)::int` })
      .from(counters)
      .where(eq(counters.branchId, branchId));
    const [row] = await tx.insert(counters).values({ branchId, name: body.name, sortOrder: (max?.m ?? 0) + 1 }).returning();
    if (serviceIds.length) await tx.insert(counterServices).values(serviceIds.map((serviceId) => ({ counterId: row!.id, serviceId })));
    return toCounterAdmin(row!, serviceIds);
  });
}

export async function updateCounter(branchId: string, id: string, body: UpdateCounterBody): Promise<CounterAdmin> {
  return withTx(async (tx, fx) => {
    const [c] = await tx
      .select()
      .from(counters)
      .where(and(eq(counters.id, id), eq(counters.branchId, branchId), eq(counters.isDeleted, false)))
      .for('update');
    if (!c) throw new AppError('NOT_FOUND');
    let row: CounterRow = c;
    if (body.name !== undefined) {
      const [upd] = await tx.update(counters).set({ name: body.name, updatedAt: now() }).where(eq(counters.id, id)).returning();
      row = upd!;
    }
    if (body.serviceIds !== undefined) {
      const serviceIds = await assertServicesInBranch(tx, branchId, body.serviceIds);
      await tx.delete(counterServices).where(eq(counterServices.counterId, id));
      if (serviceIds.length) await tx.insert(counterServices).values(serviceIds.map((serviceId) => ({ counterId: id, serviceId })));
    }
    fx.counterUpdated(id);
    const map = await counterServiceMap(tx, [id]);
    return toCounterAdmin(row, map.get(id) ?? []);
  });
}

export async function deleteCounter(branchId: string, id: string): Promise<void> {
  await withTx(async (tx, fx) => {
    const [c] = await tx
      .select()
      .from(counters)
      .where(and(eq(counters.id, id), eq(counters.branchId, branchId), eq(counters.isDeleted, false)))
      .for('update');
    if (!c) throw new AppError('NOT_FOUND');
    if (c.currentTicketId) throw new AppError('COUNTER_IN_USE', { message: 'Counter is serving a ticket' });
    await tx.update(counters).set({ isDeleted: true, status: 'closed', currentStaffId: null, updatedAt: now() }).where(eq(counters.id, id));
    await tx.update(counterSessions).set({ closedAt: now() }).where(and(eq(counterSessions.counterId, id), isNull(counterSessions.closedAt)));
    await tx.delete(counterServices).where(eq(counterServices.counterId, id));
    await tx.delete(staffCounters).where(eq(staffCounters.counterId, id));
    fx.counterUpdated(id);
  });
}

// ---------------------------------------------------------------- minions

async function staffCounterMap(d: DbLike, staffIds: string[]): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>(staffIds.map((id) => [id, []]));
  if (!staffIds.length) return map;
  const rows = await d
    .select({ staffId: staffCounters.staffId, counterId: staffCounters.counterId })
    .from(staffCounters)
    .innerJoin(counters, eq(counters.id, staffCounters.counterId))
    .where(and(inArray(staffCounters.staffId, staffIds), eq(counters.isDeleted, false)));
  for (const r of rows) map.get(r.staffId)?.push(r.counterId);
  return map;
}

async function loadStaff(d: DbLike, branchId: string, id: string): Promise<StaffRow> {
  const [s] = await d.select().from(staff).where(and(eq(staff.id, id), eq(staff.branchId, branchId)));
  if (!s) throw new AppError('NOT_FOUND');
  return s;
}

export async function listMinions(branchId: string): Promise<MinionAdmin[]> {
  const rows = await db.select().from(staff).where(eq(staff.branchId, branchId)).orderBy(asc(staff.role), asc(staff.createdAt));
  const map = await staffCounterMap(db, rows.map((r) => r.id));
  return rows.map((r) => toMinionAdmin(r, map.get(r.id) ?? []));
}

export async function createMinion(branchId: string, body: CreateMinionBody): Promise<MinionAdmin> {
  const phone = normalizeIndianPhone(body.phone);
  if (!phone) throw new AppError('VALIDATION_FAILED', { field: 'phone', message: 'Invalid Indian mobile number' });
  try {
    return await withTx(async (tx) => {
      const branch = await loadBranch(tx, branchId);
      const counterIds = await assertCountersInBranch(tx, branchId, body.counterIds);
      const [dup] = await tx.select({ id: staff.id }).from(staff).where(and(eq(staff.branchId, branchId), eq(staff.phone, phone)));
      if (dup) throw new AppError('CONFLICT', { field: 'phone', message: 'A staff member with this phone already exists' });
      const [user] = await tx.select().from(users).where(eq(users.phone, phone));
      const [row] = await tx
        .insert(staff)
        .values({
          branchId,
          userId: user?.id ?? null,
          phone,
          name: body.name,
          role: 'minion',
          status: user ? 'active' : 'invited',
          permissions: { ...branch.settings.defaultMinionPermissions, ...(body.permissions ?? {}) },
        })
        .returning();
      if (counterIds.length) await tx.insert(staffCounters).values(counterIds.map((counterId) => ({ staffId: row!.id, counterId })));
      return toMinionAdmin(row!, counterIds);
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new AppError('CONFLICT', { field: 'phone' });
    throw e;
  }
}

export async function updateMinion(branchId: string, id: string, body: UpdateMinionBody): Promise<MinionAdmin> {
  return withTx(async (tx, fx) => {
    const existing = await loadStaff(tx, branchId, id);
    if (existing.role === 'admin') throw new AppError('CONFLICT', { message: 'Admin staff cannot be modified here' });
    const counterIds = body.counterIds !== undefined ? await assertCountersInBranch(tx, branchId, body.counterIds) : undefined;
    const [row] = await tx
      .update(staff)
      .set({
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.permissions ? { permissions: { ...existing.permissions, ...body.permissions } } : {}),
        ...(body.status !== undefined ? { status: body.status === 'active' && !existing.userId ? ('invited' as const) : body.status } : {}),
        updatedAt: now(),
      })
      .where(eq(staff.id, id))
      .returning();
    if (counterIds !== undefined) {
      await tx.delete(staffCounters).where(eq(staffCounters.staffId, id));
      if (counterIds.length) await tx.insert(staffCounters).values(counterIds.map((counterId) => ({ staffId: id, counterId })));
    }
    if (body.status === 'disabled') {
      const freed = await tx
        .update(counters)
        .set({ currentStaffId: null, status: 'closed', updatedAt: now() })
        .where(and(eq(counters.currentStaffId, id), isNull(counters.currentTicketId)))
        .returning({ id: counters.id });
      for (const c of freed) fx.counterUpdated(c.id);
    }
    const map = await staffCounterMap(tx, [id]);
    return toMinionAdmin(row!, map.get(id) ?? []);
  });
}

export async function deleteMinion(branchId: string, id: string): Promise<void> {
  await withTx(async (tx) => {
    const s = await loadStaff(tx, branchId, id);
    if (s.role === 'admin') throw new AppError('CONFLICT', { message: 'Admin staff cannot be deleted' });
    const [inUse] = await tx.select({ id: counters.id }).from(counters).where(and(eq(counters.currentStaffId, id), eq(counters.isDeleted, false)));
    if (inUse) throw new AppError('COUNTER_IN_USE', { counterId: inUse.id, message: 'Minion is operating a counter' });
    const [served] = await tx.select({ id: tickets.id }).from(tickets).where(eq(tickets.servedBy, id)).limit(1);
    const [session] = await tx.select({ id: counterSessions.id }).from(counterSessions).where(eq(counterSessions.staffId, id)).limit(1);
    const [announced] = await tx.select({ id: announcements.id }).from(announcements).where(eq(announcements.createdBy, id)).limit(1);
    if (served || session || announced) {
      // Referenced by history: keep the row, just disable it.
      await tx.update(staff).set({ status: 'disabled', updatedAt: now() }).where(eq(staff.id, id));
    } else {
      await tx.delete(staff).where(eq(staff.id, id));
    }
  });
}

// ---------------------------------------------------------------- queue / live

export async function getServiceQueue(branchId: string, serviceId: string, includeBooked: boolean): Promise<StaffTicketAdmin[]> {
  const svc = await loadService(db, branchId, serviceId);
  const ordered = await getProjectedOrder(db, svc);
  const items = ordered.map((t) => toStaffTicket(t, svc.name, { admin: true }));
  if (includeBooked) {
    const rows = await db
      .select({ t: tickets, w: slotWindows })
      .from(tickets)
      .leftJoin(slotWindows, eq(slotWindows.id, tickets.slotWindowId))
      .where(and(eq(tickets.serviceId, serviceId), eq(tickets.branchId, branchId), eq(tickets.status, 'booked')))
      .orderBy(asc(slotWindows.startsAt), asc(tickets.joinedAt));
    for (const r of rows) items.push(toStaffTicket(r.t, svc.name, { admin: true, slotWindow: r.w }));
  }
  return items;
}

// ---------------------------------------------------------------- announcements

const activeAnnouncement = (branchId: string) =>
  and(eq(announcements.branchId, branchId), or(isNull(announcements.expiresAt), gt(announcements.expiresAt, now())));

export async function listAnnouncements(branchId: string): Promise<Announcement[]> {
  const rows = await db.select().from(announcements).where(activeAnnouncement(branchId)).orderBy(desc(announcements.createdAt));
  return rows.map(toAnnouncement);
}

export async function createAnnouncement(staffCtx: StaffCtx, body: CreateAnnouncementBody): Promise<Announcement> {
  return withTx(async (tx, fx) => {
    const serviceIds = body.serviceIds?.length ? await assertServicesInBranch(tx, staffCtx.branchId, body.serviceIds) : null;
    const at = now();
    const [row] = await tx
      .insert(announcements)
      .values({
        branchId: staffCtx.branchId,
        serviceIds,
        message: body.message,
        expiresAt: body.expiresInMinutes ? new Date(at.getTime() + body.expiresInMinutes * 60_000) : null,
        createdBy: staffCtx.id,
        createdAt: at,
      })
      .returning();
    fx.announcement(staffCtx.branchId, body.message);
    return toAnnouncement(row!);
  });
}

export async function deleteAnnouncement(branchId: string, id: string): Promise<void> {
  await withTx(async (tx, fx) => {
    const deleted = await tx
      .delete(announcements)
      .where(and(eq(announcements.id, id), eq(announcements.branchId, branchId)))
      .returning({ id: announcements.id });
    if (!deleted.length) throw new AppError('NOT_FOUND');
    const [latest] = await tx.select().from(announcements).where(activeAnnouncement(branchId)).orderBy(desc(announcements.createdAt)).limit(1);
    fx.announcement(branchId, latest?.message ?? null);
  });
}
