import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm';
import {
  advanceCycle,
  assertTransition,
  chooseLane,
  effectiveRatio,
  keyAfterN,
  localDate,
  type ActorType,
  type Lane,
  type MinionConsole,
  type NextResult,
  type StaffTicket,
  type TicketEventType,
} from '@qless/shared';
import { db, type DbLike, type Tx } from '../db/client';
import { withTx, type Effects } from '../db/tx';
import {
  branches,
  counterServices,
  counterSessions,
  counters,
  serviceRuntime,
  services,
  staffCounters,
  tickets,
  type CounterRow,
  type ServiceRow,
  type TicketRow,
} from '../db/schema';
import { AppError } from '../lib/errors';
import { now } from '../lib/time';
import { checkRateLimit } from '../middleware/rateLimit';
import { insertTicketEvent, loadRuntime } from '../repo/queue';
import type { StaffCtx } from '../types';
import { buildConsole, staffTicketFor, staffTicketsFor } from '../views/console';
import { checkInTicketTx } from './tickets';

type StaffLike = Pick<StaffCtx, 'id' | 'branchId' | 'role' | 'permissions'>;

const actorOf = (staff: StaffLike): ActorType => (staff.role === 'admin' ? 'admin' : 'minion');
const bump = () => sql`${tickets.version} + 1`;

// ---------------------------------------------------------------- helpers

async function branchToday(tx: DbLike, branchId: string): Promise<string> {
  const [b] = await tx.select({ tz: branches.timezone }).from(branches).where(eq(branches.id, branchId));
  if (!b) throw new AppError('NOT_FOUND');
  return localDate(now(), b.tz);
}

/** Step 1 of every counter-scoped op: counter row FOR UPDATE, scoped by branch. */
async function lockCounter(tx: Tx, branchId: string, counterId: string): Promise<CounterRow> {
  const [c] = await tx
    .select()
    .from(counters)
    .where(and(eq(counters.id, counterId), eq(counters.branchId, branchId), eq(counters.isDeleted, false)))
    .for('update');
  if (!c) throw new AppError('NOT_FOUND');
  return c;
}

/** Counter must be open and held by this staff (admin: any open counter). */
function assertCanCall(counter: CounterRow, staff: StaffLike): void {
  if (counter.status !== 'open') throw new AppError('COUNTER_NOT_OPEN');
  if (staff.role !== 'admin' && counter.currentStaffId !== staff.id) throw new AppError('COUNTER_NOT_OPEN');
}

/** For ticket ops (complete/skip/...): minion must hold the counter; admin any. */
function assertHolds(counter: CounterRow, staff: StaffLike): void {
  if (staff.role !== 'admin' && counter.currentStaffId !== staff.id) throw new AppError('COUNTER_NOT_OPEN');
}

async function lockRuntimes(tx: Tx, serviceIds: string[], today: string): Promise<Map<string, Awaited<ReturnType<typeof loadRuntime>>>> {
  const out = new Map<string, Awaited<ReturnType<typeof loadRuntime>>>();
  for (const id of [...new Set(serviceIds)].sort()) out.set(id, await loadRuntime(tx, id, today, { forUpdate: true }));
  return out;
}

async function bumpRuntime(tx: Tx, serviceId: string, cycle?: { b: number; w: number }): Promise<void> {
  await tx
    .update(serviceRuntime)
    .set({
      version: sql`${serviceRuntime.version} + 1`,
      ...(cycle ? { bookedInCycle: cycle.b, walkInInCycle: cycle.w } : {}),
    })
    .where(eq(serviceRuntime.serviceId, serviceId));
}

async function getTicket(tx: DbLike, branchId: string, ticketId: string, lock = false): Promise<TicketRow> {
  const q = tx.select().from(tickets).where(and(eq(tickets.id, ticketId), eq(tickets.branchId, branchId)));
  const [t] = lock ? await q.for('update') : await q;
  if (!t) throw new AppError('NOT_FOUND');
  return t;
}

async function getService(tx: DbLike, branchId: string, serviceId: string): Promise<ServiceRow> {
  const [s] = await tx.select().from(services).where(and(eq(services.id, serviceId), eq(services.branchId, branchId), eq(services.isDeleted, false)));
  if (!s) throw new AppError('NOT_FOUND');
  return s;
}

