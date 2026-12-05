import { and, asc, between, eq, inArray, sql, type AnyColumn } from 'drizzle-orm';
import {
  addDays,
  localDate,
  materializeServiceConfig,
  suggestAvgServiceMinutes,
  type ApplySuggestionBody,
  type Insights,
  type InsightsQuery,
  type InsightTotals,
  type ServiceAdmin,
  type Suggestion,
} from '@qless/shared';
import { db } from '../db/client';
import { counters, serviceStatsHourly, services, tickets } from '../db/schema';
import { withTx } from '../db/tx';
import { AppError } from '../lib/errors';
import { now } from '../lib/time';
import { bumpServiceVersion } from '../repo/queue';
import { buildHeatmap } from '../views/heatmap';
import { loadBranch, toServiceAdmin } from './admin';

const round1 = (n: number) => Math.round(n * 10) / 10;
const round3 = (n: number) => Math.round(n * 1000) / 1000;

interface RawTotals {
  joined: number;
  booked: number;
  served: number;
  noShow: number;
  cancelled: number;
  waitSec: number;
  waitCount: number;
  serviceSec: number;
  serviceCount: number;
}
const emptyRaw = (): RawTotals => ({ joined: 0, booked: 0, served: 0, noShow: 0, cancelled: 0, waitSec: 0, waitCount: 0, serviceSec: 0, serviceCount: 0 });

/**
 * noShowRate = noShow / (served + noShow); cancelRate = cancelled / (joined + booked). Both 0..1, 0 when the denominator is 0.
 */
function toTotals(r: RawTotals): InsightTotals {
  const arrivals = r.joined + r.booked;
  const attended = r.served + r.noShow;
  return {
    joined: r.joined,
    booked: r.booked,
    served: r.served,
    noShow: r.noShow,
    cancelled: r.cancelled,
    noShowRate: attended > 0 ? round3(r.noShow / attended) : 0,
    cancelRate: arrivals > 0 ? round3(r.cancelled / arrivals) : 0,
    avgWaitMin: r.waitCount > 0 ? round1(r.waitSec / r.waitCount / 60) : null,
    avgServiceMin: r.serviceCount > 0 ? round1(r.serviceSec / r.serviceCount / 60) : null,
  };
}

const sum = (col: AnyColumn) => sql<number>`coalesce(sum(${col}), 0)::float8`;

export async function getInsights(branchId: string, q: InsightsQuery): Promise<Insights> {
  const branch = await loadBranch(db, branchId);
  const tz = branch.timezone;
  const at = now();
  const today = localDate(at, tz);
  const to = q.to ?? today;
  const from = q.from ?? addDays(to, -6);
  if (from > to) throw new AppError('VALIDATION_FAILED', { message: '`from` must not be after `to`' });
  if (addDays(from, 366) < to) throw new AppError('VALIDATION_FAILED', { message: 'Range too large (max 366 days)' });

  const allServices = await db
    .select()
    .from(services)
    .where(and(eq(services.branchId, branchId), eq(services.isDeleted, false)))
    .orderBy(asc(services.sortOrder), asc(services.createdAt));
  const scoped = q.serviceId ? allServices.filter((s) => s.id === q.serviceId) : allServices;
  if (q.serviceId && !scoped.length) throw new AppError('NOT_FOUND');
  const serviceIds = scoped.map((s) => s.id);

  const statCols = {
    joined: sum(serviceStatsHourly.joined),
    booked: sum(serviceStatsHourly.booked),
    served: sum(serviceStatsHourly.served),
    noShow: sum(serviceStatsHourly.noShow),
    cancelled: sum(serviceStatsHourly.cancelled),
    waitSec: sum(serviceStatsHourly.waitSecSum),
    waitCount: sum(serviceStatsHourly.waitCount),
    serviceSec: sum(serviceStatsHourly.serviceSecSum),
    serviceCount: sum(serviceStatsHourly.serviceCount),
  };
  const rangeWhere = serviceIds.length
    ? and(inArray(serviceStatsHourly.serviceId, serviceIds), between(serviceStatsHourly.localDate, from, to))
    : sql`false`;

  const [perService, perDay, perCounter, heatmap] = await Promise.all([
    db.select({ serviceId: serviceStatsHourly.serviceId, ...statCols }).from(serviceStatsHourly).where(rangeWhere).groupBy(serviceStatsHourly.serviceId),
    db.select({ date: serviceStatsHourly.localDate, ...statCols }).from(serviceStatsHourly).where(rangeWhere).groupBy(serviceStatsHourly.localDate),
    serviceIds.length
      ? db
          .select({
            counterId: tickets.counterId,
            served: sql<number>`count(*)::int`,
            serviceSec: sql<number | null>`(avg(extract(epoch from (${tickets.completedAt} - ${tickets.calledAt}))))::float8`,
          })
          .from(tickets)
          .where(
            and(
              eq(tickets.branchId, branchId),
              inArray(tickets.serviceId, serviceIds),
              eq(tickets.status, 'served'),
              between(tickets.localDate, from, to),
              sql`${tickets.counterId} is not null and ${tickets.calledAt} is not null and ${tickets.completedAt} is not null`,
            ),
          )
          .groupBy(tickets.counterId)
      : Promise.resolve([] as Array<{ counterId: string | null; served: number; serviceSec: number | null }>),
    buildHeatmap(db, { serviceIds, tz, now: at }),
  ]);

  const rawOf = (r: RawTotals): RawTotals => ({ ...r });
  const total = emptyRaw();
  const byServiceRaw = new Map<string, RawTotals>();
  for (const r of perService) {
    const raw = rawOf(r);
    byServiceRaw.set(r.serviceId, raw);
    for (const k of Object.keys(total) as Array<keyof RawTotals>) total[k] += raw[k];
  }

  const dayMap = new Map(perDay.map((r) => [r.date, r]));
  const daily: Insights['daily'] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const r = dayMap.get(d);
    daily.push({
      date: d,
      joined: r?.joined ?? 0,
      served: r?.served ?? 0,
      avgWaitMin: r && r.waitCount > 0 ? round1(r.waitSec / r.waitCount / 60) : null,
    });
  }

  const counterRows = await db
    .select({ id: counters.id, name: counters.name })
    .from(counters)
    .where(and(eq(counters.branchId, branchId), eq(counters.isDeleted, false)))
    .orderBy(asc(counters.sortOrder), asc(counters.createdAt));
  const counterStat = new Map(perCounter.map((r) => [r.counterId, r]));

  return {
    range: { from, to },
    totals: toTotals(total),
    byService: scoped.map((s) => ({
      ...toTotals(byServiceRaw.get(s.id) ?? emptyRaw()),
      serviceId: s.id,
      name: s.name,
      configuredAvgServiceMin: s.config.avgServiceMinutes,
    })),
    byCounter: counterRows.map((c) => {
      const st = counterStat.get(c.id);
      return {
        counterId: c.id,
        name: c.name,
        served: st?.served ?? 0,
        avgServiceMin: st?.serviceSec != null ? round1(st.serviceSec / 60) : null,
      };
    }),
    heatmap,
    daily,
  };
}

