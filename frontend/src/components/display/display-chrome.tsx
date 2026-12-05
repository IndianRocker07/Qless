'use client';

import { Maximize, Megaphone, Volume2, VolumeX } from 'lucide-react';
import { cn } from '@/lib/utils';
import { m } from '@/messages/en';

export function DisplayTopBar({
  branchName,
  now,
  soundEnabled,
  voiceEnabled,
  onToggleSound,
  onFullscreen,
}: {
  branchName: string;
  now: number;
  soundEnabled: boolean;
  voiceEnabled: boolean;
  onToggleSound: () => void;
  onFullscreen: () => void;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b-[4px] border-surface/80 px-4 py-3 sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center border-[3px] border-surface bg-yellow font-mono text-xl font-black leading-none text-ink">
          Q
        </span>
        <div className="min-w-0">
          <h1 className="truncate font-display text-[clamp(1.2rem,2.2vw,2.5rem)] font-black uppercase leading-none tracking-[-0.03em]">
            {branchName}
          </h1>
          <p className="mt-1 text-[9px] font-black uppercase tracking-[0.32em] text-surface/45">Now serving board</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-2 border-[3px] border-surface bg-ink px-2.5 py-1.5 text-[10px] font-black uppercase tracking-[0.22em] text-lime">
          <span className="size-2 animate-pulse bg-lime" aria-hidden />
          LIVE
        </span>
        <DisplayClock now={now} />
        {voiceEnabled ? (
          <button
            type="button"
            onClick={onToggleSound}
            aria-pressed={soundEnabled}
            aria-label={soundEnabled ? 'Turn sound off' : 'Turn sound on'}
            className={cn(
              'grid size-12 place-items-center border-[3px] border-surface transition-colors',
              soundEnabled ? 'bg-lime text-ink' : 'bg-ink text-surface/70 hover:text-surface',
            )}
          >
            {soundEnabled ? <Volume2 className="size-5" aria-hidden /> : <VolumeX className="size-5" aria-hidden />}
          </button>
        ) : null}
        <button
          type="button"
          onClick={onFullscreen}
          aria-label={m.display.fullscreen}
          className="grid size-12 place-items-center border-[3px] border-surface bg-ink text-surface transition-colors hover:bg-surface hover:text-ink"
        >
          <Maximize className="size-5" aria-hidden />
        </button>
      </div>
    </header>
  );
}

export function DisplayClock({ now }: { now: number }) {
  const time =
    now === 0
      ? '--:--:--'
      : new Intl.DateTimeFormat('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
          timeZone: 'Asia/Kolkata',
        }).format(new Date(now));
  const day =
    now === 0
      ? ''
      : new Intl.DateTimeFormat('en-IN', {
          weekday: 'short',
          day: '2-digit',
          month: 'short',
          timeZone: 'Asia/Kolkata',
        }).format(new Date(now));

  return (
    <div className="border-[3px] border-surface/70 bg-ink px-3 py-1.5 text-right">
      <p className="token-type text-2xl font-black leading-none">{time}</p>
      <p className="text-[9px] font-black uppercase tracking-[0.2em] text-surface/40">{day ? `${day} · IST` : 'IST'}</p>
    </div>
  );
}

export function AnnouncementTicker({ message }: { message: string }) {
  if (!message) return null;
  return (
    <div
      className="flex items-stretch overflow-hidden border-t-[4px] border-surface bg-yellow text-ink"
      role="marquee"
      aria-label={`${m.display.announcement}: ${message}`}
    >
      <span className="flex shrink-0 items-center gap-2 border-r-[4px] border-ink px-3 py-2 text-[10px] font-black uppercase tracking-[0.2em] sm:px-4">
        <Megaphone className="size-4" aria-hidden />
        {m.display.announcement}
      </span>
      <div className="relative flex-1 overflow-hidden">
        <div className="ticker-track" aria-hidden>
          {[0, 1].map((copy) => (
            <span
              key={copy}
              className="whitespace-nowrap px-8 py-2.5 text-[clamp(0.85rem,1.3vw,1.25rem)] font-black uppercase tracking-wide"
            >
              {message}
              <span className="mx-8 inline-block size-2 bg-ink align-middle" aria-hidden />
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