async function laneKeys(tx: DbLike, serviceId: string, lane: Lane, excludeTicketId: string): Promise<number[]> {
  const rows = await tx
    .select({ k: tickets.positionKey })
    .from(tickets)
    .where(and(eq(tickets.serviceId, serviceId), eq(tickets.lane, lane), eq(tickets.status, 'waiting'), ne(tickets.id, excludeTicketId)))
    .orderBy(asc(tickets.positionKey), asc(tickets.joinedAt));
  return rows.map((r) => r.k).filter((k): k is number => k !== null);
}

/** Pick a counter to render the console for after a ticket action. */
async function consoleCounterFor(dbl: DbLike, staff: StaffLike, hint: string | null | undefined, serviceId?: string): Promise<string> {
  if (hint) return hint;
  const [held] = await dbl
    .select({ id: counters.id })
    .from(counters)
    .where(and(eq(counters.branchId, staff.branchId), eq(counters.currentStaffId, staff.id), eq(counters.isDeleted, false)))
    .orderBy(asc(counters.sortOrder))
    .limit(1);
  if (held) return held.id;
  if (serviceId) {
    const [c] = await dbl
      .select({ id: counters.id })
      .from(counters)
      .innerJoin(counterServices, eq(counterServices.counterId, counters.id))
      .where(and(eq(counters.branchId, staff.branchId), eq(counters.isDeleted, false), eq(counterServices.serviceId, serviceId)))
      .orderBy(asc(counters.sortOrder))
      .limit(1);
    if (c) return c.id;
  }
  const [any] = await dbl
    .select({ id: counters.id })
    .from(counters)
    .where(and(eq(counters.branchId, staff.branchId), eq(counters.isDeleted, false)))
    .orderBy(asc(counters.sortOrder))
    .limit(1);
  if (!any) throw new AppError('NOT_FOUND');
  return any.id;
}

async function consoleFor(staff: StaffLike, counterId: string): Promise<MinionConsole> {
  return buildConsole(db, counterId, staff);
}

// ---------------------------------------------------------------- counters

export async function openCounter(staff: StaffLike, counterId: string, force = false): Promise<MinionConsole> {
  await withTx(async (tx, fx) => {
    const counter = await lockCounter(tx, staff.branchId, counterId);
    if (staff.role !== 'admin') {
      const [allowed] = await tx
        .select({ c: staffCounters.counterId })
        .from(staffCounters)
        .where(and(eq(staffCounters.staffId, staff.id), eq(staffCounters.counterId, counterId)));
      if (!allowed) throw new AppError('FORBIDDEN', { reason: 'counter not assigned' });
    }
    const heldByOther = counter.status !== 'closed' && counter.currentStaffId && counter.currentStaffId !== staff.id;
    if (heldByOther && !(staff.role === 'admin' && force)) throw new AppError('COUNTER_IN_USE', { staffId: counter.currentStaffId });

    const t = now();
    if (counter.currentStaffId !== staff.id || counter.status === 'closed') {
      await tx.update(counterSessions).set({ closedAt: t }).where(and(eq(counterSessions.counterId, counterId), sql`${counterSessions.closedAt} is null`));
      await tx.insert(counterSessions).values({ counterId, staffId: staff.id, openedAt: t });
    }
    await tx.update(counters).set({ status: 'open', currentStaffId: staff.id, updatedAt: t }).where(eq(counters.id, counterId));
    await touchCounterServices(tx, fx, staff.branchId, counterId);
    fx.counterUpdated(counterId);
  });
  return consoleFor(staff, counterId);
}

/** Active-counter count changes ETAs: bump versions (id order) and announce. */
async function touchCounterServices(tx: Tx, fx: Effects, branchId: string, counterId: string): Promise<void> {
  const rows = await tx.select({ id: counterServices.serviceId }).from(counterServices).where(eq(counterServices.counterId, counterId));
  const ids = rows.map((r) => r.id).sort();
  if (!ids.length) return;
  const today = await branchToday(tx, branchId);
  await lockRuntimes(tx, ids, today);
  for (const id of ids) await bumpRuntime(tx, id);
  fx.queueUpdated(branchId, ids);
}

