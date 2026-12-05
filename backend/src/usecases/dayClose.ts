import { and, eq, inArray, isNull, lte, sql } from 'drizzle-orm';
import { addDays, dayEnd, localDate } from '@qless/shared';
import { db } from '../db/client';
import { branches, counterServices, counterSessions, counters, ticketEvents, tickets } from '../db/schema';
import { withTx } from '../db/tx';
import { now } from '../lib/time';
import { bumpServiceVersion } from '../repo/queue';

export interface DayCloseResult {
  expired: number;
  served: number;
  countersClosed: number;
}

/**
 * SPEC 7.14. For every active branch, once branch-local time is past the day end (or the date has rolled over):
 * open tickets of that date -> expired (notify 'ended'), called tickets -> served (autoClosed), counters closed.
 */
export async function closeDay(): Promise<DayCloseResult> {
  const t = now();
  const total: DayCloseResult = { expired: 0, served: 0, countersClosed: 0 };
  const bs = await db.select().from(branches).where(eq(branches.isActive, true));
  for (const b of bs) {
    const tz = b.timezone;
    const today = localDate(t, tz);

    // dates with unfinished tickets that are over
    const dates = await db
      .selectDistinct({ d: tickets.localDate })
      .from(tickets)
      .where(and(eq(tickets.branchId, b.id), inArray(tickets.status, ['booked', 'waiting', 'skipped', 'called']), lte(tickets.localDate, today)));
    const closable = dates.map((r) => r.d).filter((d) => d < today || t.getTime() >= dayEnd(d, b.settings.operatingHours, tz).getTime());

    // most recent passed day end (yesterday or today) - used to decide which counters to close
    let lastEnd: Date | null = null;
    for (const d of [today, addDays(today, -1)]) {
      const e = dayEnd(d, b.settings.operatingHours, tz);
      if (e.getTime() <= t.getTime()) {
        lastEnd = e;
        break;
      }
    }

    if (!closable.length && !lastEnd) continue;
    const r = await withTx(async (tx, fx) => {
      const out: DayCloseResult = { expired: 0, served: 0, countersClosed: 0 };
      const touchedServices = new Set<string>();

      // lock order: counters first, then tickets
      const open = await tx
        .select()
        .from(counters)
        .where(and(eq(counters.branchId, b.id), eq(counters.isDeleted, false), inArray(counters.status, ['open', 'paused'])))
        .for('update');

      if (closable.length) {
        const called = await tx
          .update(tickets)
          .set({ status: 'served', completedAt: t, version: sql`${tickets.version} + 1`, updatedAt: t })
          .where(and(eq(tickets.branchId, b.id), inArray(tickets.localDate, closable), eq(tickets.status, 'called')))
          .returning({ id: tickets.id, serviceId: tickets.serviceId, counterId: tickets.counterId, branchId: tickets.branchId });
        for (const c of called) {
          out.served++;
          touchedServices.add(c.serviceId);
          await tx.insert(ticketEvents).values({
            ticketId: c.id,
            branchId: c.branchId,
            serviceId: c.serviceId,
            type: 'served',
            actorType: 'system',
            counterId: c.counterId,
            data: { autoClosed: true },
            createdAt: t,
          });
          fx.ticketUpdated(c.id, 'served');
        }

        const rest = await tx
          .update(tickets)
          .set({ status: 'expired', positionKey: null, completedAt: t, version: sql`${tickets.version} + 1`, updatedAt: t })
          .where(and(eq(tickets.branchId, b.id), inArray(tickets.localDate, closable), inArray(tickets.status, ['booked', 'waiting', 'skipped'])))
          .returning({ id: tickets.id, serviceId: tickets.serviceId });
        for (const e of rest) {
          out.expired++;
          touchedServices.add(e.serviceId);
          await tx.insert(ticketEvents).values({
            ticketId: e.id,
            branchId: b.id,
            serviceId: e.serviceId,
            type: 'expired',
            actorType: 'system',
            data: { reason: 'day_end' },
            createdAt: t,
          });
          fx.ticketUpdated(e.id, 'expired');
          fx.job('notify.direct', { ticketId: e.id, trigger: 'ended' });
        }
      }

      if (lastEnd && open.length) {
        const sessions = await tx
          .select()
          .from(counterSessions)
          .where(and(inArray(counterSessions.counterId, open.map((c) => c.id)), isNull(counterSessions.closedAt)));
        const openedAt = new Map(sessions.map((s) => [s.counterId, s.openedAt.getTime()]));
        const toClose = open.filter((c) => {
          const o = openedAt.get(c.id);
          return o === undefined || o < lastEnd!.getTime();
        });
        if (toClose.length) {
          const ids = toClose.map((c) => c.id);
          await tx.update(counters).set({ status: 'closed', currentStaffId: null, currentTicketId: null, updatedAt: t }).where(inArray(counters.id, ids));
          await tx.update(counterSessions).set({ closedAt: t }).where(and(inArray(counterSessions.counterId, ids), isNull(counterSessions.closedAt)));
          const cs = await tx.select({ serviceId: counterServices.serviceId }).from(counterServices).where(inArray(counterServices.counterId, ids));
          for (const c of toClose) fx.counterUpdated(c.id);
          for (const c of cs) touchedServices.add(c.serviceId);
          out.countersClosed = toClose.length;
        }
      }

      for (const sid of touchedServices) await bumpServiceVersion(tx, sid);
      if (touchedServices.size) fx.queueUpdated(b.id, [...touchedServices]);
      return out;
    });
    total.expired += r.expired;
    total.served += r.served;
    total.countersClosed += r.countersClosed;
  }
  return total;
}
