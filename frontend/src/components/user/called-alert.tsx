'use client';

import { useEffect, useRef } from 'react';
import { ArrowRight, BellRing, Volume2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { playChime } from '@/lib/speech';
import { m } from '@/messages/en';

export function CalledAlert({
  open,
  token,
  counterName,
  serviceName,
  onDismiss,
}: {
  open: boolean;
  token: string;
  counterName: string | null;
  serviceName: string;
  onDismiss: () => void;
}) {
  const dismissRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dismissRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onDismiss();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onDismiss]);

  if (!open) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="called-title"
      aria-describedby="called-body"
      className="fixed inset-0 z-[110] overflow-y-auto bg-yellow"
    >
      <div aria-hidden className="paper-stripes pointer-events-none absolute inset-0 opacity-70" />
      <div className="relative mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-5 sm:px-8">
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex min-h-9 items-center gap-2 border-[3px] border-ink bg-ink px-3 text-[10px] font-black uppercase tracking-[0.16em] text-yellow">
            <span aria-hidden className="size-2 animate-pulse rounded-full bg-yellow" />
            Live call
          </span>
          <span className="border-[3px] border-ink bg-surface px-2.5 py-1.5 font-mono text-xs font-black uppercase">
            {serviceName}
          </span>
        </div>

        <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
          <div className="grid size-16 place-items-center border-[3px] border-ink bg-orange shadow-brutal">
            <BellRing className="size-8 animate-pulse" aria-hidden />
          </div>
          <h1
            id="called-title"
            className="mt-5 font-display text-[17vw] font-black uppercase leading-[0.8] tracking-[-0.06em] sm:text-[5.6rem]"
          >
            It’s your
            <br />
            turn
          </h1>

          <div className="relative mt-7 w-full max-w-xs">
            <span aria-hidden className="absolute -inset-1 animate-pulse border-[3px] border-ink bg-orange" />
            <div className="relative -rotate-1 border-[3px] border-ink bg-surface px-6 py-4 shadow-brutal-lg">
              <p className="brutal-label">Your token</p>
              <p className="token-type mt-1 text-6xl font-black leading-none">{token}</p>
            </div>
          </div>

          <div className="mt-6 w-full max-w-xs border-[3px] border-ink bg-ink px-5 py-4 text-surface shadow-brutal">
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-surface/55">Go to</p>
            <p className="mt-1 font-display text-3xl font-black uppercase leading-none tracking-tight text-yellow">
              {counterName ?? 'the counter'}
            </p>
          </div>

          <p id="called-body" className="mt-4 max-w-xs text-sm font-bold leading-snug text-ink/70">
            {m.ticket.calledBody.replace('{token}', token).replace('{counter}', counterName ?? 'the counter')}
          </p>
        </div>

        <div className="mt-auto grid gap-2">
          <Button ref={dismissRef} variant="dark" size="lg" className="w-full" onClick={onDismiss}>
            I’m on my way
            <ArrowRight className="size-4" />
          </Button>
          <Button variant="surface" size="sm" className="w-full" onClick={() => playChime()}>
            <Volume2 className="size-4" />
            Tap for sound
          </Button>
        </div>
      </div>
    </div>
  );
}
