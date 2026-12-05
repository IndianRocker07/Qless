'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Monitor, Power, WifiOff } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useStaffMe } from '@/lib/staff';
import { useBranchRealtime } from '@/lib/realtime';
import { errorCode, errorMessage } from '@/lib/errors';
import { queryKeys } from '@/lib/queryKeys';
import { routes } from '@/lib/routes';
import { PageShell, AppHeader } from '@/components/common/page-shell';
import { ErrorState } from '@/components/common/states';
import { m } from '@/messages/en';
import { ActionBar } from './action-bar';
import { CheckInSearch } from './check-in-search';
import { ConsoleHeader } from './console-header';
import { ConsoleSkeleton } from './skeletons';
import { CurrentTicketCard } from './current-ticket-card';
import { NextButton } from './next-button';
import { ServicePicker } from './service-picker';
import { SignInGate } from './sign-in-gate';
import { StatsStrip } from './stats-strip';
import { UpNextList } from './up-next-list';
import { useMinionActions } from './use-minion-actions';
import { useOnline } from './use-online';

type ScreenWakeLock = { release: () => Promise<void> };
type WakeLockNavigator = Navigator & {
  wakeLock?: { request: (type: 'screen') => Promise<ScreenWakeLock> };
};

export function MinionConsoleView({ counterId }: { counterId: string }) {
  const { user, loading } = useAuth();
  const staffQuery = useStaffMe();
  const queryClient = useQueryClient();
  const router = useRouter();
  const online = useOnline();
  const actions = useMinionActions(counterId);
  const [selectedServiceId, setSelectedServiceId] = useState<string | null>(null);
  const [awake, setAwake] = useState(false);

  const consoleQuery = useQuery({
    queryKey: queryKeys.console(counterId),
    queryFn: () => api.getConsole({ params: { counterId } }),
    enabled: Boolean(user) && !staffQuery.isLoading,
    retry: false,
    refetchInterval: 12_000,
  });

  const membership = useMemo(
    () => staffQuery.data?.memberships.find((entry) => entry.counters.some((c) => c.id === counterId)) ?? null,
    [staffQuery.data, counterId],
  );
  const branchId = membership?.branch.id ?? null;

  useEffect(() => {
    if (!membership) return;
    try {
      localStorage.setItem('qless.branchId', membership.branch.id);
    } catch {
      /* storage can be blocked in private mode */
    }
  }, [membership]);

  useBranchRealtime(branchId, () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.console(counterId) });
  });

  // Keep the screen awake while the console is open (best effort).
  useEffect(() => {
    const nav = navigator as WakeLockNavigator;
    if (!nav.wakeLock) return;
    let cancelled = false;
    let sentinel: ScreenWakeLock | null = null;
    nav.wakeLock
      .request('screen')
      .then((lock) => {
        if (cancelled) void lock.release().catch(() => {});
        else {
          sentinel = lock;
          setAwake(true);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      setAwake(false);
      if (sentinel) void sentinel.release().catch(() => {});
    };
  }, []);

  const data = consoleQuery.data;

  useEffect(() => {
    if (!data) return;
    if (selectedServiceId && !data.services.some((s) => s.id === selectedServiceId)) {
      setSelectedServiceId(null);
    }
  }, [data, selectedServiceId]);

  const pending = actions.pending !== null;

  const closedPanel = (
    <PageShell header={<AppHeader backHref={routes.minion} />}>
      <div className="brutal-card overflow-hidden bg-yellow">
        <div className="border-b-[3px] border-ink bg-ink px-4 py-2 text-[10px] font-black uppercase tracking-[0.28em] text-surface">
          Counter closed
        </div>
        <div className="p-6">
          <p className="brutal-h2 text-2xl">Open this counter to start</p>
          <p className="mt-2 text-sm font-semibold leading-relaxed text-ink/70">
            The queue is paused until a staff member opens the counter. Nothing else is needed — open it and call the first person.
          </p>
          <button
            type="button"
            className="brutal-btn-dark mt-5 min-h-16 w-full text-base"
            disabled={pending || !online}
            onClick={() => void actions.open()}
          >
            <Power className="size-5" aria-hidden />
            Open this counter
          </button>
        </div>
      </div>
    </PageShell>
  );

  if (loading) {
    return (
      <PageShell header={<AppHeader backHref={routes.minion} />}>
        <ConsoleSkeleton />
      </PageShell>
    );
  }

  if (!user) {
    return (
      <PageShell header={<AppHeader backHref={routes.minion} />}>
        <SignInGate next={routes.console(counterId)} />
      </PageShell>
    );
  }

  if (consoleQuery.isLoading) {
    return (
      <PageShell header={<AppHeader backHref={routes.minion} />}>
        <ConsoleSkeleton />
      </PageShell>
    );
  }

  if (consoleQuery.isError) {
    const code = errorCode(consoleQuery.error);
    if (code === 'COUNTER_NOT_OPEN') return closedPanel;
    return (
      <PageShell header={<AppHeader backHref={routes.minion} />}>
        <ErrorState
          title="Can’t load this counter"
          description={errorMessage(consoleQuery.error)}
          onRetry={() => void consoleQuery.refetch()}
          href={routes.minion}
          hrefLabel="Back to picker"
        />
      </PageShell>
    );
  }

  if (!data) {
    return (
      <PageShell header={<AppHeader backHref={routes.minion} />}>
        <ConsoleSkeleton />
      </PageShell>
    );
  }

  // The API returns a console for a closed counter (rather than COUNTER_NOT_OPEN); show the open panel.
  if (data.counter.status === 'closed') return closedPanel;

  const current = data.current;
  const upNext = data.upNext;
  const nextTicket = selectedServiceId
    ? upNext.find((ticket) => ticket.serviceId === selectedServiceId) ?? null
    : upNext[0] ?? null;
  const queueEmpty = !current && upNext.length === 0;

  async function handleClose() {
    const ok = await actions.close();
    if (ok) router.push(routes.minion);
  }

  return (
    <PageShell
      header={
        <ConsoleHeader
          counterName={data.counter.name}
          branchName={membership?.branch.name ?? 'Branch'}
          status={data.counter.status}
          canPause={data.permissions.canPauseCounter}
          pending={pending}
          online={online}
          onPause={() => void actions.pause()}
          onResume={() => void actions.resume()}
          onClose={() => void handleClose()}
        />
      }
    >
      <div className="space-y-4">
        {!online ? (
          <div className="flex items-center gap-2 border-[3px] border-ink bg-orange px-3 py-2 text-xs font-black uppercase tracking-wide" role="status">
            <WifiOff className="size-4 shrink-0" aria-hidden />
            {m.minion.offline}
          </div>
        ) : null}

        {data.counter.status === 'paused' ? (
          <div className="border-[3px] border-ink bg-yellow px-3 py-2 text-xs font-black uppercase tracking-wide" role="status">
            Counter paused — resume in the header to call again.
          </div>
        ) : null}

        <CurrentTicketCard ticket={current} />

        {queueEmpty ? (
          <div className="paper-stripes relative overflow-hidden border-[3px] border-ink bg-lime p-5 shadow-brutal">
            <p className="brutal-h2 text-xl">{m.minion.queueEmpty}</p>
            <p className="mt-1 text-sm font-semibold leading-snug text-ink/70">
              The board is clear. New walk-ins will appear here the moment they join.
            </p>
          </div>
        ) : null}

        {data.permissions.canChooseService && data.services.length > 1 ? (
          <ServicePicker services={data.services} selectedId={selectedServiceId} onSelect={setSelectedServiceId} />
        ) : null}

        <NextButton
          nextTicket={nextTicket}
          hasCurrent={Boolean(current)}
          pending={pending}
          online={online && data.counter.status === 'open'}
          onNext={() => void actions.callNext(selectedServiceId ?? undefined)}
        />

        <ActionBar
          current={current}
          services={data.services}
          canTransfer={data.permissions.canTransfer}
          pending={pending}
          online={online}
          onComplete={() => void actions.complete()}
          onSkip={() => void actions.skip()}
          onRecall={() => void actions.recall()}
          onTransfer={(toServiceId) => void actions.transfer(toServiceId)}
        />

        <StatsStrip servedToday={data.stats.servedToday} avgServiceSecToday={data.stats.avgServiceSecToday} />

        <UpNextList
          items={upNext}
          canCallOutOfOrder={data.permissions.canCallOutOfOrder}
          pending={pending}
          online={online}
          onCall={(ticketId) => void actions.callSpecific(ticketId)}
        />

        {data.permissions.canCheckIn ? (
          <CheckInSearch pending={pending} online={online} onCheckIn={actions.checkIn} />
        ) : null}

        <p className="flex items-center justify-center gap-1.5 pt-1 text-center text-[10px] font-black uppercase tracking-[0.18em] text-ink/35">
          <Monitor className="size-3.5" aria-hidden />
          {awake ? m.minion.wakeLock : 'Qless · staff console'}
        </p>
      </div>
    </PageShell>
  );
}
