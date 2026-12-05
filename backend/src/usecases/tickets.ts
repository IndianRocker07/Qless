import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import {
  ACTIVE_TICKET_STATUSES,
  addDays,
  assertTransition,
  checkInBounds,
  DomainError,
  epochMs,
  evaluateGeofence,
  isWithinSchedule,
  keyAfterN,
  keyBehindBy,
  localDate,
  nextOpenAt,
  slotTimeStatus,
  type CreateTicketBody,
  type Lane,
  type LocationInput,
} from '@qless/shared';
import { db, type Tx } from '../db/client';
import { withTx, type Effects } from '../db/tx';
import { dailyUserCounts, slotWindows, tickets, users, type BranchRow, type ServiceRow, type TicketRow } from '../db/schema';
import { AppError } from '../lib/errors';
import { now } from '../lib/time';
import { checkRateLimit } from '../middleware/rateLimit';
import {
  bumpServiceVersion,
  formatTokenLabel,
  getLaneTickets,
  getServiceWithBranch,
  insertTicketEvent,
  loadRuntime,
  nextTokenNumber,
} from '../repo/queue';
import { buildTicketView } from '../views/ticketView';

type Actor = { type: 'user' | 'minion' | 'admin'; id: string };

export interface CreateTicketInput {
  userId: string;
  body: CreateTicketBody;
  bypassGeofence?: boolean;
  bypassRateLimit?: boolean;
  /** client IP for the per-IP rate limit (optional) */
  ip?: string;
}

/** Take the service_runtime row lock (lock order: counter -> runtime -> tickets). */
async function lockRuntime(tx: Tx, service: ServiceRow, branch: BranchRow) {
  return loadRuntime(tx, service.id, localDate(now(), branch.timezone), { forUpdate: true });
}

async function loadOwnedForUpdate(tx: Tx, ticketId: string, userId: string): Promise<{ ticket: TicketRow; service: ServiceRow; branch: BranchRow }> {
  const [pre] = await tx.select().from(tickets).where(and(eq(tickets.id, ticketId), eq(tickets.userId, userId)));
  if (!pre) throw new AppError('NOT_FOUND');
  const sb = await getServiceWithBranch(tx, pre.serviceId);
  if (!sb) throw new AppError('NOT_FOUND');
  await lockRuntime(tx, sb.service, sb.branch);
  const [ticket] = await tx.select().from(tickets).where(eq(tickets.id, ticketId)).for('update');
  if (!ticket) throw new AppError('NOT_FOUND');
  return { ticket, service: sb.service, branch: sb.branch };
}

async function checkVersion(tx: Tx, ticket: TicketRow, expected: number | undefined): Promise<void> {
  if (expected !== undefined && expected !== ticket.version) {
    throw new AppError('VERSION_CONFLICT', { current: await buildTicketView(tx, ticket) });
  }
}

async function applyDomain<T>(fn: () => T): Promise<T> {
  try {
    return fn();
  } catch (e) {
    if (e instanceof DomainError) throw new AppError(e.code, e.details);
    throw e;
  }
}

async function loadTicketForUpdateAfterLock(tx: Tx, ticketId: string): Promise<TicketRow> {
  const [t] = await tx.select().from(tickets).where(eq(tickets.id, ticketId)).for('update');
  if (!t) throw new AppError('NOT_FOUND');
  return t;
}

// ---------------------------------------------------------------------------------------------------------------------
// create (join / book)  SPEC 7.6
// ---------------------------------------------------------------------------------------------------------------------

