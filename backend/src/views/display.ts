import { and, asc, desc, eq, gt, isNull, or } from 'drizzle-orm';
import { formatDisplayName, type DisplayBoard } from '@qless/shared';
import type { DbLike } from '../db/client';
import { announcements, branches, counterServices, counters, services, tickets } from '../db/schema';
import { env } from '../env';
import { AppError } from '../lib/errors';
import { now } from '../lib/time';
import { getProjectedOrder } from '../repo/queue';

/** Public display board (names formatted per branch settings; no personal data). */
export async function buildDisplayBoard(db: DbLike, slug: string, serviceIds?: string[]): Promise<DisplayBoard> {
  const [branch] = await db.select().from(branches).where(and(eq(branches.slug, slug), eq(branches.isActive, true)));
  if (!branch) throw new AppError('NOT_FOUND');
  const { nameFormat, voiceAnnouncements, upNextCount } = branch.settings.display;
  const filter = serviceIds && serviceIds.length ? new Set(serviceIds) : null;

  const svcRows = await db
    .select()
    .from(services)
    .where(and(eq(services.branchId, branch.id), eq(services.isDeleted, false)))
    .orderBy(asc(services.sortOrder), asc(services.name));
  const shown = svcRows.filter((s) => s.status !== 'closed' && (!filter || filter.has(s.id)));

  const links = await db
    .select({ counterId: counterServices.counterId, serviceId: counterServices.serviceId })
    .from(counterServices)
    .innerJoin(counters, eq(counters.id, counterServices.counterId))
    .where(eq(counters.branchId, branch.id));
  const servesByCounter = new Map<string, Set<string>>();
  for (const l of links) {
    const set = servesByCounter.get(l.counterId) ?? new Set<string>();
    set.add(l.serviceId);
    servesByCounter.set(l.counterId, set);
  }

  const counterRows = await db
    .select({ c: counters, t: tickets, serviceName: services.name })
    .from(counters)
    .leftJoin(tickets, eq(tickets.id, counters.currentTicketId))
    .leftJoin(services, eq(services.id, tickets.serviceId))
    .where(and(eq(counters.branchId, branch.id), eq(counters.isDeleted, false)))
    .orderBy(asc(counters.sortOrder), asc(counters.name));

  const counterOut = counterRows
    .filter(({ c }) => !filter || [...(servesByCounter.get(c.id) ?? [])].some((s) => filter.has(s)))
    .map(({ c, t, serviceName }) => ({
      id: c.id,
      name: c.name,
      status: c.status,
      nowServing:
        t && c.status !== 'closed' && t.status === 'called' && t.calledAt
          ? { tokenLabel: t.tokenLabel, displayName: formatDisplayName(t.name, nameFormat), serviceName: serviceName ?? '', calledAt: t.calledAt.toISOString() }
          : null,
    }));

  const upNext: DisplayBoard['upNext'] = [];
  for (const s of shown) {
    const order = upNextCount > 0 ? (await getProjectedOrder(db, s)).slice(0, upNextCount) : [];
    upNext.push({ serviceId: s.id, serviceName: s.name, tokens: order.map((t) => ({ tokenLabel: t.tokenLabel, displayName: formatDisplayName(t.name, nameFormat) })) });
  }

  const rows = await db
    .select()
    .from(announcements)
    .where(and(eq(announcements.branchId, branch.id), or(isNull(announcements.expiresAt), gt(announcements.expiresAt, now()))))
    .orderBy(desc(announcements.createdAt))
    .limit(20);
  const applicable = rows.find((a) => !a.serviceIds || !filter || a.serviceIds.some((id) => filter.has(id)));

  return {
    branch: { id: branch.id, name: branch.name, slug: branch.slug },
    joinUrl: `${env.APP_URL}/b/${branch.slug}`,
    voiceAnnouncements,
    nameFormat,
    counters: counterOut,
    upNext,
    announcement: applicable ? { message: applicable.message } : null,
    realtime: { branchTopic: `branch:${branch.id}` },
  };
}
