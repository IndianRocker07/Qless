'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  Clock3,
  DoorClosed,
  LocateFixed,
  Ticket,
  Users,
} from 'lucide-react';
import type { CreateTicketBody, LocationInput } from '@qless/shared';
import { AppHeader, PageShell } from '@/components/common/page-shell';
import { ErrorState, InfoCallout } from '@/components/common/states';
import { ServiceStatusPill } from '@/components/common/status-pill';
import { Dialog } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner, buttonClasses } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { ModeBadge, modeLabel } from '@/components/user/mode-badge';
import { RequirementsList } from '@/components/user/requirements-list';
import { SlotPicker, type BookingOutcome } from '@/components/user/slot-picker';
import { nextOpeningLabel } from '@/components/user/branch-hours';
import { api } from '@/lib/api';
import { isDemo } from '@/lib/env';
import { errorCode, errorDetails, errorMessage } from '@/lib/errors';
import { getLocation, locationUnavailableReason } from '@/lib/geo';
import { queryKeys } from '@/lib/queryKeys';
import { useBranchRealtime } from '@/lib/realtime';
import { routes } from '@/lib/routes';
import { useEnsureUser } from '@/lib/useEnsureUser';
import { useParam } from '@/lib/useParam';
import { cn } from '@/lib/utils';
import { m } from '@/messages/en';

type Phase = 'idle' | 'locating' | 'creating';
type JoinError = {
  kind: 'location' | 'active' | 'general';
  code: string | null;
  message: string;
  ticketId?: string;
};

function ServiceFallback() {
  return (
    <PageShell
      header={
        <AppHeader
          backHref={routes.home}
          backLabel="Back"
          right={<Link href={routes.me} className={buttonClasses({ variant: 'ghost', size: 'sm' })}>My tickets</Link>}
        />
      }
    >
      <Skeleton className="mb-3 h-3 w-28" />
      <div className="mb-4 flex items-start gap-4">
        <Skeleton className="size-16 shrink-0" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-6 w-2/3" />
        </div>
      </div>
      <Skeleton className="mb-4 h-24 w-full" />
      <Skeleton className="mb-3 h-16 w-full" />
      <Skeleton className="h-40 w-full" />
    </PageShell>
  );
}

