'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowLeft, Pause, Play, Power } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { CounterStatusPill } from '@/components/common/status-pill';
import { routes } from '@/lib/routes';
import { m } from '@/messages/en';

export function ConsoleHeader({
  counterName,
  branchName,
  status,
  canPause,
  pending,
  online,
  onPause,
  onResume,
  onClose,
}: {
  counterName: string;
  branchName: string;
  status: string;
  canPause: boolean;
  pending: boolean;
  online: boolean;
  onPause: () => void;
  onResume: () => void;
  onClose: () => void;
}) {
  const [closeOpen, setCloseOpen] = useState(false);
  const paused = status === 'paused';

  return (
    <header className="sticky top-0 z-50 border-b-[3px] border-ink bg-paper">
      <div className="mx-auto w-full max-w-3xl px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <Link
            href={routes.minion}
            className="inline-flex min-h-10 items-center gap-1.5 border-[3px] border-ink bg-surface px-2.5 text-[11px] font-black uppercase tracking-wide shadow-brutal-sm transition-transform hover:-translate-y-0.5"
          >
            <ArrowLeft className="size-3.5" aria-hidden />
            Picker
          </Link>
          <CounterStatusPill status={status} />
        </div>

        <div className="mt-2 flex flex-wrap items-end justify-between gap-2">
          <div className="min-w-0">
            <h1 className="truncate font-display text-2xl font-black uppercase leading-none tracking-tight">{counterName}</h1>
            <p className="mt-1 truncate text-[11px] font-bold uppercase tracking-[0.16em] text-ink/50">{branchName}</p>
          </div>
          <div className="flex gap-2">
            {canPause && status !== 'closed' ? (
              <Button
                size="sm"
                variant="surface"
                className="min-h-12"
                disabled={pending || !online}
                onClick={paused ? onResume : onPause}
              >
                {paused ? <Play className="size-4" aria-hidden /> : <Pause className="size-4" aria-hidden />}
                {paused ? m.minion.resume : m.minion.pause}
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="surface"
              className="min-h-12"
              disabled={pending || !online}
              onClick={() => setCloseOpen(true)}
            >
              <Power className="size-4" aria-hidden />
              {m.minion.closeCounter}
            </Button>
          </div>
        </div>
      </div>

      <Dialog
        open={closeOpen}
        onClose={() => setCloseOpen(false)}
        title={m.minion.closeCounter}
        tone="yellow"
        footer={
          <div className="grid grid-cols-2 gap-2">
            <Button variant="surface" onClick={() => setCloseOpen(false)}>
              {m.common.cancel}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setCloseOpen(false);
                onClose();
              }}
            >
              {m.minion.closeCounter}
            </Button>
          </div>
        }
      >
        <p className="text-sm font-semibold leading-relaxed">{m.minion.confirmClose}</p>
      </Dialog>
    </header>
  );
}
