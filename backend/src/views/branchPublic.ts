import { and, asc, eq } from 'drizzle-orm';
import { etaMinutes, isWithinSchedule, todayRanges, type BranchPublic, type ServiceSummary } from '@qless/shared';
import type { DbLike } from '../db/client';
import { branches, services } from '../db/schema';
import { AppError } from '../lib/errors';
import { now } from '../lib/time';
import { countActiveCountersForService, nowServingByService, waitingCountsByService } from '../repo/queue';
import { latestAnnouncement } from './ticketView';

export async function buildBranchPublic(db: DbLike, slug: string): Promise<BranchPublic> {
  const [branch] = await db.select().from(branches).where(eq(branches.slug, slug));
  if (!branch || !branch.isActive) throw new AppError('NOT_FOUND');
  const at = now();
  const svcs = await db
    .select()
    .from(services)
    .where(and(eq(services.branchId, branch.id), eq(services.isDeleted, false)))
    .orderBy(asc(services.sortOrder), asc(services.createdAt));
  const ids = svcs.map((s) => s.id);
  const [serving, waiting, ann, counterCounts] = await Promise.all([
    nowServingByService(db, ids),
    waitingCountsByService(db, ids),
    latestAnnouncement(db, branch.id),
    Promise.all(svcs.map((s) => countActiveCountersForService(db, s.id))),
  ]);

  const summaries: ServiceSummary[] = svcs.map((s, i) => {
    const cfg = s.config;
    const w = waiting[s.id] ?? 0;
    return {
      id: s.id,
      name: s.name,
      description: s.description,
      tokenPrefix: s.tokenPrefix,
      mode: cfg.mode,
      status: s.status,
      waitingCount: cfg.publicDisplay.showWaitingCount ? w : null,
      etaMinutes: cfg.publicDisplay.showEta ? etaMinutes(w, cfg.avgServiceMinutes, counterCounts[i] ?? 1) : null,
      nowServing: serving[s.id] ?? [],
      requirements: { items: cfg.requirements.items, requireAcknowledgement: cfg.requirements.requireAcknowledgement },
      presence: {
        onJoin: cfg.presence.onJoin,
        onBooking: cfg.presence.onBooking,
        onCheckIn: cfg.presence.onCheckIn,
        radiusMeters: cfg.presence.radiusMeters,
        onLocationUnavailable: cfg.presence.onLocationUnavailable,
      },
      showHeatmap: cfg.publicDisplay.showHeatmap,
    };
  });

  return {
    id: branch.id,
    slug: branch.slug,
    name: branch.name,
    type: branch.type,
    address: branch.address,
    lat: branch.lat,
    lng: branch.lng,
    timezone: branch.timezone,
    isOpenNow: isWithinSchedule(at, branch.settings.operatingHours, branch.timezone),
    todayHours: todayRanges(at, branch.settings.operatingHours, branch.timezone),
    announcement: ann ? { message: ann.message, createdAt: ann.createdAt.toISOString() } : null,
    services: summaries,
  };
}