export async function closeCounter(staff: StaffLike, counterId: string): Promise<void> {
  await withTx(async (tx, fx) => {
    const counter = await lockCounter(tx, staff.branchId, counterId);
    if (counter.status === 'closed') return;
    if (staff.role !== 'admin' && counter.currentStaffId !== staff.id) throw new AppError('FORBIDDEN');
    const t = now();
    await tx.update(counterSessions).set({ closedAt: t }).where(and(eq(counterSessions.counterId, counterId), sql`${counterSessions.closedAt} is null`));
    // current_ticket_id stays: a called ticket remains called and is shown to the next opener.
    await tx.update(counters).set({ status: 'closed', currentStaffId: null, updatedAt: t }).where(eq(counters.id, counterId));
    await touchCounterServices(tx, fx, staff.branchId, counterId);
    fx.counterUpdated(counterId);
  });
}

async function setPaused(staff: StaffLike, counterId: string, pause: boolean): Promise<MinionConsole> {
  await withTx(async (tx, fx) => {
    const counter = await lockCounter(tx, staff.branchId, counterId);
    if (counter.status === 'closed') throw new AppError('COUNTER_NOT_OPEN');
    if (staff.role !== 'admin' && counter.currentStaffId !== staff.id) throw new AppError('COUNTER_NOT_OPEN');
    const target = pause ? 'paused' : 'open';
    if (counter.status === target) return;
    await tx.update(counters).set({ status: target, updatedAt: now() }).where(eq(counters.id, counterId));
    await touchCounterServices(tx, fx, staff.branchId, counterId);
    fx.counterUpdated(counterId);
  });
  return consoleFor(staff, counterId);
}
export const pauseCounter = (staff: StaffLike, counterId: string) => setPaused(staff, counterId, true);
export const resumeCounter = (staff: StaffLike, counterId: string) => setPaused(staff, counterId, false);

export async function getConsole(staff: StaffLike, counterId: string): Promise<MinionConsole> {
  const [counter] = await db
    .select()
    .from(counters)
    .where(and(eq(counters.id, counterId), eq(counters.branchId, staff.branchId), eq(counters.isDeleted, false)));
  if (!counter) throw new AppError('NOT_FOUND');
  if (staff.role !== 'admin' && counter.currentStaffId !== staff.id) {
    const [allowed] = await db
      .select({ c: staffCounters.counterId })
      .from(staffCounters)
      .where(and(eq(staffCounters.staffId, staff.id), eq(staffCounters.counterId, counterId)));
    if (!allowed) throw new AppError('FORBIDDEN');
  }
  return consoleFor(staff, counterId);
}

// ---------------------------------------------------------------- call next / specific

interface CallOpts {
  serviceId?: string | undefined;
  expectedCurrentTicketId: string | null;
  specificTicketId?: string;
}

type CallOutcome =
  | { kind: 'stale' }
  | { kind: 'empty'; completed: TicketRow | null }
  | { kind: 'called'; completed: TicketRow | null; called: TicketRow };

