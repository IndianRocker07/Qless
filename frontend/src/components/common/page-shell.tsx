import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { cn } from '@/lib/utils';
import { NeoLogo } from './neo-logo';
import { OfflineBanner } from './offline-banner';

export function AppHeader({
  right,
  backHref,
  backLabel = 'Back',
  sticky = true,
  className,
}: {
  right?: ReactNode;
  backHref?: string;
  backLabel?: string;
  sticky?: boolean;
  className?: string;
}) {
  return (
    <header className={cn('z-50 border-b-[3px] border-ink bg-paper', sticky && 'sticky top-0', className)}>
      <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-3 px-4">
        <div className="flex min-w-0 items-center gap-3">
          {backHref ? (
            <Link
              href={backHref}
              className="inline-flex min-h-10 items-center gap-1.5 border-[3px] border-ink bg-surface px-2.5 text-[11px] font-black uppercase tracking-wide shadow-brutal-sm transition-transform hover:-translate-y-0.5"
            >
              <ArrowLeft className="size-3.5" />
              <span className="hidden sm:inline">{backLabel}</span>
            </Link>
          ) : null}
          <NeoLogo />
        </div>
        {right ? <div className="flex shrink-0 items-center gap-2">{right}</div> : null}
      </div>
    </header>
  );
}

export function PageShell({
  children,
  className,
  header,
}: {
  children: ReactNode;
  className?: string;
  header?: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-paper">
      {header}
      <OfflineBanner />
      <main className={cn('mx-auto w-full max-w-3xl flex-1 px-4 pb-24 pt-5', className)}>{children}</main>
    </div>
  );
}

export function SectionTitle({
  children,
  right,
  className,
}: {
  children: ReactNode;
  right?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('mb-3 flex items-end justify-between gap-3', className)}>
      <h2 className="brutal-h2 text-xl">{children}</h2>
      {right}
    </div>
  );
}
