'use client';

import { ArrowRight } from 'lucide-react';
import type { StaffTicket } from '@qless/shared';
import { Spinner } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { m } from '@/messages/en';

export function NextButton({
  nextTicket,
  hasCurrent,
  pending,
  online,
  onNext,
}: {
  nextTicket: StaffTicket | null;
  hasCurrent: boolean;
  pending: boolean;
  online: boolean;
  onNext: () => void;
}) {
  const disabled = pending || !online;
  const label = nextTicket ? `Next up ${nextTicket.tokenLabel} · ${nextTicket.name}` : m.minion.noQueue;

  return (
    <button
      type="button"
      onClick={onNext}
      disabled={disabled}
      aria-label={nextTicket ? `Call next: ${nextTicket.tokenLabel}` : 'Call next'}
      className={cn(
        'group relative flex w-full flex-col items-center justify-center gap-1 border-[3px] border-ink bg-yellow px-4 py-6 text-ink shadow-brutal-lg',
        'min-h-[max(13rem,30vh)] transition-all duration-100 hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-brutal-xl',
        'active:translate-x-[3px] active:translate-y-[3px] active:shadow-brutal-sm',
        'disabled:cursor-not-allowed disabled:bg-ink/10 disabled:shadow-none disabled:hover:translate-x-0 disabled:hover:translate-y-0',
      )}
    >
      <span className="flex items-center gap-2 text-[10px] font-black uppercase leading-none tracking-[0.26em] text-ink/55">
        {pending ? <Spinner className="size-3.5" /> : <ArrowRight className="size-4" aria-hidden />}
        {hasCurrent ? m.minion.nextHint : 'Call next'}
      </span>
      <span className="font-display text-[clamp(4rem,20vw,8rem)] font-black uppercase leading-[0.8] tracking-[-0.06em]">
        {m.minion.next}
      </span>
      <span className="mt-2 max-w-full border-t-2 border-ink/20 px-2 pt-2 text-center text-sm font-bold leading-snug">
        <span className="line-clamp-2">{label}</span>
      </span>
    </button>
  );
}