async function callCore(staff: StaffLike, counterId: string, o: CallOpts): Promise<NextResult> {
  const outcome = await withTx<CallOutcome>(async (tx, fx) => {
    // 1. counter FOR UPDATE
    const counter = await lockCounter(tx, staff.branchId, counterId);
    assertCanCall(counter, staff);
    // 2. double-tap guard
    if ((counter.currentTicketId ?? null) !== (o.expectedCurrentTicketId ?? null)) return { kind: 'stale' };

    const today = await branchToday(tx, staff.branchId);
    const actor = actorOf(staff);
    const [currentRow] = counter.currentTicketId ? await tx.select().from(tickets).where(eq(tickets.id, counter.currentTicketId)) : [];

    // 4. candidate services
    const linked = await tx
      .select({ s: services })
      .from(counterServices)
      .innerJoin(services, eq(services.id, counterServices.serviceId))
      .where(and(eq(counterServices.counterId, counterId), eq(services.isDeleted, false)));
    let cands = linked.map((r) => r.s).filter((s) => s.status !== 'closed');
    let specificService: ServiceRow | undefined;
    if (o.specificTicketId) {
      const t0 = await getTicket(tx, staff.branchId, o.specificTicketId);
      assertTransition(t0.status, 'call_specific');
      specificService = linked.map((r) => r.s).find((s) => s.id === t0.serviceId);
      if (!specificService) throw new AppError('FORBIDDEN', { reason: 'service not served by this counter' });
      cands = [specificService];
    } else if (o.serviceId) {
      if (staff.role !== 'admin' && !staff.permissions.canChooseService) throw new AppError('FORBIDDEN', { permission: 'canChooseService' });
      if (!linked.some((r) => r.s.id === o.serviceId)) throw new AppError('VALIDATION_FAILED', { reason: 'service not served by this counter' });
      cands = cands.filter((s) => s.id === o.serviceId);
    }
    cands.sort((a, b) => (a.id < b.id ? -1 : 1));

    // 5. runtimes FOR UPDATE in service-id order (candidates + service of the ticket being completed)
    const lockIds = [...cands.map((s) => s.id), ...(currentRow ? [currentRow.serviceId] : [])];
    const runtimes = await lockRuntimes(tx, lockIds, today);

    // 3. complete current
    let completed: TicketRow | null = null;
    const bumped = new Set<string>();
    if (currentRow) {
      const [done] = await tx
        .update(tickets)
        .set({ status: 'served', completedAt: now(), servedBy: staff.id, version: bump(), updatedAt: now() })
        .where(and(eq(tickets.id, currentRow.id), eq(tickets.status, 'called')))
        .returning();
      if (done) {
        completed = done;
        bumped.add(done.serviceId);
        await insertTicketEvent(tx, { ticketId: done.id, branchId: done.branchId, serviceId: done.serviceId, type: 'served', actorType: actor, actorId: staff.id, counterId });
        fx.ticketUpdated(done.id, 'served');
      }
    }

    // choose the head ticket
    let pick: { ticket: TicketRow; service: ServiceRow; lane: Lane } | null = null;
    if (o.specificTicketId) {
      const t = await getTicket(tx, staff.branchId, o.specificTicketId, true);
      assertTransition(t.status, 'call_specific');
      pick = { ticket: t, service: specificService!, lane: t.lane ?? 'walk_in' };
    } else {
      let best: { id: string; key: number; service: ServiceRow; lane: Lane } | null = null;
      for (const s of cands) {
        const rt = runtimes.get(s.id)!;
        const laneRows = await tx
          .selectDistinct({ lane: tickets.lane })
          .from(tickets)
          .where(and(eq(tickets.serviceId, s.id), eq(tickets.status, 'waiting')));
        const hasBooked = laneRows.some((r) => r.lane === 'booked');
        const hasWalkIn = laneRows.some((r) => r.lane === 'walk_in');
        const ratio = effectiveRatio(s.config.mode, s.config.queue.bookedToWalkInRatio as [number, number]);
        const lane = chooseLane(ratio, { b: rt.bookedInCycle, w: rt.walkInInCycle }, hasBooked, hasWalkIn);
        if (!lane) continue;
        const [head] = await tx
          .select({ id: tickets.id, key: tickets.positionKey })
          .from(tickets)
          .where(and(eq(tickets.serviceId, s.id), eq(tickets.lane, lane), eq(tickets.status, 'waiting')))
          .orderBy(asc(tickets.positionKey), asc(tickets.joinedAt))
          .limit(1)
          .for('update', { skipLocked: true });
        if (!head) continue;
        const key = head.key ?? Number.POSITIVE_INFINITY;
        if (!best || key < best.key) best = { id: head.id, key, service: s, lane };
      }
      if (best) {
        const t = await getTicket(tx, staff.branchId, best.id);
        pick = { ticket: t, service: best.service, lane: best.lane };
      }
    }

    // 6. nothing to call
    if (!pick) {
      if (currentRow) await tx.update(counters).set({ currentTicketId: null, updatedAt: now() }).where(eq(counters.id, counterId));
      for (const sid of bumped) await bumpRuntime(tx, sid);
      if (completed) {
        fx.queueUpdated(staff.branchId, [...bumped]);
        fx.counterUpdated(counterId);
        for (const sid of bumped) fx.job('notify.evaluate', { serviceId: sid });
      }
      return { kind: 'empty', completed };
    }

    // 7. call it
    const t = now();
    const [called] = await tx
      .update(tickets)
      .set({ status: 'called', counterId, calledAt: t, positionKey: null, version: bump(), updatedAt: t })
      .where(eq(tickets.id, pick.ticket.id))
      .returning();
    await tx.update(counters).set({ currentTicketId: called!.id, updatedAt: t }).where(eq(counters.id, counterId));
    const pickedSvc = pick.service;
    if (o.specificTicketId) {
      // out-of-order call does not consume the lane cycle
      bumped.add(pickedSvc.id);
      for (const sid of bumped) await bumpRuntime(tx, sid);
    } else {
      const rt = runtimes.get(pickedSvc.id)!;
      const ratio = effectiveRatio(pickedSvc.config.mode, pickedSvc.config.queue.bookedToWalkInRatio as [number, number]);
      const next = advanceCycle(ratio, { b: rt.bookedInCycle, w: rt.walkInInCycle }, pick.lane);
      await bumpRuntime(tx, pickedSvc.id, next);
      bumped.delete(pickedSvc.id);
      for (const sid of bumped) await bumpRuntime(tx, sid);
      bumped.add(pickedSvc.id);
    }
    await insertTicketEvent(tx, {
      ticketId: called!.id,
      branchId: called!.branchId,
      serviceId: called!.serviceId,
      type: 'called',
      actorType: actor,
      actorId: staff.id,
      counterId,
      data: o.specificTicketId ? { specific: true } : {},
    });

    fx.queueUpdated(staff.branchId, [...bumped]);
    fx.ticketUpdated(called!.id, 'called');
    fx.counterUpdated(counterId);
    if (pickedSvc.config.notifications.onCalled) fx.job('notify.direct', { ticketId: called!.id, trigger: 'called' });
    for (const sid of bumped) fx.job('notify.evaluate', { serviceId: sid });
    return { kind: 'called', completed, called: called! };
  });

  const console = await consoleFor(staff, counterId);
  if (outcome.kind === 'stale') return { outcome: 'stale', console };
  const completed = outcome.completed ? await staffTicketFor(db, outcome.completed) : undefined;
  if (outcome.kind === 'empty') return { outcome: 'empty', ...(completed ? { completed } : {}), console };
  return { outcome: 'called', ...(completed ? { completed } : {}), called: await staffTicketFor(db, outcome.called), console };
}

