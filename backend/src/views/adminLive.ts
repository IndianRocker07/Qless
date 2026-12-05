import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { etaMinutes, localDate, type AdminLive } from '@qless/shared';
import type { DbLike } from '../db/client';
import { branches, counters, services, staff, tickets } from '../db/schema';
import { AppError } from '../lib/errors';
import { countActiveCountersForService } from '../repo/queue';
import { toStaffTicket } from './staffTicket';

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Admin live dashboard (SPEC §8.4). All figures are scoped to `branchId` and the branch-local date of `at`. */
export async function buildAdminLive(db: DbLike, branchId: string, at: Date): Promise<AdminLive> {
  const [branch] = await db.select({ timezone: branches.timezone }).from(branches).where(eq(branches.id, branchId));
  if (!branch) throw new AppError('NOT_FOUND');
  const today = localDate(at, branch.timezone);
  const atIso = at.toISOString();
  const entered = sql`coalesce(${tickets.checkedInAt}, ${tickets.joinedAt})`;

  const [svcRows, counterRows, todayStats, queueStats, counterServed, totals] = await Promise.all([
    db
      .select()
      .from(services)
      .where(and(eq(services.branchId, branchId), eq(services.isDeleted, false)))
      .orderBy(asc(services.sortOrder), asc(services.createdAt)),
    db
      .select({ c: counters, staffName: staff.name })
      .from(counters)
      .leftJoin(staff, eq(staff.id, counters.currentStaffId))
      .where(and(eq(counters.branchId, branchId), eq(counters.isDeleted, false)))
      .orderBy(asc(counters.sortOrder), asc(counters.createdAt)),
    // today's tickets per service
    db
      .select({
        serviceId: tickets.serviceId,
        booked: sql<number>`count(*) filter (where ${tickets.status} = 'booked')::int`,
        avgWaitSec: sql<number | null>`(avg(extract(epoch from (${tickets.calledAt} - ${entered}))) filter (where ${tickets.calledAt} is not null))::float8`,
      })
      .from(tickets)
      .where(and(eq(tickets.branchId, branchId), eq(tickets.localDate, today)))
      .groupBy(tickets.serviceId),
    // live queue state per service (independent of date)
    db
      .select({
        serviceId: tickets.serviceId,
        waiting: sql<number>`count(*) filter (where ${tickets.status} = 'waiting')::int`,
        called: sql<number>`count(*) filter (where ${tickets.status} = 'called')::int`,
        longestSec: sql<number | null>`(max(extract(epoch from (${atIso}::timestamptz - ${entered}))) filter (where ${tickets.status} = 'waiting'))::float8`,
      })
      .from(tickets)
      .where(and(eq(tickets.branchId, branchId), inArray(tickets.status, ['waiting', 'called'])))
      .groupBy(tickets.serviceId),
    db
      .select({ counterId: tickets.counterId, n: sql<number>`count(*)::int` })
      .from(tickets)
      .where(and(eq(tickets.branchId, branchId), eq(tickets.localDate, today), eq(tickets.status, 'served')))
      .groupBy(tickets.counterId),
    db
      .select({
        joined: sql<number>`count(*) filter (where ${tickets.status} <> 'booked')::int`,
        served: sql<number>`count(*) filter (where ${tickets.status} = 'served')::int`,
        noShow: sql<number>`count(*) filter (where ${tickets.status} = 'no_show')::int`,
        cancelled: sql<number>`count(*) filter (where ${tickets.status} = 'cancelled')::int`,
      })
      .from(tickets)
      .where(and(eq(tickets.branchId, branchId), eq(tickets.localDate, today))),
  ]);

  const todayBy = new Map(todayStats.map((r) => [r.serviceId, r]));
  const queueBy = new Map(queueStats.map((r) => [r.serviceId, r]));
  const servedBy = new Map(counterServed.map((r) => [r.counterId, r.n]));

  const serviceOut: AdminLive['services'] = [];
  for (const s of svcRows) {
    const td = todayBy.get(s.id);
    const q = queueBy.get(s.id);
    const waiting = q?.waiting ?? 0;
    const activeCounters = await countActiveCountersForService(db, s.id);
    serviceOut.push({
      id: s.id,
      name: s.name,
      status: s.status,
      waiting,
      bookedNotArrived: td?.booked ?? 0,
      calledNow: q?.called ?? 0,
      avgWaitTodayMin: td?.avgWaitSec != null ? round1(Math.max(0, td.avgWaitSec) / 60) : null,
      longestWaitMin: q?.longestSec != null ? round1(Math.max(0, q.longestSec) / 60) : null,
      etaNewJoinerMin: s.status === 'closed' ? null : etaMinutes(waiting, s.config.avgServiceMinutes, activeCounters),
    });
  }

  const currentIds = counterRows.map((r) => r.c.currentTicketId).filter((x): x is string => !!x);
  const currentRows = currentIds.length
    ? await db.select().from(tickets).where(and(eq(tickets.branchId, branchId), inArray(tickets.id, currentIds)))
    : [];
  const currentById = new Map(currentRows.map((t) => [t.id, t]));
  const nameBySvc = new Map(svcRows.map((s) => [s.id, s.name]));

  const counterOut: AdminLive['counters'] = counterRows.map(({ c, staffName }) => {
    const t = c.currentTicketId ? currentById.get(c.currentTicketId) : undefined;
    return {
      id: c.id,
      name: c.name,
      status: c.status,
      minion: c.currentStaffId && staffName ? { id: c.currentStaffId, name: staffName } : null,
      current: t ? toStaffTicket(t, nameBySvc.get(t.serviceId) ?? '') : null,
      servedToday: servedBy.get(c.id) ?? 0,
    };
  });

  const t = totals[0];
  return {
    services: serviceOut,
    counters: counterOut,
    totals: { joinedToday: t?.joined ?? 0, servedToday: t?.served ?? 0, noShowToday: t?.noShow ?? 0, cancelledToday: t?.cancelled ?? 0 },
  };
}
