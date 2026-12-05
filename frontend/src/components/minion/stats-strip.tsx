'use client';

import { Clock3, Users } from 'lucide-react';
import { m } from '@/messages/en';
import { secondsLabel } from './utils';

export function StatsStrip({
  servedToday,
  avgServiceSecToday,
}: {
  servedToday: number;
  avgServiceSecToday: number | null;
}) {
  return (
    <section aria-label={m.minion.stats}>
      <p className="brutal-label mb-2">{m.minion.stats}</p>
      <div className="grid grid-cols-2 gap-3">
        <div className="brutal-card-flat flex items-center gap-3 bg-surface p-3">
          <span className="grid size-9 shrink-0 place-items-center border-[3px] border-ink bg-lime">
            <Users className="size-4" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="brutal-label">{m.minion.served}</p>
            <p className="token-type text-2xl font-black leading-none">{servedToday}</p>
          </div>
        </div>
        <div className="brutal-card-flat flex items-center gap-3 bg-surface p-3">
          <span className="grid size-9 shrink-0 place-items-center border-[3px] border-ink bg-cyan">
            <Clock3 className="size-4" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="brutal-label">{m.minion.avgService}</p>
            <p className="token-type truncate text-2xl font-black leading-none">{secondsLabel(avgServiceSecToday)}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