function ServiceScreen() {
  const slug = useParam('s');
  const serviceId = useParam('id');
  const router = useRouter();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const ensureUser = useEnsureUser();

  const [ack, setAck] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [joinError, setJoinError] = useState<JoinError | null>(null);
  const [bookingOpen, setBookingOpen] = useState(false);

  const branchQuery = useQuery({
    queryKey: queryKeys.branch(slug ?? ''),
    queryFn: () => api.getPublicBranch({ params: { slug: slug ?? '' } }),
    enabled: Boolean(slug),
  });

  const branch = branchQuery.data;
  const service = branch?.services.find((item) => item.id === serviceId) ?? null;

  useBranchRealtime(
    branch?.id,
    () => {
      if (slug) void queryClient.invalidateQueries({ queryKey: queryKeys.branch(slug) });
    },
    Boolean(branch),
  );

  const header = (
    <AppHeader
      backHref={slug ? routes.branch(slug) : routes.home}
      backLabel="Branch"
      right={
        <Link href={routes.me} className={buttonClasses({ variant: 'ghost', size: 'sm' })}>
          My tickets
        </Link>
      }
    />
  );

  if (!slug || !serviceId) {
    return (
      <PageShell header={header}>
        <ErrorState
          title="Service link is incomplete"
          description="Check the QR code or link you scanned, then pick a service from the branch page."
          href={slug ? routes.branch(slug) : routes.home}
          hrefLabel={slug ? 'Back to branch' : 'Go home'}
        />
      </PageShell>
    );
  }

  if (branchQuery.isPending) return <ServiceFallback />;

  if (branchQuery.isError || !branch) {
    const notFound = errorCode(branchQuery.error) === 'NOT_FOUND';
    return (
      <PageShell header={header}>
        <ErrorState
          title={notFound ? 'Branch not found' : 'Couldn’t load this service'}
          description={
            notFound
              ? 'Check the QR code or link again. It may belong to a branch that has moved.'
              : errorMessage(branchQuery.error)
          }
          onRetry={notFound ? undefined : () => void branchQuery.refetch()}
          href={routes.home}
          hrefLabel="Go home"
        />
      </PageShell>
    );
  }

  if (!service) {
    return (
      <PageShell header={header}>
        <ErrorState
          title="Service not found"
          description="This link may be old. Head back to the branch and pick a service from the list."
          href={routes.branch(slug)}
          hrefLabel="Back to branch"
        />
      </PageShell>
    );
  }

  const needsAck = service.requirements.requireAcknowledgement && service.requirements.items.length > 0;
  const canJoin = service.mode !== 'slots';
  const canBook = service.mode !== 'walk_in';
  const serviceOpen = service.status === 'open';
  const joinBlocked = !serviceOpen || !branch.isOpenNow || (needsAck && !ack);
  const bookBlocked = !serviceOpen || (needsAck && !ack);
  const busy = phase !== 'idle';
  const opening = nextOpeningLabel(branch);

  let helper = 'Live queue · your place updates automatically.';
  if (needsAck && !ack) helper = 'Tick the documents box to continue.';
  else if (!serviceOpen) helper = 'This service is not accepting new tickets right now.';
  else if (!branch.isOpenNow && canJoin) helper = canBook ? 'Branch closed — you can still book a later slot.' : 'The branch is closed right now.';
  else if (phase === 'locating') helper = 'Asking your browser for your location…';
  else if (phase === 'creating') helper = 'Holding your place…';

  async function handleJoin() {
    if (!service || !branch) return;
    if (needsAck && !ack) {
      setJoinError({ kind: 'general', code: 'DOCS_ACK_REQUIRED', message: m.service.ackLabel });
      return;
    }
    setJoinError(null);
    try {
      const user = await ensureUser();
      if (!user) return;

      let location: LocationInput | undefined;
      // Demo mode never gates on the browser's location prompt — the mock API
      // accepts any ticket, so the flow stays one tap.
      if (service.presence.onJoin && !isDemo) {
        setPhase('locating');
        const found = await getLocation();
        if ('unavailable' in found && service.presence.onLocationUnavailable === 'block') {
          setJoinError({
            kind: 'location',
            code: 'LOCATION_REQUIRED',
            message: `${locationUnavailableReason(found) ?? 'We couldn’t get your location.'} Turn on location access and try again.`,
          });
          return;
        }
        location = found;
      }

      setPhase('creating');
      const body: CreateTicketBody = {
        type: 'walk_in',
        serviceId: service.id,
        ...(location ? { location } : {}),
        ...(needsAck ? { docsAcknowledged: true } : {}),
      };
      const ticket = await api.createTicket({ body });
      queryClient.setQueryData(queryKeys.ticket(ticket.id), ticket);
      void queryClient.invalidateQueries({ queryKey: queryKeys.myTickets('active') });
      toast({
        title: m.service.joined,
        description: `${ticket.tokenLabel} · ${service.name}`,
        tone: 'success',
      });
      router.push(routes.ticket(ticket.id));
    } catch (err) {
      const code = errorCode(err);
      const details = errorDetails(err);
      if (code === 'ACTIVE_TICKET_EXISTS' && typeof details.ticketId === 'string') {
        setJoinError({ kind: 'active', code, message: errorMessage(err), ticketId: details.ticketId });
      } else if (code === 'LOCATION_REQUIRED' || code === 'GEOFENCE_OUTSIDE') {
        setJoinError({ kind: 'location', code, message: errorMessage(err) });
      } else {
        setJoinError({ kind: 'general', code, message: errorMessage(err) });
        toast({ title: 'Couldn’t join the queue', description: errorMessage(err), tone: 'error' });
      }
    } finally {
      setPhase('idle');
    }
  }

  async function handleBook(windowId: string): Promise<BookingOutcome> {
    if (!service) return 'redirected';
    const user = await ensureUser();
    if (!user) return 'redirected';

    let location: LocationInput | undefined;
    if (service.presence.onBooking && !isDemo) {
      const found = await getLocation();
      if ('unavailable' in found && service.presence.onLocationUnavailable === 'block') {
        throw new Error(
          `${locationUnavailableReason(found) ?? 'We couldn’t get your location.'} Turn on location access and try again.`,
        );
      }
      location = found;
    }

    const body: CreateTicketBody = {
      type: 'booking',
      serviceId: service.id,
      slotWindowId: windowId,
      ...(location ? { location } : {}),
      ...(needsAck ? { docsAcknowledged: true } : {}),
    };
    const ticket = await api.createTicket({ body });
    queryClient.setQueryData(queryKeys.ticket(ticket.id), ticket);
    void queryClient.invalidateQueries({ queryKey: queryKeys.myTickets('active') });
    toast({
      title: m.service.booked,
      description: `${ticket.tokenLabel} · ${service.name}`,
      tone: 'success',
    });
    router.push(routes.ticket(ticket.id));
    return 'ok';
  }

  return (
    <PageShell header={header} className="pb-64 sm:pb-12">
      <section aria-labelledby="service-title">
        <p className="brutal-label">Service · {modeLabel(service.mode)}</p>
        <div className="mt-2 flex items-start gap-3.5">
          <div className="grid size-16 shrink-0 place-items-center border-[3px] border-ink bg-yellow shadow-brutal-sm">
            <span className="token-type text-3xl font-black leading-none">{service.tokenPrefix}</span>
          </div>
          <div className="min-w-0 flex-1">
            <h1 id="service-title" className="brutal-h1 text-[2.15rem] [overflow-wrap:anywhere] sm:text-4xl">
              {service.name}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <ModeBadge mode={service.mode} />
              <ServiceStatusPill status={service.status} />
            </div>
          </div>
        </div>
        <p className="mt-4 max-w-lg text-sm font-semibold leading-relaxed text-ink/65">
          {service.description ?? 'Ask at the counter for the documents and details for this service.'}
        </p>
      </section>

      <section aria-label={m.service.liveWait} className="mt-5 grid grid-cols-3 border-[3px] border-ink bg-surface shadow-brutal-sm">
        <div className="border-r-[3px] border-ink bg-yellow p-3">
          <p className="brutal-label">Waiting</p>
          <p className="token-type mt-1 text-2xl font-black leading-none" title={service.waitingCount === null ? 'Hidden by branch' : undefined}>
            {service.waitingCount ?? '—'}
          </p>
          <p className="mt-1 text-[9px] font-bold uppercase tracking-wide text-ink/45">{m.common.people}</p>
        </div>
        <div className="border-r-[3px] border-ink p-3">
          <p className="brutal-label">ETA</p>
          <p className="token-type mt-1 text-2xl font-black leading-none">
            {service.etaMinutes === null ? '—' : `~${Math.round(service.etaMinutes)}`}
          </p>
          <p className="mt-1 text-[9px] font-bold uppercase tracking-wide text-ink/45">
            {service.etaMinutes === null ? 'hidden' : m.common.min}
          </p>
        </div>
        <div className="p-3">
          <p className="brutal-label">{m.common.nowServing}</p>
          <p className="token-type mt-1 truncate text-lg font-black leading-tight">
            {service.nowServing.length > 0 ? service.nowServing.join(' · ') : '—'}
          </p>
          <p className="mt-1 flex items-center gap-1 text-[9px] font-bold uppercase tracking-wide text-ink/45">
            <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-lime" /> Live
          </p>
        </div>
      </section>

      {!serviceOpen ? (
        <InfoCallout
          tone="pink"
          icon={<AlertTriangle className="size-4" />}
          className="mt-4"
        >
          {service.status === 'paused'
            ? 'This queue is paused. Existing tickets keep moving, but new joins are on hold.'
            : 'This service is closed right now and isn’t taking new tickets.'}
        </InfoCallout>
      ) : !branch.isOpenNow && opening ? (
        <InfoCallout tone="yellow" icon={<DoorClosed className="size-4" />} className="mt-4">
          <span className="font-black uppercase">Branch closed now.</span> {opening}
          {canBook ? ' You can still book a slot for later.' : ''}
        </InfoCallout>
      ) : null}

      {service.presence.onJoin || service.presence.onBooking ? (
        <div className="mt-4 flex items-start gap-3 border-[3px] border-ink bg-cyan px-3.5 py-3">
          <LocateFixed className="mt-0.5 size-4 shrink-0" aria-hidden />
          <div className="text-xs font-semibold leading-snug">
            <p className="font-black uppercase tracking-[0.08em]">
              {m.service.locationNeeded} · within {service.presence.radiusMeters} m
            </p>
            <p className="mt-1 text-ink/70">
              {service.presence.onJoin
                ? `We’ll check you’re near ${branch.name} when you join.`
                : 'We’ll check your location when you book or check in.'}
              {service.presence.onLocationUnavailable === 'allow_flagged'
                ? ' If your location is unavailable, you can continue — the branch will see it’s unverified.'
                : ' If it’s unavailable, you’ll need to turn location on to continue.'}
              {isDemo ? ' Demo mode skips the location check so you can try the flow.' : ''}
            </p>
          </div>
        </div>
      ) : null}

      <div className="mt-4">
        <RequirementsList items={service.requirements.items} />
      </div>

      {canBook ? (
        <button
          type="button"
          onClick={() => setBookingOpen(true)}
          disabled={bookBlocked || busy}
          className="mt-3 flex w-full items-center gap-3 border-[3px] border-ink bg-surface px-3.5 py-3 text-left shadow-brutal-sm transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <span className="grid size-9 shrink-0 place-items-center border-[2px] border-ink bg-cyan">
            <CalendarDays className="size-4" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-black uppercase tracking-[0.08em]">{m.service.bookSlot}</span>
            <span className="mt-0.5 block text-[10px] font-semibold text-ink/50">
              Pick a time window up to 7 days ahead
            </span>
          </span>
          <ArrowRight className="size-4 shrink-0" aria-hidden />
        </button>
      ) : null}

      {joinError ? (
        joinError.kind === 'active' && joinError.ticketId ? (
          <div className="mt-4 border-[3px] border-ink bg-yellow p-4 shadow-brutal-sm" role="alert">
            <div className="flex items-start gap-3">
              <Ticket className="mt-0.5 size-5 shrink-0" aria-hidden />
              <div>
                <p className="brutal-h2 text-lg">You’re already in line</p>
                <p className="mt-1 text-xs font-semibold leading-snug text-ink/70">
                  One active ticket per branch. Open it to see your place, or come back after it’s done.
                </p>
                <Link
                  href={routes.ticket(joinError.ticketId)}
                  className={buttonClasses({ variant: 'dark', size: 'sm', className: 'mt-3 w-full' })}
                >
                  View my ticket <ArrowRight className="size-4" />
                </Link>
              </div>
            </div>
          </div>
        ) : (
          <ErrorState
            className="mt-4"
            title={
              joinError.kind === 'location' ? 'Couldn’t confirm you’re at the branch' : 'Couldn’t join the queue'
            }
            description={
              joinError.kind === 'location' ? (
                <span>
                  {joinError.message}
                  {joinError.code === 'GEOFENCE_OUTSIDE' ? (
                    <span className="mt-2 block text-xs font-semibold text-ink/65">
                      Head to {branch.name}{branch.address ? ` (${branch.address})` : ''} and try again once you’re there.
                    </span>
                  ) : (
                    <span className="mt-2 block text-xs font-semibold text-ink/65">
                      Tap the lock icon in your browser’s address bar → Site settings → Location → Allow. On iPhone:
                      Settings → Safari → Location → Allow.
                    </span>
                  )}
                </span>
              ) : (
                joinError.message
              )
            }
            onRetry={joinError.kind === 'location' ? () => void handleJoin() : undefined}
            retryLabel="Try again"
          />
        )
      ) : null}

      <div className="mt-6 hidden items-center gap-2 text-[10px] font-black uppercase tracking-[0.14em] text-ink/40 sm:flex">
        <Users className="size-3.5" aria-hidden />
        {branch.name}
        <span aria-hidden>·</span>
        <span className="inline-flex items-center gap-1">
          <Clock3 className="size-3" aria-hidden /> Live updates
        </span>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t-[3px] border-ink bg-paper sm:static sm:mt-5 sm:border-[3px] sm:bg-surface sm:shadow-brutal">
        <div className="mx-auto w-full max-w-3xl p-4">
          {needsAck ? (
            <label className="mb-2.5 flex min-h-12 cursor-pointer items-center gap-3 border-[3px] border-ink bg-surface px-3 py-2">
              <input
                type="checkbox"
                checked={ack}
                onChange={(event) => setAck(event.target.checked)}
                className="size-5 shrink-0 accent-ink"
              />
              <span className="text-[11px] font-bold leading-snug">{m.service.ackLabel}</span>
            </label>
          ) : null}

          <div className="grid gap-2 sm:grid-cols-2">
            {canJoin ? (
              <button
                type="button"
                onClick={() => void handleJoin()}
                disabled={joinBlocked || busy}
                className={buttonClasses({
                  variant: 'accent',
                  size: 'lg',
                  className: canBook ? '' : 'sm:col-span-2',
                })}
              >
                {phase !== 'idle' ? <Spinner /> : <Ticket className="size-5" aria-hidden />}
                {phase === 'locating'
                  ? 'Checking location…'
                  : phase === 'creating'
                    ? m.ticket.joining
                    : m.service.joinQueue}
              </button>
            ) : null}
            {canBook ? (
              <button
                type="button"
                onClick={() => setBookingOpen(true)}
                disabled={bookBlocked || busy}
                className={buttonClasses({
                  variant: canJoin ? 'dark' : 'accent',
                  size: 'lg',
                  className: canJoin ? '' : 'sm:col-span-2',
                })}
              >
                <CalendarDays className="size-5" aria-hidden />
                {m.service.bookSlot}
              </button>
            ) : null}
          </div>

          <p className={cn('mt-2 text-center text-[10px] font-bold uppercase tracking-wide', joinError?.kind === 'location' ? 'text-red' : 'text-ink/45')}>
            {helper}
          </p>
        </div>
      </div>

      <Dialog
        open={bookingOpen}
        onClose={() => setBookingOpen(false)}
        title={m.service.bookSlot}
        description={`${service.name} · ${branch.name}`}
        className="sm:max-w-lg"
      >
        <SlotPicker
          serviceId={service.id}
          showHeatmap={service.showHeatmap}
          acknowledged={ack}
          requireAck={needsAck}
          onAcknowledge={setAck}
          onBook={handleBook}
        />
      </Dialog>
    </PageShell>
  );
}

export default function ServicePage() {
  return (
    <Suspense fallback={<ServiceFallback />}>
      <ServiceScreen />
    </Suspense>
  );
}
