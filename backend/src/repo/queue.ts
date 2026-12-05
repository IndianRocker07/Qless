import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { ActorType, TicketEventType } from '@qless/shared';
import { effectiveRatio, projectOrder } from '@qless/shared';
import type { DbLike, Tx } from '../db/client';
import {
  branches,
  counterServices,
  counters,
  serviceRuntime,
  services,
  ticketEvents,
  tickets,
  tokenSequences,
  type BranchRow,
  type ServiceRow,
  type ServiceRuntimeRow,
  type TicketRow,
} from '../db/schema';

export async function getServiceWithBranch(db: DbLike, serviceId: string): Promise<{ service: ServiceRow; branch: BranchRow } | null> {
  const [r] = await db
    .select({ service: services, branch: branches })
    .from(services)
    .innerJoin(branches, eq(branches.id, services.branchId))
    .where(eq(services.id, serviceId));
  return r ?? null;
}

/**
 * Get (creating if missing) the service_runtime row. If its local_date differs from `localDate`,
 * the cycle counters are reset (daily reset). `forUpdate` takes a row lock (lock order: counter -> runtime -> tickets).
 */
export async function loadRuntime(tx: Tx, serviceId: string, localDate: string, opts: { forUpdate?: boolean } = {}): Promise<ServiceRuntimeRow> {
  await tx.insert(serviceRuntime).values({ serviceId, localDate }).onConflictDoNothing();
  const q = tx.select().from(serviceRuntime).where(eq(serviceRuntime.serviceId, serviceId));
  const [row] = opts.forUpdate ? await q.for('update') : await q;
  if (!row) throw new Error(`service_runtime missing for ${serviceId}`);
  if (row.localDate !== localDate) {
    const [upd] = await tx
      .update(serviceRuntime)
      .set({ localDate, bookedInCycle: 0, walkInInCycle: 0, version: sql`${serviceRuntime.version} + 1` })
      .where(eq(serviceRuntime.serviceId, serviceId))
      .returning();
    return upd!;
  }
  return row;
}

/** Waiting tickets of a service split by lane, each ordered by position_key asc. */
export async function getLaneTickets(db: DbLike, serviceId: string): Promise<{ booked: TicketRow[]; walkIn: TicketRow[] }> {
  const rows = await db
    .select()
    .from(tickets)
    .where(and(eq(tickets.serviceId, serviceId), eq(tickets.status, 'waiting')))
    .orderBy(asc(tickets.positionKey), asc(tickets.joinedAt));
  return { booked: rows.filter((r) => r.lane === 'booked'), walkIn: rows.filter((r) => r.lane === 'walk_in') };
}

/** Waiting tickets in projected call order (merged lanes by ratio + current cycle). */
export async function getProjectedOrder(db: DbLike, service: Pick<ServiceRow, 'id' | 'config'>): Promise<TicketRow[]> {
  const [{ booked, walkIn }, [rt]] = await Promise.all([
    getLaneTickets(db, service.id),
    db.select().from(serviceRuntime).where(eq(serviceRuntime.serviceId, service.id)),
  ]);
  const ratio = effectiveRatio(service.config.mode, service.config.queue.bookedToWalkInRatio as [number, number]);
  const order = projectOrder(
    booked.map((t) => t.id),
    walkIn.map((t) => t.id),
    ratio,
    { b: rt?.bookedInCycle ?? 0, w: rt?.walkInInCycle ?? 0 },
  );
  const byId = new Map([...booked, ...walkIn].map((t) => [t.id, t]));
  return order.map((id) => byId.get(id)!).filter(Boolean);
}

/** Number of open (non-deleted) counters that serve the service; at least 1 (for ETA maths). */
export async function countActiveCountersForService(db: DbLike, serviceId: string): Promise<number> {
  const [r] = await db
    .select({ n: sql<number>`count(distinct ${counters.id})::int` })
    .from(counterServices)
    .innerJoin(counters, eq(counters.id, counterServices.counterId))
    .where(and(eq(counterServices.serviceId, serviceId), eq(counters.status, 'open'), eq(counters.isDeleted, false)));
  return Math.max(1, r?.n ?? 0);
}

/** Token labels currently being served (status called), per service, oldest call first. */
export async function nowServingByService(db: DbLike, serviceIds: string[]): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = Object.fromEntries(serviceIds.map((id) => [id, [] as string[]]));
  if (!serviceIds.length) return out;
  const rows = await db
    .select({ serviceId: tickets.serviceId, label: tickets.tokenLabel })
    .from(tickets)
    .where(and(inArray(tickets.serviceId, serviceIds), eq(tickets.status, 'called')))
    .orderBy(asc(tickets.calledAt));
  for (const r of rows) out[r.serviceId]?.push(r.label);
  return out;
}

export async function waitingCountsByService(db: DbLike, serviceIds: string[]): Promise<Record<string, number>> {
  const out: Record<string, number> = Object.fromEntries(serviceIds.map((id) => [id, 0]));
  if (!serviceIds.length) return out;
  const rows = await db
    .select({ serviceId: tickets.serviceId, n: sql<number>`count(*)::int` })
    .from(tickets)
    .where(and(inArray(tickets.serviceId, serviceIds), eq(tickets.status, 'waiting')))
    .groupBy(tickets.serviceId);
  for (const r of rows) out[r.serviceId] = r.n;
  return out;
}

/** Bump service_runtime.version (realtime version). Returns the new version. */
export async function bumpServiceVersion(tx: Tx, serviceId: string): Promise<number> {
  const [r] = await tx
    .insert(serviceRuntime)
    .values({ serviceId, localDate: sql`(now() at time zone 'UTC')::date`, version: 1 })
    .onConflictDoUpdate({ target: serviceRuntime.serviceId, set: { version: sql`${serviceRuntime.version} + 1` } })
    .returning({ version: serviceRuntime.version });
  return Number(r!.version);
}

export interface TicketEventInput {
  ticketId: string;
  branchId: string;
  serviceId: string;
  type: TicketEventType;
  actorType: ActorType;
  actorId?: string | null;
  counterId?: string | null;
  data?: Record<string, unknown>;
}

export async function insertTicketEvent(tx: Tx, e: TicketEventInput): Promise<void> {
  await tx.insert(ticketEvents).values({
    ticketId: e.ticketId,
    branchId: e.branchId,
    serviceId: e.serviceId,
    type: e.type,
    actorType: e.actorType,
    actorId: e.actorId ?? null,
    counterId: e.counterId ?? null,
    data: e.data ?? {},
  });
}

/** §7.2 token number upsert. Returns the next number for (service, localDate). */
export async function nextTokenNumber(tx: Tx, serviceId: string, localDate: string): Promise<number> {
  const [r] = await tx
    .insert(tokenSequences)
    .values({ serviceId, localDate, lastNumber: 1 })
    .onConflictDoUpdate({ target: [tokenSequences.serviceId, tokenSequences.localDate], set: { lastNumber: sql`${tokenSequences.lastNumber} + 1` } })
    .returning({ n: tokenSequences.lastNumber });
  return r!.n;
}

/** 'A' + 7 -> 'A-007'; 4+ digits are not padded further. */
export function formatTokenLabel(prefix: string, n: number): string {
  return `${prefix}-${String(n).padStart(3, '0')}`;
}
