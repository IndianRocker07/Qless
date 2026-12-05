'use client';

import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from './button';

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  tone = 'surface',
  className,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  tone?: 'surface' | 'yellow' | 'pink' | 'cyan';
  className?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;

  const tones = {
    surface: 'bg-surface',
    yellow: 'bg-yellow',
    pink: 'bg-pink',
    cyan: 'bg-cyan',
  } as const;

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-ink/60 p-0 sm:items-center sm:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          'animate-rise relative max-h-[90vh] w-full overflow-y-auto border-[3px] border-ink shadow-brutal-xl sm:max-w-md',
          tones[tone],
          className,
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b-[3px] border-ink px-4 py-3">
          <div>
            <h2 className="brutal-h2 text-xl">{title}</h2>
            {description ? <p className="mt-1 text-sm font-medium text-ink/70">{description}</p> : null}
          </div>
          <Button aria-label="Close" size="sm" variant="surface" className="size-9 shrink-0 px-0" onClick={onClose}>
            <X className="size-4" />
          </Button>
        </div>
        {children ? <div className="px-4 py-4">{children}</div> : null}
        {footer ? <div className="border-t-[3px] border-ink px-4 py-3">{footer}</div> : null}
      </div>
    </div>
  );
}
