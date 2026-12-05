'use client';

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export type ToastTone = 'default' | 'success' | 'error';

type ToastItem = { id: number; title: string; description?: string; tone: ToastTone };

type ToastApi = { toast: (t: { title: string; description?: string; tone?: ToastTone }) => void };

const ToastContext = createContext<ToastApi | null>(null);

let seq = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);

  const toast = useCallback(
    (t: { title: string; description?: string; tone?: ToastTone }) => {
      const id = ++seq;
      setItems((xs) => [...xs.slice(-2), { id, tone: t.tone ?? 'default', title: t.title, description: t.description }]);
      window.setTimeout(() => dismiss(id), 5000);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-5 z-[120] flex flex-col items-center gap-2 px-4">
        {items.map((item) => (
          <div
            key={item.id}
            role="status"
            className={cn(
              'pointer-events-auto flex w-full max-w-sm animate-rise items-start gap-3 border-[3px] border-ink px-3.5 py-3 shadow-brutal',
              item.tone === 'success' && 'bg-lime',
              item.tone === 'error' && 'bg-pink',
              item.tone === 'default' && 'bg-surface',
            )}
          >
            {item.tone === 'success' ? (
              <CheckCircle2 className="mt-0.5 size-5 shrink-0" />
            ) : item.tone === 'error' ? (
              <AlertTriangle className="mt-0.5 size-5 shrink-0" />
            ) : (
              <Info className="mt-0.5 size-5 shrink-0" />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-black uppercase leading-tight tracking-wide">{item.title}</p>
              {item.description ? <p className="mt-1 text-xs font-medium leading-snug text-ink/70">{item.description}</p> : null}
            </div>
            <button
              type="button"
              aria-label="Dismiss"
              className="shrink-0 border-2 border-ink bg-surface p-1"
              onClick={() => dismiss(item.id)}
            >
              <X className="size-3" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
