'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, LogOut, Ticket, UserRound } from 'lucide-react';
import { AppHeader, PageShell } from '@/components/common/page-shell';
import { EmptyState, ErrorState } from '@/components/common/states';
import { RequireAuth } from '@/components/common/require-auth';
import { SkeletonRows } from '@/components/ui/skeleton';
import { Spinner, buttonClasses } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { TicketRow } from '@/components/user/ticket-row';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { errorMessage } from '@/lib/errors';
import { queryKeys } from '@/lib/queryKeys';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';
import { m } from '@/messages/en';

type Scope = 'active' | 'recent';

function MeContent() {
  const { user, demo, signOut } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  const [scope, setScope] = useState<Scope>('active');
  const [signingOut, setSigningOut] = useState(false);

  const ticketsQuery = useQuery({
    queryKey: queryKeys.myTickets(scope),
    queryFn: () => api.listTickets({ query: { scope } }),
  });

  if (!user) return null;

  const items = ticketsQuery.data?.items ?? [];
  const initial = (user.name?.trim().charAt(0) || 'Q').toUpperCase();

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await signOut();
      toast({ title: 'Signed out', description: 'Your tickets stay safe with your phone number.', tone: 'default' });
      router.replace(routes.home);
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <PageShell
      header={
        <AppHeader
          right={
            <Link href={routes.home} className={buttonClasses({ variant: 'ghost', size: 'sm' })}>
              Find a branch
            </Link>
          }
        />
      }
    >
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="brutal-label">Account · {demo ? m.common.demoMode : 'Verified'}</p>
          <h1 className="brutal-h1 mt-1">My tickets.</h1>
          <p className="mt-2 text-sm font-semibold text-ink/55">
            Live places and past visits, all linked to +91 {user.phone.replace(/^\+91/, '')}.
          </p>
        </div>
        <Link href={routes.home} className={buttonClasses({ variant: 'accent', size: 'sm' })}>
          Find a branch <ArrowRight className="size-4" />
        </Link>
      </div>

      <div
        role="tablist"
        aria-label="Ticket scope"
        className="mb-4 grid grid-cols-2 border-[3px] border-ink bg-surface p-1 shadow-brutal-sm"
      >
        {(
          [
            { key: 'active', label: m.me.active },
            { key: 'recent', label: m.me.recent },
          ] as Array<{ key: Scope; label: string }>
        ).map((tab) => {
          const selected = scope === tab.key;
          const count = selected ? ticketsQuery.data?.items.length : undefined;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              id={`tab-${tab.key}`}
              aria-selected={selected}
              aria-controls="tickets-panel"
              onClick={() => setScope(tab.key)}
              className={cn(
                'flex min-h-11 items-center justify-center gap-2 border-[3px] px-3 py-2 text-[11px] font-black uppercase tracking-[0.08em] transition-colors',
                selected ? 'border-ink bg-yellow shadow-brutal-sm' : 'border-transparent hover:border-ink hover:bg-paper',
              )}
            >
              {tab.label}
              {count !== undefined ? (
                <span className="grid min-w-5 place-items-center border-2 border-ink bg-surface px-1 font-mono text-[10px] leading-4">
                  {count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <section id="tickets-panel" role="tabpanel" aria-labelledby={`tab-${scope}`} aria-live="polite">
        {ticketsQuery.isPending ? (
          <SkeletonRows rows={3} />
        ) : ticketsQuery.isError ? (
          <ErrorState
            title="Couldn’t load your tickets"
            description={errorMessage(ticketsQuery.error)}
            onRetry={() => void ticketsQuery.refetch()}
          />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Ticket className="size-6" />}
            title={scope === 'active' ? m.me.noActive : m.me.noRecent}
            description={
              scope === 'active'
                ? 'Join a walk-in queue or book a slot and your live token will appear here.'
                : 'Once a ticket is served, cancelled or expires, it moves here for your records.'
            }
            action={
              <Link href={routes.home} className={buttonClasses({ variant: 'accent' })}>
                {m.me.findBranch} <ArrowRight className="size-4" />
              </Link>
            }
          />
        ) : (
          <div className="space-y-2.5">
            {items.map((ticket) => (
              <TicketRow key={ticket.id} ticket={ticket} />
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="profile-title" className="brutal-card mt-6 overflow-hidden">
        <div className="flex items-center justify-between border-b-[3px] border-ink bg-ink px-4 py-2.5 text-surface">
          <h2 id="profile-title" className="inline-flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.18em]">
            <UserRound className="size-3.5" aria-hidden />
            {m.me.profile}
          </h2>
          {demo ? <span className="brutal-chip bg-yellow text-ink">{m.common.demoMode}</span> : null}
        </div>
        <div className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="grid size-12 shrink-0 place-items-center border-[3px] border-ink bg-yellow font-display text-xl font-black shadow-brutal-sm">
                {initial}
              </div>
              <div className="min-w-0">
                <p className="truncate text-base font-black uppercase leading-tight">{user.name ?? 'Guest'}</p>
                <p className="mt-0.5 font-mono text-xs font-bold text-ink/55">{user.phone}</p>
              </div>
            </div>
            <button
              type="button"
              disabled={signingOut}
              onClick={() => void handleSignOut()}
              className={buttonClasses({ variant: 'surface', size: 'sm', className: 'text-red' })}
            >
              {signingOut ? <Spinner /> : <LogOut className="size-4" aria-hidden />}
              {signingOut ? 'Signing out…' : m.me.signOut}
            </button>
          </div>
          {demo ? (
            <p className="mt-3 border-t-[2px] border-dashed border-ink/15 pt-3 text-[11px] font-semibold leading-snug text-ink/50">
              {m.common.demoHint}
            </p>
          ) : null}
        </div>
      </section>
    </PageShell>
  );
}

export default function MePage() {
  return (
    <RequireAuth>
      <MeContent />
    </RequireAuth>
  );
}