export function callNext(staff: StaffLike, counterId: string, body: { serviceId?: string | undefined; expectedCurrentTicketId: string | null }): Promise<NextResult> {
  return callCore(staff, counterId, body);
}

export function callSpecific(staff: StaffLike, counterId: string, ticketId: string, body: { expectedCurrentTicketId: string | null }): Promise<NextResult> {
  if (staff.role !== 'admin' && !staff.permissions.canCallOutOfOrder) throw new AppError('FORBIDDEN', { permission: 'canCallOutOfOrder' });
  return callCore(staff, counterId, { expectedCurrentTicketId: body.expectedCurrentTicketId, specificTicketId: ticketId });
}

// ---------------------------------------------------------------- ticket actions on a called ticket

/**
 * Lock chain for a called ticket: counter -> runtimes -> ticket (re-validated).
 * `extraServiceIds` are locked together with the ticket's service, in id order.
 */
async function withCalledTicket<T>(
  staff: StaffLike,
  ticketId: string,
  action: 'complete' | 'skip' | 'recall' | 'transfer',
  extraServiceIds: string[],
  fn: (ctx: { tx: Tx; fx: Effects; counter: CounterRow; ticket: TicketRow; today: string }) => Promise<T>,
): Promise<{ result: T; counterId: string }> {
  return withTx(async (tx, fx) => {
    const t0 = await getTicket(tx, staff.branchId, ticketId);
    assertTransition(t0.status, action);
    if (!t0.counterId) throw new AppError('INVALID_STATE_TRANSITION', { reason: 'ticket has no counter' });
    const counter = await lockCounter(tx, staff.branchId, t0.counterId);
    assertHolds(counter, staff);
    const today = await branchToday(tx, staff.branchId);
    await lockRuntimes(tx, [t0.serviceId, ...extraServiceIds], today);
    const ticket = await getTicket(tx, staff.branchId, ticketId, true);
    assertTransition(ticket.status, action);
    if (ticket.counterId !== counter.id) throw new AppError('CONFLICT');
    const result = await fn({ tx, fx, counter, ticket, today });
    return { result, counterId: counter.id };
  });
}

