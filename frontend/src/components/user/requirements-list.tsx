import { ClipboardList } from 'lucide-react';
import { cn } from '@/lib/utils';
import { m } from '@/messages/en';

export function RequirementsList({ items, className }: { items: string[]; className?: string }) {
  if (items.length === 0) return null;

  return (
    <section className={cn('border-[3px] border-ink bg-surface shadow-brutal-sm', className)} aria-labelledby="requirements-title">
      <div className="flex items-center gap-2 border-b-[3px] border-ink bg-cyan px-4 py-2.5">
        <ClipboardList className="size-4 shrink-0" aria-hidden />
        <h2 id="requirements-title" className="text-[11px] font-black uppercase tracking-[0.14em]">
          {m.service.bring}
        </h2>
      </div>
      <ul className="divide-y-[2px] divide-ink/15">
        {items.map((item, index) => (
          <li key={`${index}-${item}`} className="flex items-start gap-3 px-4 py-3">
            <span className="grid size-5 shrink-0 place-items-center border-2 border-ink bg-surface font-mono text-[10px] font-black">
              {index + 1}
            </span>
            <span className="text-sm font-semibold leading-snug">{item}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
