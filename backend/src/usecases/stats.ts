import { sql } from 'drizzle-orm';
import { db } from '../db/client';
import { now } from '../lib/time';

/**
 * SPEC 7.15 rollup of ticket_events into service_stats_hourly (branch-local hour buckets).
 * Every (service, local date, hour) bucket touched by an event in the window is recomputed in full,
 * so the operation is idempotent. Omit `fromHoursAgo` (default 2) or use `rollupAllStats` for full history.
 */
export async function rollupStats(opts: { fromHoursAgo?: number } = {}): Promise<number> {
  const hours = opts.fromHoursAgo ?? 2;
  return runRollup(new Date(now().getTime() - hours * 3_600_000));
}

/** Full-history rollup (used by the seed). */
export async function rollupAllStats(): Promise<number> {
  return runRollup(null);
}

async function runRollup(cutoff: Date | null): Promise<number> {
  const cut = cutoff ? sql`and e2.created_at >= ${cutoff.toISOString()}::timestamptz` : sql``;
  const res = await db.execute(sql`
    with touched as (
      select distinct e2.service_id,
             (e2.created_at at time zone b2.timezone)::date as d,
             extract(hour from e2.created_at at time zone b2.timezone)::int as h
      from ticket_events e2
      join branches b2 on b2.id = e2.branch_id
      where e2.type in ('created','booked','served','no_show','cancelled') ${cut}
    ), agg as (
      select e.service_id,
             (e.created_at at time zone b.timezone)::date as local_date,
             extract(hour from e.created_at at time zone b.timezone)::int as hour,
             count(*) filter (where e.type = 'created')::int as joined,
             count(*) filter (where e.type = 'booked')::int as booked,
             count(*) filter (where e.type = 'served')::int as served,
             count(*) filter (where e.type = 'no_show')::int as no_show,
             count(*) filter (where e.type = 'cancelled')::int as cancelled,
             coalesce(sum(greatest(0, extract(epoch from t.called_at - coalesce(t.checked_in_at, t.joined_at))))
               filter (where e.type in ('served','no_show') and t.called_at is not null), 0)::bigint as wait_sec_sum,
             (count(*) filter (where e.type in ('served','no_show') and t.called_at is not null))::int as wait_count,
             coalesce(sum(greatest(0, extract(epoch from t.completed_at - t.called_at)))
               filter (where e.type = 'served' and t.called_at is not null and t.completed_at is not null
                       and coalesce(e.data->>'autoClosed', 'false') <> 'true'), 0)::bigint as service_sec_sum,
             (count(*) filter (where e.type = 'served' and t.called_at is not null and t.completed_at is not null
                       and coalesce(e.data->>'autoClosed', 'false') <> 'true'))::int as service_count
      from ticket_events e
      join branches b on b.id = e.branch_id
      join tickets t on t.id = e.ticket_id
      join touched x on x.service_id = e.service_id
        and x.d = (e.created_at at time zone b.timezone)::date
        and x.h = extract(hour from e.created_at at time zone b.timezone)::int
      where e.type in ('created','booked','served','no_show','cancelled')
      group by 1, 2, 3
    ), up as (
      insert into service_stats_hourly (service_id, local_date, hour, joined, booked, served, no_show, cancelled,
                                        wait_sec_sum, wait_count, service_sec_sum, service_count)
      select service_id, local_date, hour, joined, booked, served, no_show, cancelled,
             wait_sec_sum, wait_count, service_sec_sum, service_count
      from agg
      on conflict (service_id, local_date, hour) do update set
        joined = excluded.joined, booked = excluded.booked, served = excluded.served,
        no_show = excluded.no_show, cancelled = excluded.cancelled,
        wait_sec_sum = excluded.wait_sec_sum, wait_count = excluded.wait_count,
        service_sec_sum = excluded.service_sec_sum, service_count = excluded.service_count
      returning 1
    )
    select count(*)::int as n from up
  `);
  const row = (res as unknown as Array<{ n: number }>)[0];
  return row?.n ?? 0;
}
