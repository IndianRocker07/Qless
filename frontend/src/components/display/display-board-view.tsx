'use client';

import { useQuery } from '@tanstack/react-query';
import { Volume2 } from 'lucide-react';
import { api } from '@/lib/api';
import { errorCode, errorMessage } from '@/lib/errors';
import { queryKeys } from '@/lib/queryKeys';
import { useDisplayRealtime } from '@/lib/realtime';
import { m } from '@/messages/en';
import { AnnouncementTicker, DisplayTopBar } from './display-chrome';
import { JoinPanel, UpNextColumn } from './display-side';
import { DisplayError, DisplayLoading, DisplayNotFound } from './display-states';
import { NowServingGrid } from './now-serving-grid';
import { useDisplayVoice } from './use-display-voice';
import { useNow } from './use-now';

export function DisplayBoardView({ slug }: { slug: string | null }) {
  const now = useNow(1000);

  const displayQuery = useQuery({
    queryKey: queryKeys.display(slug ?? ''),
    queryFn: () => {
      if (!slug) throw new Error('Missing branch code');
      return api.getDisplayBoard({ params: { slug } });
    },
    enabled: Boolean(slug),
    retry: false,
    refetchInterval: 10_000,
  });

  const board = displayQuery.data;

  useDisplayRealtime(
    board?.branch.id ?? null,
    {
      onCounter: () => void displayQuery.refetch(),
      onQueue: () => void displayQuery.refetch(),
    },
    Boolean(board),
  );

  const voice = useDisplayVoice(board);

  function toggleFullscreen() {
    try {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen();
    } catch {
      /* fullscreen is optional */
    }
  }

  if (!slug) return <DisplayNotFound slug={null} />;
  if (displayQuery.isLoading) return <DisplayLoading />;
  if (displayQuery.isError) {
    if (errorCode(displayQuery.error) === 'NOT_FOUND') return <DisplayNotFound slug={slug} />;
    return <DisplayError description={errorMessage(displayQuery.error)} onRetry={() => void displayQuery.refetch()} />;
  }
  if (!board) return <DisplayLoading />;

  const showSoundOverlay = board.voiceAnnouncements && voice.soundEnabled && !voice.unlocked;

  return (
    <div className="relative flex min-h-dvh flex-col bg-ink text-surface">
      <DisplayTopBar
        branchName={board.branch.name}
        now={now}
        soundEnabled={voice.soundEnabled}
        voiceEnabled={board.voiceAnnouncements}
        onToggleSound={voice.toggleSound}
        onFullscreen={toggleFullscreen}
      />

      <main className="mx-auto flex w-full max-w-[1800px] flex-1 flex-col gap-3 px-3 py-3 sm:px-4 lg:gap-4 lg:px-6">
        <div className="grid flex-1 gap-3 lg:grid-cols-[1.55fr_1fr] lg:gap-4">
          <NowServingGrid counters={board.counters} highlights={voice.highlights} now={now} />
          <aside className="flex min-w-0 flex-col gap-3 lg:justify-between lg:gap-4">
            <UpNextColumn services={board.upNext} />
            <JoinPanel joinUrl={board.joinUrl} />
          </aside>
        </div>
        {board.announcement ? <AnnouncementTicker message={board.announcement.message} /> : null}
      </main>

      {showSoundOverlay ? (
        <button
          type="button"
          onClick={voice.enableSound}
          className="fixed inset-0 z-[80] flex flex-col items-center justify-center gap-3 bg-ink/85 px-6 text-surface"
          aria-label={m.display.enableSound}
        >
          <span className="grid size-20 place-items-center border-[4px] border-surface bg-yellow text-ink">
            <Volume2 className="size-9" aria-hidden />
          </span>
          <span className="max-w-xl text-center font-display text-[clamp(1.5rem,3vw,2.5rem)] font-black uppercase leading-none tracking-tight">
            {m.display.enableSound}
          </span>
          <span className="text-[11px] font-black uppercase tracking-[0.3em] text-surface/50">
            Chime + voice announcements
          </span>
        </button>
      ) : null}
    </div>
  );
}
