import { Fragment } from 'react';
import type { Heatmap } from '@qless/shared';
import { cn } from '@/lib/utils';
import { m } from '@/messages/en';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

/** Selected date (YYYY-MM-DD) -> row index where Monday is 0. */
function mondayIndex(date: string | undefined) {
  if (!date) return null;
  const parsed = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  return (parsed.getUTCDay() + 6) % 7;
}

function intensityClass(value: number | null | undefined, max: number) {
  if (value === null || value === undefined) return 'bg-ink/[0.06]';
  if (value <= 0) return 'bg-surface';
  const ratio = value / max;
  if (ratio < 0.25) return 'bg-yellow/25';
  if (ratio < 0.5) return 'bg-yellow/50';
  if (ratio < 0.75) return 'bg-yellow/75';
  return 'bg-yellow';
}

export function HeatmapGrid({
  heatmap,
  selectedDate,
  className,
}: {
  heatmap: Heatmap;
  selectedDate?: string;
  className?: string;
}) {
  const values = heatmap.matrix.flatMap((row) => row.filter((v): v is number => v !== null && v !== undefined));
  const max = values.reduce((acc, value) => Math.max(acc, value), 1);
  const activeRow = mondayIndex(selectedDate);

  return (
    <div className={className}>
      <div
        role="img"
        aria-label={`${m.service.heatmap}. ${m.service.heatmapHint}`}
        className="grid grid-cols-[1.8rem_repeat(24,minmax(0,1fr))] gap-[2px] border-[3px] border-ink bg-ink/15 p-[2px]"
      >
        {DAYS.map((day, d) => (
          <Fragment key={day}>
            <div
              className={cn(
                'flex items-center justify-center text-[8px] font-black uppercase leading-none tracking-wide',
                activeRow === d ? 'bg-yellow' : 'bg-surface text-ink/50',
              )}
            >
              {day.slice(0, 2)}
            </div>
            {Array.from({ length: 24 }).map((_, h) => {
              const value = heatmap.matrix[d]?.[h] ?? null;
              return (
                <div
                  key={h}
                  title={`${day} ${h}:00 — ${value === null ? 'No data' : `${value} arrivals`}`}
                  className={cn('h-3.5 sm:h-4', intensityClass(value, max))}
                />
              );
            })}
          </Fragment>
        ))}
      </div>
      <div aria-hidden className="relative mt-1 ml-[calc(1.8rem+5px)] mr-[5px] h-3 text-[9px] font-black uppercase tracking-wide text-ink/45">
        {[
          ['12a', 0],
          ['6a', 6],
          ['12p', 12],
          ['6p', 18],
        ].map(([label, hour]) => (
          <span key={label} className="absolute top-0" style={{ left: `${(Number(hour) / 24) * 100}%` }}>
            {label}
          </span>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[9px] font-black uppercase tracking-[0.1em] text-ink/55">
          <span>{m.service.quiet}</span>
          <span aria-hidden className="size-3 border-2 border-ink bg-yellow/25" />
          <span aria-hidden className="size-3 border-2 border-ink bg-yellow/50" />
          <span aria-hidden className="size-3 border-2 border-ink bg-yellow/75" />
          <span aria-hidden className="size-3 border-2 border-ink bg-yellow" />
          <span>{m.service.busy}</span>
        </div>
        <span className="text-[9px] font-bold uppercase tracking-wide text-ink/40">
          Avg. of last {heatmap.weeks} weeks
        </span>
      </div>
    </div>
  );
}
