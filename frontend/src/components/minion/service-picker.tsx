'use client';

import type { MinionConsole } from '@qless/shared';
import { cn } from '@/lib/utils';
import { m } from '@/messages/en';

type Service = MinionConsole['services'][number];

export function ServicePicker({
  services,
  selectedId,
  onSelect,
}: {
  services: Service[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const total = services.reduce((n, s) => n + s.waitingCount, 0);

  return (
    <section className="brutal-card-flat bg-surface p-3" aria-label={m.minion.chooseService}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="brutal-label">{m.minion.chooseService}</p>
        {selectedId ? (
          <button
            type="button"
            onClick={() => onSelect(null)}
            className="border-b-2 border-ink text-[10px] font-black uppercase tracking-wide hover:bg-yellow"
          >
            Reset
          </button>
        ) : null}
      </div>
      <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5">
        <Chip active={selectedId === null} label={m.minion.allServices} count={total} onClick={() => onSelect(null)} />
        {services.map((service) => (
          <Chip
            key={service.id}
            active={selectedId === service.id}
            label={service.name}
            count={service.waitingCount}
            onClick={() => onSelect(service.id)}
          />
        ))}
      </div>
    </section>
  );
}

function Chip({
  active,
  label,
  count,
  onClick,
}: {
  active: boolean;
  label: string;
  count: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'inline-flex min-h-12 shrink-0 items-center gap-2 border-[3px] border-ink px-3 text-left text-[11px] font-black uppercase tracking-wide transition-colors',
        active ? 'bg-ink text-surface' : 'bg-surface text-ink hover:bg-yellow',
      )}
    >
      <span className="max-w-[9rem] truncate">{label}</span>
      <span
        className={cn(
          'token-type border-2 px-1.5 py-0.5 text-xs leading-none',
          active ? 'border-surface/40 bg-surface/10' : 'border-ink bg-yellow',
        )}
      >
        {count}
      </span>
    </button>
  );
}
