import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { buttonClasses } from '@/components/ui/button';

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('brutal-card flex flex-col items-center px-5 py-10 text-center', className)}>
      {icon ? <div className="mb-3 grid size-14 place-items-center border-[3px] border-ink bg-yellow shadow-brutal-sm">{icon}</div> : null}
      <p className="brutal-h2 text-lg">{title}</p>
      {description ? <p className="mt-2 max-w-xs text-sm font-medium leading-snug text-ink/60">{description}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  title = 'Something went wrong',
  description,
  onRetry,
  retryLabel = 'Try again',
  href,
  hrefLabel = 'Go home',
  className,
}: {
  title?: string;
  description?: ReactNode;
  onRetry?: () => void;
  retryLabel?: string;
  href?: string;
  hrefLabel?: string;
  className?: string;
}) {
  return (
    <div className={cn('border-[3px] border-ink bg-pink p-5 shadow-brutal', className)}>
      <p className="brutal-h2 text-xl">{title}</p>
      {description ? <p className="mt-2 text-sm font-semibold leading-relaxed text-ink/75">{description}</p> : null}
      <div className="mt-4 flex flex-wrap gap-2">
        {onRetry ? (
          <button type="button" className={buttonClasses({ variant: 'surface', size: 'sm' })} onClick={onRetry}>
            {retryLabel}
          </button>
        ) : null}
        {href ? (
          <Link href={href} className={buttonClasses({ variant: 'surface', size: 'sm' })}>
            {hrefLabel}
          </Link>
        ) : null}
      </div>
    </div>
  );
}

export function InfoCallout({
  icon,
  children,
  tone = 'cyan',
  className,
}: {
  icon?: ReactNode;
  children: ReactNode;
  tone?: 'cyan' | 'yellow' | 'pink' | 'lime' | 'surface';
  className?: string;
}) {
  const tones = { cyan: 'bg-cyan', yellow: 'bg-yellow', pink: 'bg-pink', lime: 'bg-lime', surface: 'bg-surface' } as const;
  return (
    <div className={cn('flex items-start gap-3 border-[3px] border-ink px-3.5 py-3', tones[tone], className)}>
      {icon ? <span className="mt-0.5 shrink-0">{icon}</span> : null}
      <div className="min-w-0 text-sm font-semibold leading-snug">{children}</div>
    </div>
  );
}
