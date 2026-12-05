'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowRight, Power, ShieldAlert } from 'lucide-react';
import type { StaffMe } from '@qless/shared';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useStaffMe } from '@/lib/staff';
import { errorCode, errorMessage } from '@/lib/errors';
import { queryKeys } from '@/lib/queryKeys';
import { routes } from '@/lib/routes';
import { titleCase } from '@/lib/format';
import { AppHeader, PageShell } from '@/components/common/page-shell';
import { EmptyState, ErrorState, InfoCallout } from '@/components/common/states';
import { CounterStatusPill } from '@/components/common/status-pill';
import { Badge } from '@/components/ui/badge';
import { Button, Spinner } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { m } from '@/messages/en';
import { PickerSkeleton } from './skeletons';
import { SignInGate } from './sign-in-gate';

type Membership = StaffMe['memberships'][number];
type Counter = Membership['counters'][number];

export function MinionHome() {
  const { user, loading, demo, signOut } = useAuth();
  const staffQuery = useStaffMe();
  const queryClient = useQueryClient();
  const router = useRouter();
  const { toast } = useToast();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [inUse, setInUse] = useState<Counter | null>(null);

  const memberships = staffQuery.data?.memberships ?? [];

  useEffect(() => {
    if (selectedBranchId !== null || memberships.length === 0) return;
    let stored: string | null = null;
    try {
      stored = localStorage.getItem('qless.branchId');
    } catch {
      stored = null;
    }
    const pick =
      memberships.find((entry) => entry.branch.id === stored)?.branch.id ?? memberships[0]?.branch.id ?? null;
    if (pick) setSelectedBranchId(pick);
  }, [memberships, selectedBranchId]);

  const active = memberships.find((entry) => entry.branch.id === selectedBranchId) ?? memberships[0] ?? null;

  useEffect(() => {
    if (!active) return;
    try {
      localStorage.setItem('qless.branchId', active.branch.id);
    } catch {
      /* storage can be blocked in private mode */
    }
  }, [active]);

  async function openCounter(counter: Counter) {
    if (!navigator.onLine) {
      toast({ title: m.minion.offline, tone: 'error' });
      return;
    }
    setOpeningId(counter.id);
    setInUse(null);
    try {
      const opened = await api.openCounter({ params: { counterId: counter.id }, body: { force: false } });
      queryClient.setQueryData(queryKeys.console(counter.id), opened);
      void queryClient.invalidateQueries({ queryKey: queryKeys.staffMe });
      router.push(routes.console(counter.id));
    } catch (err) {
      if (errorCode(err) === 'COUNTER_IN_USE') {
        setInUse(counter);
        toast({ title: m.minion.inUse, description: errorMessage(err), tone: 'error' });
      } else {
        toast({ title: 'Could not open counter', description: errorMessage(err), tone: 'error' });
      }
    } finally {
      setOpeningId(null);
    }
  }

  if (loading) {
    return (
      <PageShell header={<AppHeader backHref={routes.home} />}>
        <PickerSkeleton />
      </PageShell>
    );
  }

  if (!user) {
    return (
      <PageShell header={<AppHeader backHref={routes.home} />}>
        <SignInGate next={routes.minion} />
      </PageShell>
    );
  }

  if (staffQuery.isLoading) {
    return (
      <PageShell header={<AppHeader backHref={routes.home} />}>
        <PickerSkeleton />
      </PageShell>
    );
  }

  if (staffQuery.isError) {
    if (errorCode(staffQuery.error) === 'NOT_STAFF') {
      return (
        <PageShell header={<AppHeader backHref={routes.home} />}>
          <div className="brutal-card mx-auto max-w-md bg-surface p-6">
            <div className="mb-4 grid size-12 place-items-center border-[3px] border-ink bg-pink shadow-brutal-sm">
              <ShieldAlert className="size-6" aria-hidden />
            </div>
            <h1 className="brutal-h2 text-2xl">{m.minion.notStaff}</h1>
            <p className="mt-2 text-sm font-medium leading-snug text-ink/60">{m.minion.notStaffHint}</p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <Button variant="accent" onClick={() => void staffQuery.refetch()}>
                {m.common.retry}
              </Button>
              <Button variant="surface" onClick={() => void signOut()}>
                Sign out
              </Button>
            </div>
            <Link
              href={routes.home}
              className="mt-3 block text-center text-[11px] font-black uppercase tracking-wide text-ink/45 underline decoration-2 underline-offset-4 hover:text-ink"
            >
              Back to home
            </Link>
          </div>
        </PageShell>
      );
    }
    return (
      <PageShell header={<AppHeader backHref={routes.home} />}>
        <ErrorState
          title="Can’t load your staff profile"
          description={errorMessage(staffQuery.error)}
          onRetry={() => void staffQuery.refetch()}
          href={routes.home}
        />
      </PageShell>
    );
  }

  if (!active) {
    return (
      <PageShell header={<AppHeader backHref={routes.home} />}>
        <EmptyState
          icon={<ShieldAlert className="size-6" aria-hidden />}
          title={m.minion.notStaff}
          description={m.minion.notStaffHint}
          action={
            <Button variant="accent" onClick={() => void staffQuery.refetch()}>
              {m.common.retry}
            </Button>
          }
        />
      </PageShell>
    );
  }

  const counters = active.counters;
  const openCount = counters.filter((counter) => counter.status === 'open').length;

  return (
    <PageShell
      header={<AppHeader backHref={routes.home} right={<Badge tone="ink">Staff</Badge>} />}
    >
      <div className="mb-5">
        <p className="inline-flex items-center gap-2 border-[3px] border-ink bg-cyan px-2 py-1 text-[10px] font-black uppercase tracking-[0.2em] shadow-brutal-sm">
          <span className="size-1.5 bg-ink" aria-hidden />
          Staff only
        </p>
        <h1 className="brutal-h1 mt-3">{m.minion.title}</h1>
        <p className="mt-2 text-sm font-semibold leading-snug text-ink/60">{m.minion.pickerHint}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Badge tone="ink">{titleCase(active.role)}</Badge>
          <Badge tone="neutral">{counters.length} counters</Badge>
          <Badge tone={openCount > 0 ? 'lime' : 'neutral'}>{openCount} open</Badge>
          {demo ? <Badge tone="yellow">{m.common.demoMode}</Badge> : null}
        </div>
      </div>

      {demo ? (
        <InfoCallout tone="yellow" icon={<AlertTriangle className="size-4" aria-hidden />} className="mb-4">
          {m.minion.demoHint}
        </InfoCallout>
      ) : null}

      {memberships.length > 1 ? (
        <div className="mb-4">
          <p className="brutal-label mb-2">Branch</p>
          <div className="flex flex-wrap gap-2">
            {memberships.map((entry) => {
              const selected = entry.branch.id === active.branch.id;
              return (
                <button
                  key={entry.branch.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setSelectedBranchId(entry.branch.id)}
                  className={
                    selected
                      ? 'min-h-12 border-[3px] border-ink bg-ink px-3 text-left text-[11px] font-black uppercase tracking-wide text-surface'
                      : 'min-h-12 border-[3px] border-ink bg-surface px-3 text-left text-[11px] font-black uppercase tracking-wide hover:bg-yellow'
                  }
                >
                  {entry.branch.name}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {inUse ? (
        <InfoCallout tone="pink" icon={<AlertTriangle className="size-4" aria-hidden />} className="mb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{inUse.name} is in use by another staff member.</span>
            <button
              type="button"
              onClick={() => void openCounter(inUse)}
              className="border-2 border-ink bg-surface px-2.5 py-1.5 text-[10px] font-black uppercase tracking-wide hover:bg-yellow"
            >
              Try again
            </button>
          </div>
        </InfoCallout>
      ) : null}

      {counters.length === 0 ? (
        <EmptyState
          icon={<ShieldAlert className="size-6" aria-hidden />}
          title="No counters assigned"
          description="Ask your branch admin to assign you a counter."
        />
      ) : (
        <div className="space-y-3">
          {counters.map((counter) => {
            const opening = openingId === counter.id;
            const disabled = openingId !== null;
            const cta =
              counter.status === 'open'
                ? 'Enter console'
                : counter.status === 'paused'
                  ? 'Resume counter'
                  : m.minion.openCounter;
            return (
              <article key={counter.id} className="brutal-card overflow-hidden">
                <div className="flex items-center justify-between gap-2 border-b-[3px] border-ink bg-surface px-4 py-2">
                  <span className="brutal-label">Counter</span>
                  <CounterStatusPill status={counter.status} />
                </div>
                <div className="flex items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <p className="truncate font-display text-2xl font-black uppercase leading-none tracking-tight">
                      {counter.name}
                    </p>
                    <p className="mt-1.5 text-[11px] font-bold uppercase tracking-wide text-ink/45">
                      {counter.status === 'open'
                        ? 'Ready for the next person'
                        : counter.status === 'paused'
                          ? 'Paused — open to resume calls'
                          : 'Closed — open to start'}
                    </p>
                  </div>
                  <ArrowRight className="size-6 shrink-0 text-ink/25" aria-hidden />
                </div>
                <div className="border-t-[3px] border-ink p-3">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => void openCounter(counter)}
                    className={
                      counter.status === 'closed'
                        ? 'brutal-btn-accent min-h-16 w-full text-base'
                        : 'brutal-btn-dark min-h-16 w-full text-base'
                    }
                  >
                    {opening ? <Spinner className="size-4" /> : <Power className="size-5" aria-hidden />}
                    {opening ? 'Opening…' : cta}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <p className="mt-6 text-center text-[10px] font-black uppercase tracking-[0.2em] text-ink/35">
        {active.branch.name}
      </p>
    </PageShell>
  );
}
