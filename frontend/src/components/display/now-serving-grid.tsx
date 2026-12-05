'use client';

import type { DisplayBoard } from '@qless/shared';
import { formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { m } from '@/messages/en';

export function NowServingGrid({
  counters,
  highlights,
  now,
}: {
  counters: DisplayBoard['counters'];
  highlights: Record<string, number>;
  now: number;
}) {
  const openCount = counters.filter((counter) => counter.status === 'open').length;

  return (
    <section className="flex min-w-0 flex-col border-[3px] border-surface/60 bg-surface/[0.03]" aria-label={m.display.nowServing}>
      <div className="flex items-center justify-between gap-3 border-b-[3px] border-surface/60 px-4 py-2.5">
        <h2 className="font-display text-[clamp(1rem,1.6vw,1.5rem)] font-black uppercase tracking-[0.18em] text-yellow">
          {m.display.nowServing}
        </h2>
        <span className="text-[10px] font-black uppercase tracking-[0.25em] text-surface/40">
          {openCount}/{counters.length} open
        </span>
      </div>

      {counters.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm font-bold uppercase tracking-wide text-surface/40">
          No counters configured yet.
        </p>
      ) : (
        <div className={cn('grid flex-1 auto-rows-fr gap-3 p-3', counters.length > 1 && 'sm:grid-cols-2')} aria-live="polite">
          {counters.map((counter) => {
            const hot = now > 0 && (highlights[counter.id] ?? 0) > now;
            const statusLabel =
              counter.status === 'open' ? m.display.open : counter.status === 'paused' ? m.display.paused : m.display.closed;
            const statusTone = hot
              ? 'border-ink/40 text-ink/70'
              : counter.status === 'open'
                ? 'border-lime text-lime'
                : counter.status === 'paused'
                  ? 'border-yellow text-yellow'
                  : 'border-surface/40 text-surface/50';

            return (
              <article
                key={counter.id}
                className={cn(
                  'flex flex-col justify-between border-[3px] p-4 transition-colors duration-300',
                  hot
                    ? 'border-yellow bg-yellow text-ink'
                    : 'border-surface/55 bg-ink text-surface',
                )}
              >
                <header className="flex items-start justify-between gap-2">
                  <p
                    className={cn(
                      'truncate text-[11px] font-black uppercase leading-tight tracking-[0.2em]',
                      hot ? 'text-ink/60' : 'text-surface/55',
                    )}
                  >
                    {counter.name}
                  </p>
                  <span
                    className={cn(
                      'inline-flex shrink-0 items-center gap-1.5 border-2 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-[0.12em]',
                      statusTone,
                    )}
                  >
                    <span className="size-1.5 bg-current" aria-hidden />
                    {statusLabel}
                  </span>
                </header>

                <div className="mt-3">
                  {counter.nowServing ? (
                    <>
                      <p
                        className={cn(
                          'token-type max-w-full break-all text-[clamp(3rem,6.5vw,9rem)] font-black leading-[0.85] tracking-[-0.06em]',
                          hot ? 'text-ink' : 'text-yellow',
                        )}
                      >
                        {counter.nowServing.tokenLabel}
                      </p>
                      <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <p className="text-[clamp(1.05rem,1.6vw,1.85rem)] font-black uppercase leading-none">
                          {counter.nowServing.displayName}
                        </p>
                        <p
                          className={cn(
                            'text-[clamp(0.8rem,1.05vw,1.15rem)] font-bold uppercase tracking-wide',
                            hot ? 'text-ink/60' : 'text-surface/45',
                          )}
                        >
                          {counter.nowServing.serviceName}
                        </p>
                      </div>
                    </>
                  ) : (
                    <div>
                      <p className="token-type text-[clamp(2.5rem,4vw,4rem)] font-black leading-none text-surface/20">—</p>
                      <p className="mt-2 text-sm font-bold uppercase tracking-wide text-surface/45">
                        {counter.status === 'closed' ? m.display.closed : m.display.noCalls}
                      </p>
                    </div>
                  )}
                </div>

                <footer className="mt-3 flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      'text-[9px] font-black uppercase tracking-[0.2em]',
                      hot ? 'text-ink/45' : 'text-surface/30',
                    )}
                  >
                    {hot ? 'New call' : m.display.nowServing}
                  </span>
                  {counter.nowServing ? (
                    <span className={cn('token-type text-[11px] font-bold', hot ? 'text-ink/60' : 'text-surface/40')}>
                      {formatTime(counter.nowServing.calledAt)}
                    </span>
                  ) : null}
                </footer>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
