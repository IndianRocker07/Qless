'use client';

import { useEffect, useState } from 'react';
import { clockFromMs } from '@/lib/format';
import { cn } from '@/lib/utils';

export function Countdown({
  to,
  className,
  prefix,
  onDone,
}: {
  to: string;
  className?: string;
  prefix?: string;
  onDone?: () => void;
}) {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const target = new Date(to).getTime();
  const remaining = now === null ? 0 : Math.max(0, target - now);
  const done = now !== null && remaining <= 0;

  useEffect(() => {
    if (done) onDone?.();
  }, [done, onDone]);

  return (
    <span className={cn('token-type font-black tabular-nums', className)}>
      {prefix}
      {now === null ? '--:--' : clockFromMs(remaining)}
    </span>
  );
}
