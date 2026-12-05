import Link from 'next/link';
import { cn } from '@/lib/utils';

export function NeoLogo({ href = '/', compact = false, className }: { href?: string; compact?: boolean; className?: string }) {
  return (
    <Link href={href} className={cn('group inline-flex items-center gap-2.5', className)} aria-label="Qless home">
      <span className="grid size-9 shrink-0 place-items-center border-[3px] border-ink bg-yellow font-mono text-lg font-black leading-none shadow-brutal-sm transition-transform group-hover:-rotate-6">
        Q
      </span>
      {!compact ? (
        <span className="font-display text-xl font-black uppercase leading-none tracking-[-0.06em]">
          Qless
          <span className="ml-0.5 inline-block size-1.5 bg-ink align-super" />
        </span>
      ) : null}
    </Link>
  );
}
