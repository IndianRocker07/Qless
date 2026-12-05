import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export type BadgeTone = 'neutral' | 'yellow' | 'cyan' | 'lime' | 'pink' | 'orange' | 'violet' | 'blue' | 'red' | 'ink';

const tones: Record<BadgeTone, string> = {
  neutral: 'bg-surface',
  yellow: 'bg-yellow',
  cyan: 'bg-cyan',
  lime: 'bg-lime',
  pink: 'bg-pink',
  orange: 'bg-orange',
  violet: 'bg-violet',
  blue: 'bg-blue text-white',
  red: 'bg-red text-white',
  ink: 'bg-ink text-surface',
};

export function Badge({
  tone = 'neutral',
  className,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 border-2 border-ink px-2 py-0.5 text-[10px] font-black uppercase leading-tight tracking-[0.08em]',
        tones[tone],
        className,
      )}
      {...props}
    />
  );
}
