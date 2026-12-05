'use client';

import { useEffect, useState } from 'react';

/** Ticking timestamp. Starts at 0 so prerendered markup never shows a stale clock. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(0);

  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);

  return now;
}
