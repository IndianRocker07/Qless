import { and, desc, eq, gt, isNull, or, sql } from 'drizzle-orm';
import { branchTopic, checkInBounds, etaMinutes, ticketTopic, type TicketView, type UserTicketAction } from '@qless/shared';
import type { DbLike } from '../db/client';
import { announcements, branches, counters, services, slotWindows, tickets, type ServiceRow, type TicketRow } from '../db/schema';
import { AppError } from '../lib/errors';
import { now } from '../lib/time';
import { countActiveCountersForService, getProjectedOrder, nowServingByService } from '../repo/queue';

/** Latest unexpired announcement for a branch; with `serviceId`, only branch-wide ones or ones listing that service. */
export async function latestAnnouncement(db: DbLike, branchId: string, serviceId?: string) {
  const conds = [eq(announcements.branchId, branchId), or(isNull(announcements.expiresAt), gt(announcements.expiresAt, now()))];
  if (serviceId) {
    conds.push(or(isNull(announcements.serviceIds), sql`cardinality(${announcements.serviceIds}) = 0`, sql`${serviceId}::uuid = any(${announcements.serviceIds})`)!);
  }
  const [row] = await db
    .select()
    .from(announcements)
    .where(and(...conds))
    .orderBy(desc(announcements.createdAt))
    .limit(1);
  return row ?? null;
}

export function allowedActionsFor(ticket: TicketRow, service: Pick<ServiceRow, 'config'>, at: Date): UserTicketAction[] {
  const out: UserTicketAction[] = [];
  const d = service.config.userDefer;
  if (ticket.status === 'booked' || ticket.status === 'waiting' || ticket.status === 'skipped') out.push('cancel');
  if (ticket.status === 'waiting' && d.enabled && d.maxDefers - ticket.deferCount > 0) out.push('defer');
  if (ticket.status === 'booked') out.push('check_in');
  if (ticket.status === 'skipped' && ticket.skipGraceEndsAt && at.getTime() < ticket.skipGraceEndsAt.getTime()) out.push('rejoin');
  return out;
}

export async function buildTicketView(db: DbLike, ticketOrId: string | TicketRow): Promise<TicketView> {
  const t =
    typeof ticketOrId === 'string'
      ? (await db.select().from(tickets).where(eq(tickets.id, ticketOrId)))[0]
      : ((await db.select().from(tickets).where(eq(tickets.id, ticketOrId.id)))[0] ?? ticketOrId);
  if (!t) throw new AppError('NOT_FOUND');
  const [[service], [branch]] = await Promise.all([
    db.select().from(services).where(eq(services.id, t.serviceId)),
    db.select().from(branches).where(eq(branches.id, t.branchId)),
  ]);
  if (!service || !branch) throw new AppError('NOT_FOUND');
  const at = now();

  let position: number | null = null;
  let peopleAhead: number | null = null;
  let eta: number | null = null;
  if (t.status === 'waiting') {
    const [order, activeCounters] = await Promise.all([getProjectedOrder(db, service), countActiveCountersForService(db, service.id)]);
    const idx = order.findIndex((o) => o.id === t.id);
    if (idx >= 0) {
      position = idx + 1;
      peopleAhead = idx;
      eta = etaMinutes(idx, service.config.avgServiceMinutes, activeCounters);
    }
  }

  const [nowServingMap, win, counter, ann] = await Promise.all([
    nowServingByService(db, [service.id]),
    t.slotWindowId ? db.select().from(slotWindows).where(eq(slotWindows.id, t.slotWindowId)).then((r) => r[0] ?? null) : Promise.resolve(null),
    t.status === 'called' && t.counterId ? db.select({ id: counters.id, name: counters.name }).from(counters).where(eq(counters.id, t.counterId)).then((r) => r[0] ?? null) : Promise.resolve(null),
    latestAnnouncement(db, branch.id, service.id),
  ]);

  let slotWindow: TicketView['slotWindow'] = null;
  if (win) {
    const b = checkInBounds(win, service.config.slots);
    slotWindow = { startsAt: win.startsAt.toISOString(), endsAt: win.endsAt.toISOString(), checkInOpensAt: b.opensAt.toISOString(), checkInClosesAt: b.closesAt.toISOString() };
  }
  const d = service.config.userDefer;
  return {
    id: t.id,
    version: t.version,
    tokenLabel: t.tokenLabel,
    name: t.name,
    status: t.status,
    lane: t.lane,
    source: t.source,
    service: { id: service.id, name: service.name },
    branch: { id: branch.id, slug: branch.slug, name: branch.name, address: branch.address, lat: branch.lat, lng: branch.lng },
    position,
    peopleAhead,
    etaMinutes: eta,
    nowServing: nowServingMap[service.id] ?? [],
    slotWindow,
    counter: counter ?? null,
    calledAt: t.calledAt ? t.calledAt.toISOString() : null,
    joinedAt: t.joinedAt.toISOString(),
    checkedInAt: t.checkedInAt ? t.checkedInAt.toISOString() : null,
    skip: t.status === 'skipped' ? { graceEndsAt: t.skipGraceEndsAt ? t.skipGraceEndsAt.toISOString() : null } : null,
    defer: { enabled: d.enabled, positions: d.positions, remaining: Math.max(0, d.maxDefers - t.deferCount) },
    requirements: service.config.requirements.items,
    geoVerified: t.geoVerified,
    allowedActions: allowedActionsFor(t, service, at),
    announcement: ann ? { message: ann.message } : null,
    realtime: { ticketTopic: ticketTopic(t.id), branchTopic: branchTopic(branch.id) },
  };
}