export async function completeTicket(staff: StaffLike, ticketId: string): Promise<{ console: MinionConsole }> {
  const { counterId } = await withCalledTicket(staff, ticketId, 'complete', [], async ({ tx, fx, counter, ticket }) => {
    const t = now();
    await tx
      .update(tickets)
      .set({ status: 'served', completedAt: t, servedBy: staff.id, version: bump(), updatedAt: t })
      .where(eq(tickets.id, ticket.id));
    if (counter.currentTicketId === ticket.id) await tx.update(counters).set({ currentTicketId: null, updatedAt: t }).where(eq(counters.id, counter.id));
    await bumpRuntime(tx, ticket.serviceId);
    await insertTicketEvent(tx, { ticketId: ticket.id, branchId: ticket.branchId, serviceId: ticket.serviceId, type: 'served', actorType: actorOf(staff), actorId: staff.id, counterId: counter.id });
    fx.queueUpdated(ticket.branchId, [ticket.serviceId]).ticketUpdated(ticket.id, 'served').counterUpdated(counter.id).job('notify.evaluate', { serviceId: ticket.serviceId });
  });
  return { console: await consoleFor(staff, counterId) };
}

export async function skipTicket(staff: StaffLike, ticketId: string): Promise<{ ticket: StaffTicket; console: MinionConsole }> {
  const { result, counterId } = await withCalledTicket(staff, ticketId, 'skip', [], async ({ tx, fx, counter, ticket }) => {
    const [svc] = await tx.select().from(services).where(eq(services.id, ticket.serviceId));
    const policy = svc!.config.noShow;
    const t = now();
    const skipCount = ticket.skipCount + 1;
    await tx.update(counters).set({ currentTicketId: null, updatedAt: t }).where(and(eq(counters.id, counter.id), eq(counters.currentTicketId, ticket.id)));

    const base = { skipCount, counterId: null, version: bump(), updatedAt: t };
    let updated: TicketRow;
    let event: TicketEventType;
    if (policy.policy === 'remove' || skipCount > policy.maxSkips) {
      [updated] = await tx.update(tickets).set({ ...base, status: 'no_show', completedAt: t }).where(eq(tickets.id, ticket.id)).returning() as [TicketRow];
      event = 'no_show';
    } else if (policy.policy === 'grace') {
      const graceEnd = new Date(t.getTime() + policy.graceMinutes * 60_000);
      [updated] = await tx.update(tickets).set({ ...base, status: 'skipped', skipGraceEndsAt: graceEnd }).where(eq(tickets.id, ticket.id)).returning() as [TicketRow];
      event = 'skipped';
      fx.job('skip.graceExpire', { ticketId: ticket.id }, { startAfter: graceEnd });
    } else {
      const lane: Lane = ticket.lane ?? 'walk_in';
      const keys = await laneKeys(tx, ticket.serviceId, lane, ticket.id);
      const key = keyAfterN(keys, policy.pushBackPositions, t.getTime());
      [updated] = await tx
        .update(tickets)
        .set({ ...base, status: 'waiting', calledAt: null, lane, positionKey: key, approachingNotifiedAt: null })
        .where(eq(tickets.id, ticket.id))
        .returning() as [TicketRow];
      event = 'pushed_back';
    }
    await bumpRuntime(tx, ticket.serviceId);
    await insertTicketEvent(tx, {
      ticketId: ticket.id,
      branchId: ticket.branchId,
      serviceId: ticket.serviceId,
      type: event,
      actorType: actorOf(staff),
      actorId: staff.id,
      counterId: counter.id,
      data: { skipCount },
    });
    fx.queueUpdated(ticket.branchId, [ticket.serviceId]).ticketUpdated(ticket.id, event).counterUpdated(counter.id).job('notify.evaluate', { serviceId: ticket.serviceId });
    if (svc!.config.notifications.onSkipped) fx.job('notify.direct', { ticketId: ticket.id, trigger: 'skipped' });
    return updated;
  });
  return { ticket: await staffTicketFor(db, result), console: await consoleFor(staff, counterId) };
}

export async function recallTicket(staff: StaffLike, ticketId: string): Promise<{ ticket: StaffTicket; console: MinionConsole }> {
  const { result, counterId } = await withCalledTicket(staff, ticketId, 'recall', [], async ({ tx, fx, counter, ticket }) => {
    checkRateLimit(`recall:${ticket.id}`, 1, 20_000);
    const [updated] = await tx.update(tickets).set({ version: bump(), updatedAt: now() }).where(eq(tickets.id, ticket.id)).returning();
    await insertTicketEvent(tx, { ticketId: ticket.id, branchId: ticket.branchId, serviceId: ticket.serviceId, type: 'recalled', actorType: actorOf(staff), actorId: staff.id, counterId: counter.id });
    fx.ticketUpdated(ticket.id, 'recalled').counterUpdated(counter.id).job('notify.direct', { ticketId: ticket.id, trigger: 'recalled' });
    return updated!;
  });
  return { ticket: await staffTicketFor(db, result), console: await consoleFor(staff, counterId) };
}