export async function getSuggestions(branchId: string): Promise<Suggestion[]> {
  const branch = await loadBranch(db, branchId);
  const today = localDate(now(), branch.timezone);
  const from = addDays(today, -6);
  const svcs = await db
    .select()
    .from(services)
    .where(and(eq(services.branchId, branchId), eq(services.isDeleted, false)))
    .orderBy(asc(services.sortOrder), asc(services.createdAt));
  if (!svcs.length) return [];
  const stats = await db
    .select({
      serviceId: serviceStatsHourly.serviceId,
      sec: sql<number>`coalesce(sum(${serviceStatsHourly.serviceSecSum}), 0)::float8`,
      n: sql<number>`coalesce(sum(${serviceStatsHourly.serviceCount}), 0)::int`,
    })
    .from(serviceStatsHourly)
    .where(and(inArray(serviceStatsHourly.serviceId, svcs.map((s) => s.id)), between(serviceStatsHourly.localDate, from, today)))
    .groupBy(serviceStatsHourly.serviceId);
  const byId = new Map(stats.map((s) => [s.serviceId, s]));

  const out: Suggestion[] = [];
  for (const s of svcs) {
    const st = byId.get(s.id);
    if (!st) continue;
    const current = s.config.avgServiceMinutes;
    const suggested = suggestAvgServiceMinutes(current, st.sec, st.n);
    if (suggested === null) continue;
    const actual = round1(st.sec / st.n / 60);
    out.push({
      serviceId: s.id,
      serviceName: s.name,
      field: 'avgServiceMinutes',
      current,
      suggested,
      sampleSize: st.n,
      message: `${s.name}: actual service time over the last 7 days is ${actual} min (${st.n} tickets) vs ${current} min configured. Consider ${suggested} min.`,
    });
  }
  return out;
}

export async function applySuggestion(branchId: string, body: ApplySuggestionBody): Promise<ServiceAdmin> {
  return withTx(async (tx, fx) => {
    const branch = await loadBranch(tx, branchId);
    const [svc] = await tx
      .select()
      .from(services)
      .where(and(eq(services.id, body.serviceId), eq(services.branchId, branchId), eq(services.isDeleted, false)))
      .for('update');
    if (!svc) throw new AppError('NOT_FOUND');
    const config = materializeServiceConfig(branch.type, branch.settings, { avgServiceMinutes: body.value }, svc.config);
    const [row] = await tx.update(services).set({ config, updatedAt: now() }).where(eq(services.id, svc.id)).returning();
    await bumpServiceVersion(tx, svc.id);
    fx.queueUpdated(branchId, [svc.id]);
    return toServiceAdmin(row!);
  });
}
