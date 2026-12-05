import { and, eq, gt, gte, inArray, sql } from 'drizzle-orm';
import { generateWindows, localDate, zonedToUtc } from '@qless/shared';
import { db } from '../db/client';
import { branches, services, slotWindows, ticketEvents, tickets } from '../db/schema';
import { withTx } from '../db/tx';
import { now } from '../lib/time';

export interface GenerateSlotsResult {
  services: number;
  created: number;
  updated: number;
  deleted: number;
  /** Future windows that no longer match the schedule but were kept because they have bookings or are overrides. */
  keptStale: number;
}

/**
 * SPEC 7.12. (Re)generate slot windows for one service or all slot-capable services.
 * Upserts on (service_id, starts_at) without touching override / booked rows, and deletes future
 * unbooked non-override windows that are no longer part of the schedule.
 */
export async function generateSlots(serviceId?: string): Promise<GenerateSlotsResult> {
  const rows = await db
    .select({ service: services, branch: branches })
    .from(services)
    .innerJoin(branches, eq(branches.id, services.branchId))
    .where(serviceId ? eq(services.id, serviceId) : and(eq(services.isDeleted, false), eq(branches.isActive, true)));

  const total: GenerateSlotsResult = { services: 0, created: 0, updated: 0, deleted: 0, keptStale: 0 };
  for (const { service, branch } of rows) {
    if (service.isDeleted || service.config.mode === 'walk_in') continue;
    const r = await generateForService(service, branch);
    total.services++;
    total.created += r.created;
    total.updated += r.updated;
    total.deleted += r.deleted;
    total.keptStale += r.keptStale;
  }
  return total;
}

async function generateForService(
  service: typeof services.$inferSelect,
  branch: typeof branches.$inferSelect,
): Promise<Omit<GenerateSlotsResult, 'services'>> {
  const cfg = service.config.slots;
  const tz = branch.timezone;
  const schedule = cfg.schedule ?? branch.settings.operatingHours;
  const t0 = now();
  const from = localDate(t0, tz);
  const wanted = generateWindows(schedule, cfg.windowMinutes, cfg.capacityPerWindow, from, cfg.bookingHorizonDays + 1, tz);
  const wantedByStart = new Map(wanted.map((w) => [w.startsAt.getTime(), w]));
  const rangeStart = zonedToUtc(from, '00:00', tz);

  return withTx(async (tx) => {
    const existing = await tx
      .select()
      .from(slotWindows)
      .where(and(eq(slotWindows.serviceId, service.id), gte(slotWindows.startsAt, rangeStart)));
    const existingByStart = new Map(existing.map((w) => [w.startsAt.getTime(), w]));

    const toInsert = wanted.filter((w) => !existingByStart.has(w.startsAt.getTime()));
    let created = 0;
    for (let i = 0; i < toInsert.length; i += 500) {
      const batch = toInsert.slice(i, i + 500);
      const res = await tx
        .insert(slotWindows)
        .values(batch.map((w) => ({ serviceId: service.id, startsAt: w.startsAt, endsAt: w.endsAt, capacity: w.capacity })))
        .onConflictDoNothing()
        .returning({ id: slotWindows.id });
      created += res.length;
    }

    let updated = 0;
    for (const w of existing) {
      const want = wantedByStart.get(w.startsAt.getTime());
      if (!want || w.isOverride || w.bookedCount > 0) continue;
      if (w.capacity !== want.capacity || w.endsAt.getTime() !== want.endsAt.getTime()) {
        await tx.update(slotWindows).set({ capacity: want.capacity, endsAt: want.endsAt }).where(eq(slotWindows.id, w.id));
        updated++;
      }
    }

    const stale = existing.filter((w) => w.startsAt.getTime() > t0.getTime() && !wantedByStart.has(w.startsAt.getTime()));
    const deletable = stale.filter((w) => !w.isOverride && w.bookedCount === 0).map((w) => w.id);
    let deleted = 0;
    if (deletable.length) {
      // Guard against a booking racing with the delete.
      const res = await tx
        .delete(slotWindows)
        .where(and(inArray(slotWindows.id, deletable), eq(slotWindows.bookedCount, 0), eq(slotWindows.isOverride, false)))
        .returning({ id: slotWindows.id });
      deleted = res.length;
    }
    return { created, updated, deleted, keptStale: stale.length - deleted };
  });
}

/**
 * Booked tickets whose window closed (ends_at + lateGrace passed) on services with onMissedWindow = 'expire'
 * become `expired`. Returns the number of tickets expired.
 */
export async function sweepMissed(): Promise<number> {
  const t = now();
  const rows = await db
    .select({ ticket: tickets, service: services, window: slotWindows })
    .from(tickets)
    .innerJoin(services, eq(services.id, tickets.serviceId))
    .innerJoin(slotWindows, eq(slotWindows.id, tickets.slotWindowId))
    .where(and(eq(tickets.status, 'booked'), gt(sql`${t.toISOString()}::timestamptz`, sql`${slotWindows.endsAt}`)));

  const due = rows.filter(
    (r) => r.service.config.slots.onMissedWindow === 'expire' && r.window.endsAt.getTime() + r.service.config.slots.lateGraceMinutes * 60_000 < t.getTime(),
  );
  if (!due.length) return 0;

  return withTx(async (tx, fx) => {
    let n = 0;
    for (const { ticket } of due) {
      const [u] = await tx
        .update(tickets)
        .set({ status: 'expired', completedAt: t, version: sql`${tickets.version} + 1`, updatedAt: t })
        .where(and(eq(tickets.id, ticket.id), eq(tickets.status, 'booked')))
        .returning({ id: tickets.id });
      if (!u) continue;
      n++;
      await tx.insert(ticketEvents).values({
        ticketId: ticket.id,
        branchId: ticket.branchId,
        serviceId: ticket.serviceId,
        type: 'expired',
        actorType: 'system',
        data: { reason: 'missed_window' },
        createdAt: t,
      });
      fx.ticketUpdated(ticket.id, 'expired');
      fx.job('notify.direct', { ticketId: ticket.id, trigger: 'ended' });
    }
    return n;
  });
}