export async function createTicket(input: CreateTicketInput): Promise<TicketRow> {
  const { userId, body } = input;
  if (!input.bypassRateLimit) {
    checkRateLimit(`ticket:user:${userId}`, 5, 60_000);
    if (input.ip) checkRateLimit(`ticket:ip:${input.ip}`, 30, 60_000);
  }
  return withTx(async (tx, fx) => {
    // 1. service + branch
    const sb = await getServiceWithBranch(tx, body.serviceId);
    if (!sb || sb.service.isDeleted || !sb.branch.isActive) throw new AppError('NOT_FOUND');
    const { service, branch } = sb;
    const cfg = service.config;
    const at = now();
    const tz = branch.timezone;
    const isBooking = body.type === 'booking';

    // 2. service status
    if (service.status === 'closed') throw new AppError('QUEUE_CLOSED');
    if (service.status === 'paused') throw new AppError('QUEUE_PAUSED');

    // 3. hours / window
    let window: typeof slotWindows.$inferSelect | null = null;
    if (!isBooking) {
      if (!isWithinSchedule(at, branch.settings.operatingHours, tz)) {
        const next = nextOpenAt(at, branch.settings.operatingHours, tz);
        throw new AppError('OUTSIDE_HOURS', { nextOpenAt: next ? next.toISOString() : null });
      }
    } else {
      const [w] = await tx.select().from(slotWindows).where(and(eq(slotWindows.id, body.slotWindowId), eq(slotWindows.serviceId, service.id)));
      const today = localDate(at, tz);
      const horizonEnd = addDays(today, cfg.slots.bookingHorizonDays);
      if (!w || w.status !== 'open' || slotTimeStatus(w, at, cfg.slots.bookingCutoffMinutes) !== 'open' || localDate(w.startsAt, tz) > horizonEnd) {
        throw new AppError('SLOT_NOT_BOOKABLE');
      }
      window = w;
    }

    // 4. mode
    if (isBooking ? cfg.mode === 'walk_in' : cfg.mode === 'slots') throw new AppError('MODE_NOT_SUPPORTED');

    // 5. profile
    const [user] = await tx.select().from(users).where(eq(users.id, userId));
    if (!user) throw new AppError('AUTH_REQUIRED');
    const name = user.name?.trim();
    if (!name) throw new AppError('PROFILE_INCOMPLETE');

    // 6. acknowledgement
    if (cfg.requirements.requireAcknowledgement && cfg.requirements.items.length > 0 && !body.docsAcknowledged) throw new AppError('DOCS_ACK_REQUIRED');

    // 7. serialise same-user requests
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${userId + ':' + branch.id}))`);

    // 8. active ticket limit
    const limit = branch.settings.activeTicketLimit;
    const activeConds = [eq(tickets.userId, userId), eq(tickets.branchId, branch.id), inArray(tickets.status, [...ACTIVE_TICKET_STATUSES])];
    if (limit.scope === 'service') activeConds.push(eq(tickets.serviceId, service.id));
    const active = await tx.select({ id: tickets.id }).from(tickets).where(and(...activeConds)).orderBy(desc(tickets.createdAt));
    if (active.length >= limit.max) throw new AppError('ACTIVE_TICKET_EXISTS', { ticketId: active[0]!.id });

    // 9. daily limit
    const today = localDate(at, tz);
    const [dc] = await tx
      .select()
      .from(dailyUserCounts)
      .where(and(eq(dailyUserCounts.userId, userId), eq(dailyUserCounts.branchId, branch.id), eq(dailyUserCounts.localDate, today)));
    if ((dc?.count ?? 0) >= branch.settings.dailyTicketLimitPerUser) throw new AppError('DAILY_LIMIT_REACHED');

    // 10. presence
    let geoVerified: boolean | null = null;
    let geoDistanceM: number | null = null;
    if ((isBooking ? cfg.presence.onBooking : cfg.presence.onJoin) && !input.bypassGeofence) {
      const g = evaluateGeofence({ lat: branch.lat, lng: branch.lng }, cfg.presence, body.location);
      if (!g.ok) {
        if (g.code === 'LOCATION_REQUIRED') throw new AppError('LOCATION_REQUIRED', { reason: g.reason });
        throw new AppError('GEOFENCE_OUTSIDE', { distanceM: g.distanceM, radiusM: g.radiusM });
      }
      geoVerified = g.verified;
      if (g.verified) geoDistanceM = g.distanceM;
    }

    // 11. capacity
    let tokenDate = today;
    if (!isBooking) {
      await loadRuntime(tx, service.id, today, { forUpdate: true });
      if (cfg.queue.maxWaiting !== null) {
        const [{ n } = { n: 0 }] = await tx
          .select({ n: sql<number>`count(*)::int` })
          .from(tickets)
          .where(and(eq(tickets.serviceId, service.id), eq(tickets.status, 'waiting')));
        if (n >= cfg.queue.maxWaiting) throw new AppError('QUEUE_FULL');
      }
    } else {
      const upd = await tx
        .update(slotWindows)
        .set({ bookedCount: sql`${slotWindows.bookedCount} + 1` })
        .where(and(eq(slotWindows.id, window!.id), eq(slotWindows.status, 'open'), sql`${slotWindows.bookedCount} < ${slotWindows.capacity}`))
        .returning({ id: slotWindows.id });
      if (!upd.length) throw new AppError('SLOT_FULL');
      tokenDate = localDate(window!.startsAt, tz);
      await loadRuntime(tx, service.id, today, { forUpdate: true });
    }

    // 12. token + insert
    const num = await nextTokenNumber(tx, service.id, tokenDate);
    assertTransition(null, isBooking ? 'book' : 'join');
    const [ticket] = await tx
      .insert(tickets)
      .values({
        branchId: branch.id,
        serviceId: service.id,
        originalServiceId: service.id,
        userId,
        name,
        phone: user.phone,
        tokenNumber: num,
        tokenLabel: formatTokenLabel(service.tokenPrefix, num),
        localDate: tokenDate,
        source: isBooking ? 'booking' : 'walk_in',
        lane: isBooking ? null : 'walk_in',
        status: isBooking ? 'booked' : 'waiting',
        positionKey: isBooking ? null : epochMs(at),
        slotWindowId: window?.id ?? null,
        geoVerified,
        geoDistanceM,
        docsAcknowledged: !!body.docsAcknowledged,
        joinedAt: at,
      })
      .returning();
    if (!ticket) throw new AppError('INTERNAL');

    // 13. counters, event, effects
    await tx
      .insert(dailyUserCounts)
      .values({ userId, branchId: branch.id, localDate: today, count: 1 })
      .onConflictDoUpdate({ target: [dailyUserCounts.userId, dailyUserCounts.branchId, dailyUserCounts.localDate], set: { count: sql`${dailyUserCounts.count} + 1` } });
    await insertTicketEvent(tx, {
      ticketId: ticket.id,
      branchId: branch.id,
      serviceId: service.id,
      type: isBooking ? 'booked' : 'created',
      actorType: 'user',
      actorId: userId,
      data: { distanceM: geoDistanceM, geoVerified, ...(window ? { slotWindowId: window.id } : {}) },
    });
    await bumpServiceVersion(tx, service.id);
    fx.queueUpdated(branch.id, [service.id]).ticketUpdated(ticket.id, isBooking ? 'booked' : 'created');
    if (!isBooking) {
      fx.job('notify.evaluate', { serviceId: service.id });
    } else {
      fx.job('notify.direct', { ticketId: ticket.id, trigger: 'booking_confirmed' });
      const rm = cfg.notifications.slotReminderMinutes;
      if (rm !== null) {
        const startAfter = new Date(window!.startsAt.getTime() - rm * 60_000);
        if (startAfter.getTime() > at.getTime()) fx.job('slots.reminder', { ticketId: ticket.id }, { startAfter });
      }
    }
    return ticket;
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// check-in  SPEC 7.10
// ---------------------------------------------------------------------------------------------------------------------

export async function checkInTicketTx(
  tx: Tx,
  fx: Effects,
  ticket: TicketRow,
  actor: Actor,
  opts: { location?: LocationInput; skipGeofence: boolean },
): Promise<TicketRow> {
  const sb = await getServiceWithBranch(tx, ticket.serviceId);
  if (!sb) throw new AppError('NOT_FOUND');
  const { service, branch } = sb;
  await lockRuntime(tx, service, branch);
  const current = await loadTicketForUpdateAfterLock(tx, ticket.id);
  await applyDomain(() => assertTransition(current.status, 'check_in'));
  if (!current.slotWindowId) throw new AppError('INVALID_STATE_TRANSITION', { from: current.status, action: 'check_in' });
  const [w] = await tx.select().from(slotWindows).where(eq(slotWindows.id, current.slotWindowId));
  if (!w) throw new AppError('NOT_FOUND');
  const cfg = service.config;
  const at = now();
  const { opensAt, closesAt } = checkInBounds(w, cfg.slots);
  if (at.getTime() < opensAt.getTime()) throw new AppError('CHECKIN_TOO_EARLY', { opensAt: opensAt.toISOString() });

  let geoVerified = current.geoVerified;
  let geoDistanceM = current.geoDistanceM;
  if (cfg.presence.onCheckIn && !opts.skipGeofence) {
    const g = evaluateGeofence({ lat: branch.lat, lng: branch.lng }, cfg.presence, opts.location);
    if (!g.ok) {
      if (g.code === 'LOCATION_REQUIRED') throw new AppError('LOCATION_REQUIRED', { reason: g.reason });
      throw new AppError('GEOFENCE_OUTSIDE', { distanceM: g.distanceM, radiusM: g.radiusM });
    }
    geoVerified = g.verified;
    geoDistanceM = g.verified ? g.distanceM : null;
  }

  let lane: Lane;
  let key: number;
  let converted = false;
  if (at.getTime() <= closesAt.getTime()) {
    lane = 'booked';
    key = Math.max(epochMs(at), epochMs(w.startsAt));
  } else if (cfg.slots.onMissedWindow === 'convert_to_walk_in') {
    lane = 'walk_in';
    key = epochMs(at);
    converted = true;
  } else {
    throw new AppError('CHECKIN_WINDOW_CLOSED', { opensAt: opensAt.toISOString() });
  }

  const [upd] = await tx
    .update(tickets)
    .set({
      status: 'waiting',
      lane,
      positionKey: key,
      checkedInAt: at,
      geoVerified,
      geoDistanceM,
      approachingNotifiedAt: null,
      version: sql`${tickets.version} + 1`,
      updatedAt: at,
    })
    .where(eq(tickets.id, current.id))
    .returning();
  const base = { ticketId: current.id, branchId: branch.id, serviceId: service.id, actorType: actor.type, actorId: actor.id } as const;
  await insertTicketEvent(tx, { ...base, type: 'checked_in', data: { lane, geoVerified, distanceM: geoDistanceM } });
  if (converted) await insertTicketEvent(tx, { ...base, type: 'converted_to_walk_in', data: {} });
  await bumpServiceVersion(tx, service.id);
  fx.queueUpdated(branch.id, [service.id]).ticketUpdated(current.id, 'checked_in').job('notify.evaluate', { serviceId: service.id });
  return upd!;
}

export async function checkInTicket(userId: string, ticketId: string, location: LocationInput | undefined): Promise<TicketRow> {
  return withTx(async (tx, fx) => {
    const { ticket } = await loadOwnedForUpdate(tx, ticketId, userId);
    return checkInTicketTx(tx, fx, ticket, { type: 'user', id: userId }, { ...(location ? { location } : {}), skipGeofence: false });
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// cancel / defer / rejoin
// ---------------------------------------------------------------------------------------------------------------------

export async function cancelTicket(userId: string, ticketId: string, expectedVersion?: number): Promise<TicketRow> {
  return withTx(async (tx, fx) => {
    const { ticket, service, branch } = await loadOwnedForUpdate(tx, ticketId, userId);
    await checkVersion(tx, ticket, expectedVersion);
    await applyDomain(() => assertTransition(ticket.status, 'cancel'));
    const at = now();
    // A slot ticket gives its seat back if it leaves before being served:
    // still booked, or checked in (waiting) but never called.
    const seatUnused = ticket.status === 'booked' || (ticket.status === 'waiting' && !ticket.calledAt);
    if (ticket.slotWindowId && seatUnused) {
      await tx
        .update(slotWindows)
        .set({ bookedCount: sql`greatest(${slotWindows.bookedCount} - 1, 0)` })
        .where(eq(slotWindows.id, ticket.slotWindowId));
    }
    const [upd] = await tx
      .update(tickets)
      .set({ status: 'cancelled', completedAt: at, version: sql`${tickets.version} + 1`, updatedAt: at })
      .where(eq(tickets.id, ticket.id))
      .returning();
    await insertTicketEvent(tx, { ticketId: ticket.id, branchId: branch.id, serviceId: service.id, type: 'cancelled', actorType: 'user', actorId: userId, data: { from: ticket.status } });
    await bumpServiceVersion(tx, service.id);
    fx.queueUpdated(branch.id, [service.id]).ticketUpdated(ticket.id, 'cancelled').job('notify.evaluate', { serviceId: service.id });
    return upd!;
  });
}

export async function deferTicket(userId: string, ticketId: string, expectedVersion?: number): Promise<TicketRow> {
  return withTx(async (tx, fx) => {
    const { ticket, service, branch } = await loadOwnedForUpdate(tx, ticketId, userId);
    await checkVersion(tx, ticket, expectedVersion);
    await applyDomain(() => assertTransition(ticket.status, 'defer'));
    const d = service.config.userDefer;
    if (!d.enabled) throw new AppError('DEFER_NOT_ALLOWED');
    if (ticket.deferCount >= d.maxDefers) throw new AppError('DEFER_LIMIT_REACHED');
    const lane = ticket.lane ?? 'walk_in';
    const lanes = await getLaneTickets(tx, service.id);
    const laneRows = lane === 'booked' ? lanes.booked : lanes.walkIn;
    const keys = laneRows.map((r) => Number(r.positionKey));
    const idx = laneRows.findIndex((r) => r.id === ticket.id);
    const at = now();
    const newKey = idx < 0 ? epochMs(at) : keyBehindBy(keys, idx, d.positions, epochMs(at));
    const [upd] = await tx
      .update(tickets)
      .set({ positionKey: newKey, deferCount: ticket.deferCount + 1, approachingNotifiedAt: null, version: sql`${tickets.version} + 1`, updatedAt: at })
      .where(eq(tickets.id, ticket.id))
      .returning();
    await insertTicketEvent(tx, { ticketId: ticket.id, branchId: branch.id, serviceId: service.id, type: 'deferred', actorType: 'user', actorId: userId, data: { positions: d.positions } });
    await bumpServiceVersion(tx, service.id);
    fx.queueUpdated(branch.id, [service.id]).ticketUpdated(ticket.id, 'deferred').job('notify.evaluate', { serviceId: service.id });
    return upd!;
  });
}

export async function rejoinTicket(userId: string, ticketId: string): Promise<TicketRow> {
  return withTx(async (tx, fx) => {
    const { ticket, service, branch } = await loadOwnedForUpdate(tx, ticketId, userId);
    await applyDomain(() => assertTransition(ticket.status, 'rejoin'));
    const at = now();
    if (!ticket.skipGraceEndsAt || at.getTime() >= ticket.skipGraceEndsAt.getTime()) throw new AppError('GRACE_EXPIRED');
    const lane: Lane = ticket.lane ?? 'walk_in';
    const lanes = await getLaneTickets(tx, service.id);
    const keys = (lane === 'booked' ? lanes.booked : lanes.walkIn).map((r) => Number(r.positionKey));
    const newKey = keyAfterN(keys, service.config.noShow.pushBackPositions, epochMs(at));
    const [upd] = await tx
      .update(tickets)
      .set({
        status: 'waiting',
        lane,
        positionKey: newKey,
        calledAt: null,
        counterId: null,
        skipGraceEndsAt: null,
        approachingNotifiedAt: null,
        version: sql`${tickets.version} + 1`,
        updatedAt: at,
      })
      .where(eq(tickets.id, ticket.id))
      .returning();
    await insertTicketEvent(tx, { ticketId: ticket.id, branchId: branch.id, serviceId: service.id, type: 'rejoined', actorType: 'user', actorId: userId, data: {} });
    await bumpServiceVersion(tx, service.id);
    fx.queueUpdated(branch.id, [service.id]).ticketUpdated(ticket.id, 'rejoined').job('notify.evaluate', { serviceId: service.id });
    return upd!;
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// reads
// ---------------------------------------------------------------------------------------------------------------------

export async function getOwnedTicket(userId: string, ticketId: string): Promise<TicketRow> {
  const [t] = await db.select().from(tickets).where(and(eq(tickets.id, ticketId), eq(tickets.userId, userId)));
  if (!t) throw new AppError('NOT_FOUND');
  return t;
}

export async function listUserTickets(userId: string, scope: 'active' | 'recent'): Promise<TicketRow[]> {
  if (scope === 'active') {
    return db
      .select()
      .from(tickets)
      .where(and(eq(tickets.userId, userId), inArray(tickets.status, [...ACTIVE_TICKET_STATUSES])))
      .orderBy(asc(tickets.createdAt));
  }
  return db.select().from(tickets).where(eq(tickets.userId, userId)).orderBy(desc(tickets.createdAt)).limit(20);
}
