import { and, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import { addDays, localDate, type Heatmap } from '@qless/shared';
import type { DbLike } from '../db/client';
import { serviceStatsHourly } from '../db/schema';

const grid = (): Array<Array<number | null>> => Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => null as number | null));

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * 7x24 heatmap (row 0 = Monday) built from service_stats_hourly over the last `weeks` (default 4) full weeks
 * before today: avg(joined + booked) and avg wait minutes per (weekday, hour); `null` where there is no data.
 * `today` holds today's per-hour arrivals (null for hours without a stats row).
 */
export async function buildHeatmap(
  db: DbLike,
  opts: { serviceIds: string[]; tz: string; now: Date; weeks?: number },
): Promise<Heatmap> {
  const weeks = opts.weeks ?? 4;
  const matrix = grid();
  const waitMatrix = grid();
  const today: Array<number | null> = Array.from({ length: 24 }, () => null);
  if (!opts.serviceIds.length) return { weeks, matrix, waitMatrix, today };

  const todayStr = localDate(opts.now, opts.tz);
  const from = addDays(todayStr, -7 * weeks);

  const rows = await db
    .select({
      dow: sql<number>`(extract(isodow from ${serviceStatsHourly.localDate}) - 1)::int`,
      hour: serviceStatsHourly.hour,
      arrivals: sql<number>`avg(${serviceStatsHourly.joined} + ${serviceStatsHourly.booked})::float8`,
      waitSec: sql<number>`sum(${serviceStatsHourly.waitSecSum})::float8`,
      waitCount: sql<number>`sum(${serviceStatsHourly.waitCount})::float8`,
    })
    .from(serviceStatsHourly)
    .where(
      and(
        inArray(serviceStatsHourly.serviceId, opts.serviceIds),
        gte(serviceStatsHourly.localDate, from),
        lt(serviceStatsHourly.localDate, todayStr),
      ),
    )
    .groupBy(sql`1`, serviceStatsHourly.hour);

  for (const r of rows) {
    const row = matrix[r.dow];
    const wrow = waitMatrix[r.dow];
    if (!row || !wrow || r.hour < 0 || r.hour > 23) continue;
    row[r.hour] = round1(r.arrivals);
    wrow[r.hour] = r.waitCount > 0 ? round1(r.waitSec / r.waitCount / 60) : null;
  }

  const todayRows = await db
    .select({
      hour: serviceStatsHourly.hour,
      arrivals: sql<number>`sum(${serviceStatsHourly.joined} + ${serviceStatsHourly.booked})::float8`,
    })
    .from(serviceStatsHourly)
    .where(and(inArray(serviceStatsHourly.serviceId, opts.serviceIds), eq(serviceStatsHourly.localDate, todayStr)))
    .groupBy(serviceStatsHourly.hour);
  for (const r of todayRows) if (r.hour >= 0 && r.hour <= 23) today[r.hour] = r.arrivals;

  return { weeks, matrix, waitMatrix, today };
}
