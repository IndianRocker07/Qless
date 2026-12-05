import { and, asc, eq, gte, lt } from 'drizzle-orm';
import { addDays, slotTimeStatus, zonedToUtc, type PublicSlots } from '@qless/shared';
import type { DbLike } from '../db/client';
import { slotWindows } from '../db/schema';
import { AppError } from '../lib/errors';
import { now } from '../lib/time';
import { getServiceWithBranch } from '../repo/queue';

export async function buildPublicSlots(db: DbLike, serviceId: string, date: string): Promise<PublicSlots> {
  const sb = await getServiceWithBranch(db, serviceId);
  if (!sb || sb.service.isDeleted || !sb.branch.isActive) throw new AppError('NOT_FOUND');
  const { service, branch } = sb;
  const from = zonedToUtc(date, '00:00', branch.timezone);
  const to = zonedToUtc(addDays(date, 1), '00:00', branch.timezone);
  const rows = await db
    .select()
    .from(slotWindows)
    .where(and(eq(slotWindows.serviceId, serviceId), gte(slotWindows.startsAt, from), lt(slotWindows.startsAt, to)))
    .orderBy(asc(slotWindows.startsAt));
  const at = now();
  const cutoff = service.config.slots.bookingCutoffMinutes;
  return {
    date,
    windows: rows.map((w) => {
      const remaining = Math.max(0, w.capacity - w.bookedCount);
      const timeStatus = slotTimeStatus(w, at, cutoff);
      const status: PublicSlots['windows'][number]['status'] =
        w.status === 'blocked' ? 'blocked' : timeStatus !== 'open' ? timeStatus : remaining === 0 ? 'full' : 'open';
      return { id: w.id, startsAt: w.startsAt.toISOString(), endsAt: w.endsAt.toISOString(), capacity: w.capacity, remaining, status };
    }),
  };
}
