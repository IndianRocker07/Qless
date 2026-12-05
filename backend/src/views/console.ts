import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { localDate, type MinionConsole, type StaffTicket } from '@qless/shared';
import type { DbLike } from '../db/client';
import { branches, counters, counterServices, services, slotWindows, tickets, type TicketRow } from '../db/schema';
import { AppError } from '../lib/errors';
import { now } from '../lib/time';
import { getProjectedOrder } from '../repo/queue';
import type { StaffCtx } from '../types';
import { toStaffTicket } from './staffTicket';

/** Convert ticket rows to StaffTicket DTOs (batched lookups of service names + slot windows). Keeps input order. */
export async function staffTicketsFor(db: DbLike, rows: TicketRow[]): Promise<StaffTicket[]> {
  if (!rows.length) return [];
  const serviceIds = [...new Set(rows.map((r) => r.serviceId))];
  const windowIds = [...new Set(rows.map((r) => r.slotWindowId).filter((x): x is string => !!x))];
  const [svcs, wins] = await Promise.all([
    db.select({ id: services.id, name: services.name }).from(services).where(inArray(services.id, serviceIds)),
    windowIds.length
      ? db.select({ id: slotWindows.id, startsAt: slotWindows.startsAt, endsAt: slotWindows.endsAt }).from(slotWindows).where(inArray(slotWindows.id, windowIds))
      : Promise.resolve([] as Array<{ id: string; startsAt: Date; endsAt: Date }>),
  ]);
  const names = new Map(svcs.map((s) => [s.id, s.name]));
  const windows = new Map(wins.map((w) => [w.id, w]));
  return rows.map((r) => toStaffTicket(r, names.get(r.serviceId) ?? '', { slotWindow: r.slotWindowId ? (windows.get(r.slotWindowId) ?? null) : null }));
}

export async function staffTicketFor(db: DbLike, row: TicketRow): Promise<StaffTicket> {
  return (await staffTicketsFor(db, [row]))[0]!;
}

/** Console for a counter (read model). `staff` supplies branch scope + permissions. */
export async function buildConsole(db: DbLike, counterId: string, staff: Pick<StaffCtx, 'branchId' | 'permissions'>): Promise<MinionConsole> {
  const [counter] = await db
    .select()
    .from(counters)
    .where(and(eq(counters.id, counterId), eq(counters.branchId, staff.branchId), eq(counters.isDeleted, false)));
  if (!counter) throw new AppError('NOT_FOUND');
  const [branch] = await db.select({ timezone: branches.timezone }).from(branches).where(eq(branches.id, staff.branchId));
  const today = localDate(now(), branch?.timezone ?? 'Asia/Kolkata');

  const svcs = await db
    .select({ s: services })
    .from(counterServices)
    .innerJoin(services, eq(services.id, counterServices.serviceId))
    .where(and(eq(counterServices.counterId, counterId), eq(services.isDeleted, false)))
    .orderBy(asc(services.sortOrder), asc(services.name));
  const serviceRows = svcs.map((r) => r.s);
  const serviceIds = serviceRows.map((s) => s.id);

  const laneCounts = serviceIds.length
    ? await db
        .select({ serviceId: tickets.serviceId, lane: tickets.lane, n: sql<number>`count(*)::int` })
        .from(tickets)
        .where(and(inArray(tickets.serviceId, serviceIds), eq(tickets.status, 'waiting')))
        .groupBy(tickets.serviceId, tickets.lane)
    : [];
  const counts = new Map<string, { booked: number; walkIn: number }>();
  for (const r of laneCounts) {
    const c = counts.get(r.serviceId) ?? { booked: 0, walkIn: 0 };
    if (r.lane === 'booked') c.booked += r.n;
    else c.walkIn += r.n;
    counts.set(r.serviceId, c);
  }

  // upNext: per-service projected order, merged oldest-first (by position key), max 10.
  const streams: TicketRow[][] = [];
  for (const s of serviceRows) {
    if (s.status === 'closed') continue;
    streams.push((await getProjectedOrder(db, s)).slice(0, 10));
  }
  const merged: TicketRow[] = [];
  const idx = streams.map(() => 0);
  while (merged.length < 10) {
    let best = -1;
    let bestKey = Infinity;
    for (let i = 0; i < streams.length; i++) {
      const head = streams[i]![idx[i]!];
      if (!head) continue;
      const k = head.positionKey ?? Infinity;
      if (best === -1 || k < bestKey) {
        best = i;
        bestKey = k;
      }
    }
    if (best === -1) break;
    merged.push(streams[best]![idx[best]!]!);
    idx[best]!++;
  }

  let currentRow: TicketRow | undefined;
  if (counter.currentTicketId) {
    [currentRow] = await db.select().from(tickets).where(eq(tickets.id, counter.currentTicketId));
  }
  const dtos = await staffTicketsFor(db, [...(currentRow ? [currentRow] : []), ...merged]);
  const current = currentRow ? dtos[0]! : null;
  const upNext = currentRow ? dtos.slice(1) : dtos;

  const [stats] = await db
    .select({
      n: sql<number>`count(*)::int`,
      avg: sql<number | null>`avg(extract(epoch from (${tickets.completedAt} - ${tickets.calledAt})))::float8`,
    })
    .from(tickets)
    .where(and(eq(tickets.counterId, counterId), eq(tickets.status, 'served'), eq(tickets.localDate, today)));

  return {
    counter: { id: counter.id, name: counter.name, status: counter.status },
    services: serviceRows.map((s) => {
      const c = counts.get(s.id) ?? { booked: 0, walkIn: 0 };
      return {
        id: s.id,
        name: s.name,
        tokenPrefix: s.tokenPrefix,
        status: s.status,
        waitingCount: c.booked + c.walkIn,
        bookedWaitingCount: c.booked,
        walkInWaitingCount: c.walkIn,
      };
    }),
    current,
    upNext,
    permissions: staff.permissions,
    stats: { servedToday: stats?.n ?? 0, avgServiceSecToday: stats?.avg ?? null },
  };
}
