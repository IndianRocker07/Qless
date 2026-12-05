import { cn } from '@/lib/utils';

const BLOCKS = 10;

export function PositionMeter({
  position,
  peopleAhead,
  className,
}: {
  position: number | null;
  peopleAhead: number | null;
  className?: string;
}) {
  if (position === null && peopleAhead === null) return null;

  const inferredAhead = position === null ? 0 : Math.max(0, position - 1);
  const ahead = Math.min(BLOCKS - 1, Math.max(0, peopleAhead ?? inferredAhead));

  return (
    <div className={className}>
      <div className="mb-1.5 flex items-center justify-between text-[9px] font-black uppercase tracking-[0.16em] text-ink/45">
        <span>Counter</span>
        <span>Back of line</span>
      </div>
      <div
        role="img"
        aria-label={
          peopleAhead === null ? `Position ${position ?? 'unknown'} in the queue` : `${peopleAhead} people ahead of you`
        }
        className="flex gap-1"
      >
        {Array.from({ length: BLOCKS }).map((_, index) => (
          <span
            key={index}
            aria-hidden
            className={cn(
              'h-7 flex-1 border-[2px] border-ink',
              index < ahead ? 'bg-ink' : index === ahead ? 'bg-yellow' : 'bg-surface',
            )}
          />
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[9px] font-bold uppercase tracking-wide text-ink/50">
        <span className="inline-flex items-center gap-1">
          <span aria-hidden className="size-2 border border-ink bg-ink" /> People ahead
        </span>
        <span className="inline-flex items-center gap-1">
          <span aria-hidden className="size-2 border border-ink bg-yellow" /> You
        </span>
        <span className="inline-flex items-center gap-1">
          <span aria-hidden className="size-2 border border-ink bg-surface" /> Behind you
        </span>
      </div>
    </div>
  );
}
