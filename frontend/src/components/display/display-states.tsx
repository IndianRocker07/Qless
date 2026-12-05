'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { RotateCw, SignalZero } from 'lucide-react';
import { buttonClasses } from '@/components/ui/button';
import { routes } from '@/lib/routes';
import { m } from '@/messages/en';

export function DisplayLoading() {
  return (
    <div className="flex min-h-dvh flex-col bg-ink text-surface">
      <div className="border-b-[3px] border-surface/60 px-6 py-5">
        <div className="h-9 w-64 max-w-full bg-surface/10" />
      </div>
      <div className="mx-auto grid w-full max-w-[1800px] flex-1 gap-4 px-4 py-4 lg:grid-cols-[1.55fr_1fr] lg:px-6">
        <div className="space-y-4">
          <div className="h-12 w-48 bg-surface/10" />
          <div className="grid gap-3 sm:grid-cols-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-48 border-[3px] border-surface/25 bg-surface/5" />
            ))}
          </div>
        </div>
        <div className="space-y-4">
          <div className="h-64 border-[3px] border-surface/25 bg-surface/5" />
          <div className="h-44 border-[3px] border-surface/25 bg-surface/5" />
        </div>
      </div>
      <p className="px-6 py-4 text-[11px] font-black uppercase tracking-[0.3em] text-surface/35">Warming up the board…</p>
    </div>
  );
}

export function DisplayNotFound({ slug }: { slug: string | null }) {
  return (
    <DarkMessage
      icon={<SignalZero className="size-8" aria-hidden />}
      title="No board for that branch"
      description={
        slug
          ? `We couldn’t find a display board for “${slug}”. Check the link on the admin share page.`
          : 'This screen needs a branch code. Open /display/?s=csc-demo or use the link from the admin share page.'
      }
    />
  );
}

export function DisplayError({ description, onRetry }: { description: string; onRetry: () => void }) {
  return (
    <DarkMessage
      icon={<RotateCw className="size-8" aria-hidden />}
      title="Board disconnected"
      description={description}
      action={
        <button type="button" onClick={onRetry} className={buttonClasses({ variant: 'accent', size: 'lg' })}>
          <RotateCw className="size-4" aria-hidden />
          {m.common.retry}
        </button>
      }
    />
  );
}

function DarkMessage({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-ink px-5 text-center text-surface">
      <div className="grid size-16 place-items-center border-[3px] border-surface bg-yellow text-ink">{icon}</div>
      <h1 className="mt-5 font-display text-3xl font-black uppercase tracking-tight">{title}</h1>
      <p className="mt-3 max-w-md text-sm font-semibold leading-relaxed text-surface/60">{description}</p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
        {action}
        <Link href={routes.home} className={buttonClasses({ variant: 'surface', size: 'lg' })}>
          Back to home
        </Link>
      </div>
    </div>
  );
}