// ---------------------------------------------------------------- restore / transfer

export async function restoreTicket(staff: StaffLike, ticketId: string): Promise<{ ticket: StaffTicket; console: MinionConsole }> {
  const updated = await withTx(async (tx, fx) => {
    const t0 = await getTicket(tx, staff.branchId, ticketId);
    assertTransition(t0.status, 'restore');
    const today = await branchToday(tx, staff.branchId);
    await lockRuntimes(tx, [t0.serviceId], today);
    const ticket = await getTicket(tx, staff.branchId, ticketId, true);
    assertTransition(ticket.status, 'restore');
    const t = now();
    if (!ticket.skipGraceEndsAt || t >= ticket.skipGraceEndsAt) throw new AppError('GRACE_EXPIRED');
    const [svc] = await tx.select().from(services).where(eq(services.id, ticket.serviceId));
    const lane: Lane = ticket.lane ?? 'walk_in';
    const keys = await laneKeys(tx, ticket.serviceId, lane, ticket.id);
    const key = keyAfterN(keys, svc!.config.noShow.pushBackPositions, t.getTime());
    const [row] = await tx
      .update(tickets)
      .set({ status: 'waiting', lane, positionKey: key, skipGraceEndsAt: null, approachingNotifiedAt: null, counterId: null, calledAt: null, version: bump(), updatedAt: t })
      .where(eq(tickets.id, ticket.id))
      .returning();
    await bumpRuntime(tx, ticket.serviceId);
    await insertTicketEvent(tx, { ticketId: ticket.id, branchId: ticket.branchId, serviceId: ticket.serviceId, type: 'rejoined', actorType: actorOf(staff), actorId: staff.id, data: { restored: true } });
    fx.queueUpdated(ticket.branchId, [ticket.serviceId]).ticketUpdated(ticket.id, 'rejoined').job('notify.evaluate', { serviceId: ticket.serviceId });
    return row!;
  });
  const counterId = await consoleCounterFor(db, staff, null, updated.serviceId);
  return { ticket: await staffTicketFor(db, updated), console: await consoleFor(staff, counterId) };
}

export async function transferTicket(staff: StaffLike, ticketId: string, toServiceId: string): Promise<{ ticket: StaffTicket; console: MinionConsole }> {
  if (staff.role !== 'admin' && !staff.permissions.canTransfer) throw new AppError('FORBIDDEN', { permission: 'canTransfer' });
  const out = await withTx(async (tx, fx) => {
    const t0 = await getTicket(tx, staff.branchId, ticketId);
    assertTransition(t0.status, 'transfer');
    const target = await getService(tx, staff.branchId, toServiceId);
    if (target.id === t0.serviceId) throw new AppError('VALIDATION_FAILED', { reason: 'ticket is already in that service' });
    if (!target.config.transfer.allowed) throw new AppError('MODE_NOT_SUPPORTED', { reason: 'transfers not allowed into this service' });
    if (target.status === 'closed') throw new AppError('QUEUE_CLOSED');

    // lock order: counter (if called) -> runtimes by id -> ticket
    let counter: CounterRow | null = null;
    if (t0.status === 'called') {
      if (!t0.counterId) throw new AppError('INVALID_STATE_TRANSITION');
      counter = await lockCounter(tx, staff.branchId, t0.counterId);
      assertHolds(counter, staff);
    }
    const today = await branchToday(tx, staff.branchId);
    await lockRuntimes(tx, [t0.serviceId, target.id], today);
    const ticket = await getTicket(tx, staff.branchId, ticketId, true);
    assertTransition(ticket.status, 'transfer');
    if (ticket.serviceId !== t0.serviceId || ticket.counterId !== t0.counterId) throw new AppError('CONFLICT');

    const t = now();
    const lane: Lane = ticket.lane === 'booked' && target.config.mode !== 'walk_in' ? 'booked' : 'walk_in';
    const keys = await laneKeys(tx, target.id, lane, ticket.id);
    const placement = target.config.transfer.placement;
    const key =
      placement === 'keep_original_time'
        ? (ticket.checkedInAt ?? ticket.joinedAt).getTime()
        : placement === 'front'
          ? keyAfterN(keys, 0, t.getTime())
          : keyAfterN(keys, Number.POSITIVE_INFINITY, t.getTime());
    const [row] = await tx
      .update(tickets)
      .set({ serviceId: target.id, status: 'waiting', lane, positionKey: key, counterId: null, calledAt: null, approachingNotifiedAt: null, version: bump(), updatedAt: t })
      .where(eq(tickets.id, ticket.id))
      .returning();
    if (counter && counter.currentTicketId === ticket.id) await tx.update(counters).set({ currentTicketId: null, updatedAt: t }).where(eq(counters.id, counter.id));
    await bumpRuntime(tx, ticket.serviceId);
    await bumpRuntime(tx, target.id);
    await insertTicketEvent(tx, {
      ticketId: ticket.id,
      branchId: ticket.branchId,
      serviceId: target.id,
      type: 'transferred',
      actorType: actorOf(staff),
      actorId: staff.id,
      counterId: counter?.id ?? null,
      data: { from: ticket.serviceId, to: target.id },
    });
    fx.queueUpdated(ticket.branchId, [ticket.serviceId, target.id]).ticketUpdated(ticket.id, 'transferred');
    if (counter) fx.counterUpdated(counter.id);
    fx.job('notify.direct', { ticketId: ticket.id, trigger: 'transferred' });
    fx.job('notify.evaluate', { serviceId: ticket.serviceId }).job('notify.evaluate', { serviceId: target.id });
    return { row: row!, counterId: counter?.id ?? null };
  });
  const counterId = await consoleCounterFor(db, staff, out.counterId, out.row.serviceId);
  return { ticket: await staffTicketFor(db, out.row), console: await consoleFor(staff, counterId) };
}

