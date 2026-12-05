'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { DisplayBoard } from '@qless/shared';
import { playChime, speak, spokenToken } from '@/lib/speech';

const HIGHLIGHT_MS = 10_000;

/**
 * Detects new calls, highlights them for 10 s, then chimes + speaks.
 * The first board load is seeded silently so nothing fires on page open.
 */
export function useDisplayVoice(board: DisplayBoard | undefined) {
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [unlocked, setUnlocked] = useState(false);
  const [highlights, setHighlights] = useState<Record<string, number>>({});

  const seen = useRef<Map<string, string> | null>(null);
  const unlockedRef = useRef(false);
  const soundRef = useRef(true);
  const voiceRef = useRef(true);

  useEffect(() => {
    soundRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    voiceRef.current = board?.voiceAnnouncements ?? false;
  }, [board?.voiceAnnouncements]);

  const enableSound = useCallback(() => {
    if (unlockedRef.current) return;
    unlockedRef.current = true;
    setUnlocked(true);
    playChime();
  }, []);

  const toggleSound = useCallback(() => {
    setSoundEnabled((previous) => {
      const next = !previous;
      soundRef.current = next;
      if (next) {
        if (!unlockedRef.current) {
          unlockedRef.current = true;
          setUnlocked(true);
        }
        playChime();
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (!board) return;

    const previous = seen.current;
    const next = new Map<string, string>();
    const now = Date.now();
    const fresh: Record<string, number> = {};

    for (const counter of board.counters) {
      const key = counter.nowServing ? `${counter.nowServing.tokenLabel}|${counter.nowServing.calledAt}` : '';
      next.set(counter.id, key);
      if (previous && key && previous.get(counter.id) !== key) {
        fresh[counter.id] = now + HIGHLIGHT_MS;
      }
    }

    seen.current = next;

    if (previous && Object.keys(fresh).length > 0) {
      setHighlights((current) => ({ ...current, ...fresh }));
      if (unlockedRef.current && soundRef.current && voiceRef.current) {
        for (const counter of board.counters) {
          if (!fresh[counter.id] || !counter.nowServing) continue;
          playChime();
          speak(`Token ${spokenToken(counter.nowServing.tokenLabel)}, please go to ${counter.name}.`, { times: 2 });
        }
      }
    }
  }, [board]);

  return { soundEnabled, unlocked, highlights, enableSound, toggleSound };
}
