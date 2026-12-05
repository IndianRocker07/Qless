'use client';

import { useEffect, useState } from 'react';
import { BellOff, BellRing, Share, Smartphone, Volume2 } from 'lucide-react';
import { Spinner } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { currentPushState, enablePush } from '@/lib/push';
import { playChime } from '@/lib/speech';
import { cn } from '@/lib/utils';
import { m } from '@/messages/en';

type PromptState = 'loading' | 'granted' | 'default' | 'denied' | 'unavailable' | 'unsupported' | 'error';

const cardTone: Record<Exclude<PromptState, 'loading' | 'granted'>, string> = {
  default: 'bg-yellow',
  denied: 'bg-pink',
  unavailable: 'bg-cyan',
  unsupported: 'bg-surface',
  error: 'bg-pink',
};

function isIosWithoutStandalone() {
  if (typeof window === 'undefined') return false;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return ios && !standalone;
}

export function NotificationPrompt() {
  const { toast } = useToast();
  const [state, setState] = useState<PromptState>('loading');
  const [busy, setBusy] = useState(false);
  const [iosHint, setIosHint] = useState(false);

  useEffect(() => {
    setIosHint(isIosWithoutStandalone());
    let alive = true;
    currentPushState()
      .then((next) => {
        if (alive) setState(next);
      })
      .catch(() => {
        if (alive) setState('error');
      });
    return () => {
      alive = false;
    };
  }, []);

  if (state === 'loading' || state === 'granted') return null;

  async function turnOn() {
    setBusy(true);
    // Unlock audio on this gesture before asking for notification permission.
    playChime();
    try {
      const result = await enablePush();
      if (result === 'ok') {
        setState('granted');
        toast({ title: m.ticket.alertsOn, description: 'We’ll ping you loudly when it’s your turn.', tone: 'success' });
      } else {
        setState(result);
        toast({
          title: result === 'denied' ? 'Notifications blocked' : 'Alerts not available',
          description:
            result === 'denied'
              ? 'Allow notifications for this site from your browser settings.'
              : result === 'unavailable'
                ? m.ticket.alertsUnavailable
                : 'Sound in this tab still works — keep it open.',
          tone: result === 'error' ? 'error' : 'default',
        });
      }
    } finally {
      setBusy(false);
    }
  }

  const title =
    state === 'denied'
      ? 'Alerts are blocked'
      : state === 'unavailable'
        ? 'Push isn’t set up here'
        : state === 'unsupported'
          ? 'This browser can’t show alerts'
          : state === 'error'
            ? 'Couldn’t turn on alerts'
            : m.ticket.alertsTitle;

  const body =
    state === 'denied'
      ? 'Notifications are blocked for this site. Open your browser’s site settings (the lock icon in the address bar), allow notifications, then reload.'
      : state === 'unavailable'
        ? m.ticket.alertsUnavailable
        : state === 'unsupported'
          ? 'Push notifications aren’t supported in this browser. Keep this tab open — the in-app chime still works.'
          : state === 'error'
            ? 'Something went wrong while enabling alerts. You can try again, or keep this tab open for the in-app chime.'
            : m.ticket.alertsBody;

  return (
    <section
      aria-labelledby="alerts-title"
      className={cn('mb-4 border-[3px] border-ink p-4 shadow-brutal-sm', cardTone[state])}
    >
      <div className="flex items-start gap-3">
        <div className="grid size-10 shrink-0 place-items-center border-[3px] border-ink bg-surface">
          {state === 'denied' ? <BellOff className="size-5" aria-hidden /> : <BellRing className="size-5" aria-hidden />}
        </div>
        <div className="min-w-0 flex-1">
          <h2 id="alerts-title" className="brutal-h2 text-base">
            {title}
          </h2>
          <p className="mt-1 text-xs font-semibold leading-snug text-ink/75">{body}</p>

          {state === 'unavailable' || state === 'unsupported' || state === 'error' ? (
            <p className="mt-2 text-[10px] font-black uppercase tracking-[0.1em] text-ink/55">
              Keep this tab open for the in-app sound.
            </p>
          ) : null}

          {iosHint ? (
            <div className="mt-3 flex items-start gap-2 border-[2px] border-ink bg-surface px-2.5 py-2">
              <Smartphone className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              <p className="text-[11px] font-semibold leading-snug">
                <span className="font-black uppercase">iPhone:</span> tap <Share className="inline size-3" aria-hidden />{' '}
                Share → <span className="font-black">Add to Home Screen</span>, then open Qless from your home screen.
              </p>
            </div>
          ) : null}

          <div className="mt-3 flex flex-wrap gap-2">
            {state === 'default' || state === 'error' ? (
              <button
                type="button"
                disabled={busy}
                onClick={turnOn}
                className="inline-flex min-h-10 items-center justify-center gap-2 border-[3px] border-ink bg-ink px-3.5 py-2 text-[11px] font-black uppercase tracking-[0.08em] text-surface transition-transform hover:-translate-y-0.5 disabled:opacity-40"
              >
                {busy ? <Spinner /> : null}
                {busy ? 'Turning on…' : m.ticket.alertsButton}
              </button>
            ) : null}
            {state === 'denied' || state === 'unavailable' || state === 'unsupported' ? (
              <button
                type="button"
                onClick={() => playChime()}
                className="inline-flex min-h-10 items-center justify-center gap-2 border-[3px] border-ink bg-surface px-3.5 py-2 text-[11px] font-black uppercase tracking-[0.08em] transition-transform hover:-translate-y-0.5"
              >
                <Volume2 className="size-4" />
                Test sound
              </button>
            ) : null}
            {state === 'default' ? (
              <button
                type="button"
                onClick={() => playChime()}
                className="inline-flex min-h-10 items-center justify-center gap-2 border-[3px] border-transparent px-3 py-2 text-[11px] font-black uppercase tracking-[0.08em] hover:border-ink hover:bg-surface"
              >
                <Volume2 className="size-4" />
                Test sound
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