// ---------------------------------------------------------------- grace expiry (job)

/** skipped -> no_show once the grace period has passed. No-op otherwise. */
export async function expireGrace(ticketId: string): Promise<void> {
  await withTx(async (tx, fx) => {
    const [t0] = await tx.select().from(tickets).where(eq(tickets.id, ticketId));
    if (!t0 || t0.status !== 'skipped') return;
    const [t] = await tx.select().from(tickets).where(eq(tickets.id, ticketId)).for('update');
    if (!t || t.status !== 'skipped') return;
    const at = now();
    if (t.skipGraceEndsAt && at < t.skipGraceEndsAt) return;
    assertTransition(t.status, 'expire_grace');
    await tx.update(tickets).set({ status: 'no_show', completedAt: at, version: bump(), updatedAt: at }).where(eq(tickets.id, t.id));
    await insertTicketEvent(tx, { ticketId: t.id, branchId: t.branchId, serviceId: t.serviceId, type: 'no_show', actorType: 'system', data: { reason: 'grace_expired' } });
    fx.ticketUpdated(t.id, 'no_show');
  });
}

// ---------------------------------------------------------------- search

export async function searchTickets(staff: StaffLike, q: string): Promise<StaffTicket[]> {
  const [b] = await db.select({ tz: branches.timezone }).from(branches).where(eq(branches.id, staff.branchId));
  if (!b) throw new AppError('NOT_FOUND');
  const today = localDate(now(), b.tz);
  const norm = q.trim().toUpperCase().replace(/[\s-]/g, '');
  const conds = [sql`replace(upper(${tickets.tokenLabel}), '-', '') = ${norm}`];
  if (/^\d{4}$/.test(norm)) conds.push(sql`${tickets.phone} like ${'%' + norm}`);
  const rows = await db
    .select()
    .from(tickets)
    .where(and(eq(tickets.branchId, staff.branchId), eq(tickets.localDate, today), inArray(tickets.status, ['booked', 'waiting', 'called', 'skipped', 'served', 'no_show']), sql`(${sql.join(conds, sql` or `)})`))
    .orderBy(asc(tickets.joinedAt))
    .limit(20);
  return staffTicketsFor(db, rows);
}

// ---------------------------------------------------------------- staff check-in

/** Minion/admin checks a booked ticket in (geofence skipped: the staff member vouches for presence). */
export async function staffCheckIn(staff: StaffLike, ticketId: string): Promise<StaffTicket> {
  const row = await withTx(async (tx, fx) => {
    const ticket = await getTicket(tx, staff.branchId, ticketId);
    return checkInTicketTx(tx, fx, ticket, { type: staff.role === 'admin' ? 'admin' : 'minion', id: staff.id }, { skipGeofence: true });
  });
  return staffTicketFor(db, row);
}
