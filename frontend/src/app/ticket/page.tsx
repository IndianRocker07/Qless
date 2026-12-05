'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  isTerminalStatus,
  TicketView as TicketViewSchema,
  type LocationInput,
  type TicketStatus,
  type TicketView,
} from '@qless/shared';
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Clock3,
  MapPin,
  Megaphone,
  RotateCcw,
  TimerOff,
  UserX,
  Volume2,
} from 'lucide-react';
import { AppHeader, PageShell } from '@/components/common/page-shell';
import { Countdown } from '@/components/common/countdown';
import { ErrorState } from '@/components/common/states';
import { RequireAuth } from '@/components/common/require-auth';
import { Dialog } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner, buttonClasses } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { CalledAlert } from '@/components/user/called-alert';
import { NotificationPrompt } from '@/components/user/notification-prompt';
import { PositionMeter } from '@/components/user/position-meter';
import { TicketHero } from '@/components/user/ticket-hero';
import { api } from '@/lib/api';
import { isDemo } from '@/lib/env';
import { errorCode, errorDetails, errorMessage } from '@/lib/errors';
import { formatDay, formatRange, formatTime, minutesLabel } from '@/lib/format';
import { getLocation } from '@/lib/geo';
import { queryKeys } from '@/lib/queryKeys';
import { useBranchRealtime, useTicketRealtime } from '@/lib/realtime';
import { routes } from '@/lib/routes';
import { playChime } from '@/lib/speech';
import { useParam } from '@/lib/useParam';
import { cn } from '@/lib/utils';
import { m } from '@/messages/en';

function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

function vibrate() {
  try {
    navigator.vibrate?.([300, 100, 300]);
  } catch {
    /* vibration is best effort */
  }
}

function TicketPageFallback() {
  return (
    <PageShell
      header={
        <AppHeader
          backHref={routes.me}
          backLabel="My tickets"
          right={<span className="brutal-chip bg-yellow">Ticket</span>}
        />
      }
    >
      <div className="mb-4 border-[3px] border-ink bg-surface">
        <div className="border-b-[3px] border-ink bg-ink px-4 py-2.5">
          <Skeleton className="h-3 w-24 bg-surface/20" />
        </div>
        <div className="p-5">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="mt-3 h-16 w-48" />
          <Skeleton className="mt-4 h-4 w-2/3" />
          <Skeleton className="mt-2 h-3 w-1/2" />
        </div>
      </div>
      <div className="space-y-3">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    </PageShell>
  );
}

function TerminalCard({ ticket }: { ticket: TicketView }) {
  if (
    ticket.status !== 'served' &&
    ticket.status !== 'no_show' &&
    ticket.status !== 'cancelled' &&
    ticket.status !== 'expired'
  ) {
    return null;
  }

  const config = {
    served: { title: m.ticket.servedTitle, body: m.ticket.servedBody, tone: 'bg-lime', Icon: CheckCircle2 },
    no_show: { title: m.ticket.noShowTitle, body: m.ticket.noShowBody, tone: 'bg-surface', Icon: UserX },
    cancelled: { title: m.ticket.cancelledTitle, body: m.ticket.cancelledBody, tone: 'bg-surface', Icon: Ban },
    expired: { title: m.ticket.expiredTitle, body: m.ticket.expiredBody, tone: 'bg-surface', Icon: TimerOff },
  } as const;

  const { title, body, tone, Icon } = config[ticket.status];

  return (
    <section aria-labelledby="outcome-title" className={cn('border-[3px] border-ink p-5 shadow-brutal', tone)}>
      <div className="grid size-14 place-items-center border-[3px] border-ink bg-surface shadow-brutal-sm">
        <Icon className="size-7" aria-hidden />
      </div>
      <h2 id="outcome-title" className="brutal-h2 mt-4 text-2xl">
        {title}
      </h2>
      <p className="mt-2 max-w-md text-sm font-semibold leading-relaxed text-ink/65">{body}</p>
      <p className="mt-3 font-mono text-[11px] font-bold uppercase tracking-wide text-ink/45">
        {ticket.tokenLabel} · {ticket.service.name}
      </p>
      <div className="mt-5 grid gap-2 sm:grid-cols-2">
        <Link href={routes.branch(ticket.branch.slug)} className={buttonClasses({ variant: 'accent', className: 'w-full' })}>
          {m.ticket.backToBranch} <ArrowRight className="size-4" />
        </Link>
        <Link href={routes.me} className={buttonClasses({ variant: 'surface', className: 'w-full' })}>
          {m.nav.myTickets}
        </Link>
      </div>
    </section>
  );
}

function TicketScreen({ id }: { id: string }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const now = useNow();

  const [alertOpen, setAlertOpen] = useState(false);
  const [deferOpen, setDeferOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [checkInError, setCheckInError] = useState<string | null>(null);
  const previousStatus = useRef<TicketStatus | null>(null);

  const ticketQuery = useQuery({
    queryKey: queryKeys.ticket(id),
    queryFn: () => api.getTicket({ params: { id } }),
  });

  const ticket = ticketQuery.data;

  const invalidate = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.ticket(id) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.myTickets('active') });
    void queryClient.invalidateQueries({ queryKey: queryKeys.myTickets('recent') });
  }, [id, queryClient]);

  useTicketRealtime(id, invalidate);
  useBranchRealtime(ticket?.branch.id, invalidate, Boolean(ticket));

  const dismissAlert = useCallback(() => setAlertOpen(false), []);
  const closeDefer = useCallback(() => setDeferOpen(false), []);
  const closeCancel = useCallback(() => setCancelOpen(false), []);

  useEffect(() => {
    if (!ticket) return;
    const previous = previousStatus.current;
    previousStatus.current = ticket.status;
    if (ticket.status === 'called') {
      if (previous !== 'called') {
        setAlertOpen(true);
        playChime();
        vibrate();
      }
    } else {
      setAlertOpen(false);
      // A missed call under the "push back" policy puts the ticket straight back in line.
      if (previous === 'called' && ticket.status === 'waiting') {
        toast({
          title: 'You were moved back in line',
          description: 'We called you but didn’t see you. Your token stays the same.',
          tone: 'default',
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticket]);

  function storeTicket(next: TicketView) {
    queryClient.setQueryData(queryKeys.ticket(id), next);
    void queryClient.invalidateQueries({ queryKey: queryKeys.myTickets('active') });
    void queryClient.invalidateQueries({ queryKey: queryKeys.myTickets('recent') });
  }

  function applyConflict(err: unknown) {
    if (errorCode(err) !== 'VERSION_CONFLICT') return false;
    const parsed = TicketViewSchema.safeParse(errorDetails(err).current);
    if (parsed.success) queryClient.setQueryData(queryKeys.ticket(id), parsed.data);
    void queryClient.invalidateQueries({ queryKey: queryKeys.myTickets('active') });
    toast({ title: 'We refreshed it for you', description: errorMessage(err), tone: 'default' });
    return true;
  }

  const cancelTicket = useMutation({
    mutationFn: async () => {
      if (!ticket) throw new Error('Ticket not loaded');
      return api.cancelTicket({ params: { id }, body: { expectedVersion: ticket.version } });
    },
    onSuccess: (next) => {
      storeTicket(next);
      setCancelOpen(false);
      toast({ title: m.ticket.cancelledTitle, description: m.ticket.cancelledBody, tone: 'success' });
    },
    onError: (err) => {
      if (applyConflict(err)) {
        setCancelOpen(false);
        return;
      }
      toast({ title: 'Couldn’t leave the queue', description: errorMessage(err), tone: 'error' });
    },
  });

  const deferTicket = useMutation({
    mutationFn: async () => {
      if (!ticket) throw new Error('Ticket not loaded');
      const positions = ticket.defer.positions;
      const next = await api.deferTicket({ params: { id }, body: { expectedVersion: ticket.version } });
      return { next, positions };
    },
    onSuccess: ({ next, positions }) => {
      storeTicket(next);
      setDeferOpen(false);
      toast({
        title: m.ticket.pushedBack.replace('{n}', String(positions)),
        description: 'Your place and ETA have been updated.',
        tone: 'success',
      });
    },
    onError: (err) => {
      if (applyConflict(err)) {
        setDeferOpen(false);
        return;
      }
      toast({ title: 'Couldn’t push you back', description: errorMessage(err), tone: 'error' });
    },
  });

  const checkIn = useMutation({
    mutationFn: (location: LocationInput) => api.checkInTicket({ params: { id }, body: { location } }),
    onSuccess: (next) => {
      storeTicket(next);
      setCheckInError(null);
      toast({ title: m.ticket.checkedIn, description: 'You’re now in the booked line.', tone: 'success' });
    },
    onError: (err) => {
      if (applyConflict(err)) return;
      const message = errorMessage(err);
      setCheckInError(message);
      toast({ title: 'Couldn’t check you in', description: message, tone: 'error' });
    },
  });

  const rejoin = useMutation({
    mutationFn: () => api.rejoinTicket({ params: { id } }),
    onSuccess: (next) => {
      storeTicket(next);
      toast({ title: 'You’re back in line', description: 'We’ll call you again soon.', tone: 'success' });
    },
    onError: (err) => {
      toast({ title: 'Couldn’t rejoin', description: errorMessage(err), tone: 'error' });
    },
  });

  async function handleCheckIn() {
    setCheckInError(null);
    if (isDemo) {
      checkIn.mutate({ unavailable: true, reason: 'unsupported' });
      return;
    }
    setLocating(true);
    try {
      const location = await getLocation();
      setLocating(false);
      checkIn.mutate(location);
    } catch {
      setLocating(false);
      setCheckInError('We couldn’t get your location. Turn on location access and try again.');
    }
  }

  function replayCall() {
    setAlertOpen(true);
    playChime();
    vibrate();
  }

  if (ticketQuery.isPending) return <TicketPageFallback />;

  if (ticketQuery.isError || !ticket) {
    const notFound = errorCode(ticketQuery.error) === 'NOT_FOUND';
    return (
      <PageShell
        header={<AppHeader backHref={routes.me} backLabel="My tickets" right={<span className="brutal-chip bg-yellow">Ticket</span>} />}
      >
        <ErrorState
          title={notFound ? 'Ticket not found' : 'Couldn’t load your ticket'}
          description={
            notFound
              ? 'Check the link again, or open My tickets to find your active place.'
              : errorMessage(ticketQuery.error)
          }
          onRetry={notFound ? undefined : () => void ticketQuery.refetch()}
          href={routes.me}
          hrefLabel={m.nav.myTickets}
        />
      </PageShell>
    );
  }

  const terminal = isTerminalStatus(ticket.status);
  const showAlertsPrompt = !terminal && ticket.status !== 'called';
  const slot = ticket.slotWindow;
  const opensAt = slot ? new Date(slot.checkInOpensAt).getTime() : null;
  const closesAt = slot ? new Date(slot.checkInClosesAt).getTime() : null;
  const beforeCheckIn = opensAt !== null && now < opensAt;
  const afterCheckIn = closesAt !== null && now > closesAt;
  const insideCheckIn = opensAt !== null && closesAt !== null && now >= opensAt && now <= closesAt;
  const canCheckIn = ticket.allowedActions.includes('check_in');
  const canCancel = ticket.allowedActions.includes('cancel');
  const canDefer = ticket.allowedActions.includes('defer');
  const canRejoin = ticket.allowedActions.includes('rejoin');
  const graceEndsAt = ticket.skip?.graceEndsAt ?? null;
  const graceEnded = graceEndsAt !== null && now >= new Date(graceEndsAt).getTime();
  const deferUnavailable = !ticket.defer.enabled || ticket.defer.remaining <= 0;
  const checkInPending = locating || checkIn.isPending;

  const header = (
    <AppHeader
      backHref={routes.branch(ticket.branch.slug)}
      backLabel="Branch"
      right={
        <Link href={routes.me} className={buttonClasses({ variant: 'ghost', size: 'sm' })}>
          {m.nav.myTickets}
        </Link>
      }
    />
  );

  return (
    <PageShell header={header}>
      <TicketHero ticket={ticket} />

      {ticket.announcement ? (
        <aside
          aria-label={m.branch.announcement}
          className="mb-4 flex items-start gap-3 border-[3px] border-ink bg-yellow px-4 py-3 shadow-brutal-sm"
        >
          <Megaphone className="mt-0.5 size-4 shrink-0" aria-hidden />
          <div>
            <p className="text-[9px] font-black uppercase tracking-[0.18em] text-ink/55">{m.branch.announcement}</p>
            <p className="mt-0.5 text-sm font-bold leading-snug">{ticket.announcement.message}</p>
          </div>
        </aside>
      ) : null}

      {showAlertsPrompt ? <NotificationPrompt /> : null}

      {ticket.status === 'booked' ? (
        <section aria-labelledby="booking-title" className="brutal-card overflow-hidden">
          <div className="flex items-center justify-between border-b-[3px] border-ink bg-cyan px-4 py-2.5">
            <h2 id="booking-title" className="text-[10px] font-black uppercase tracking-[0.18em]">
              {m.ticket.bookedFor}
            </h2>
            <CalendarClock className="size-4" aria-hidden />
          </div>
          <div className="p-5">
            {slot ? (
              <>
                <p className="font-display text-2xl font-black uppercase leading-none tracking-tight">
                  {formatDay(slot.startsAt)}
                </p>
                <p className="token-type mt-1 text-2xl font-black">{formatRange(slot.startsAt, slot.endsAt)}</p>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <div className="border-[3px] border-ink bg-surface p-3">
                    <p className="brutal-label">Check-in opens</p>
                    <p className="mt-1 text-base font-black">{formatTime(slot.checkInOpensAt)}</p>
                    {beforeCheckIn ? (
                      <p className="mt-1 text-[10px] font-bold uppercase tracking-wide text-ink/50">
                        in <Countdown to={slot.checkInOpensAt} />
                      </p>
                    ) : null}
                  </div>
                  <div className="border-[3px] border-ink bg-surface p-3">
                    <p className="brutal-label">Check-in closes</p>
                    <p className="mt-1 text-base font-black">{formatTime(slot.checkInClosesAt)}</p>
                    {insideCheckIn ? (
                      <p className="mt-1 text-[10px] font-bold uppercase tracking-wide text-ink/50">
                        in <Countdown to={slot.checkInClosesAt} />
                      </p>
                    ) : null}
                  </div>
                </div>

                {insideCheckIn && canCheckIn ? (
                  <div className="mt-3 flex items-center justify-between gap-2 border-[3px] border-ink bg-yellow px-3 py-2.5">
                    <p className="text-[10px] font-black uppercase tracking-[0.1em]">Your window is open</p>
                    <p className="text-[10px] font-black uppercase tracking-[0.1em]">
                      <Countdown to={slot.checkInClosesAt} /> left
                    </p>
                  </div>
                ) : null}
              </>
            ) : (
              <p className="text-sm font-semibold text-ink/65">Your booking window will appear here.</p>
            )}

            {canCheckIn && (!slot || insideCheckIn) ? (
              <>
                <button
                  type="button"
                  onClick={() => void handleCheckIn()}
                  disabled={checkInPending}
                  className={buttonClasses({ variant: 'accent', size: 'lg', className: 'mt-4 w-full' })}
                >
                  {checkInPending ? <Spinner /> : <MapPin className="size-5" aria-hidden />}
                  {checkInPending ? m.service.checkingLocation : m.ticket.checkIn}
                </button>
                <p className="mt-2 text-center text-[10px] font-bold uppercase tracking-wide text-ink/45">
                  We’ll confirm your location when you check in.
                </p>
              </>
            ) : null}

            {beforeCheckIn ? (
              <div className="mt-3 flex items-start gap-2 border-[3px] border-ink bg-surface px-3 py-2.5">
                <Clock3 className="mt-0.5 size-4 shrink-0" aria-hidden />
                <p className="text-xs font-bold leading-snug">
                  {m.ticket.checkInOpens.replace('{time}', slot ? formatTime(slot.checkInOpensAt) : '')} — come back
                  then; the button unlocks automatically.
                </p>
              </div>
            ) : null}

            {afterCheckIn ? (
              <div className="mt-3 flex items-start gap-2 border-[3px] border-ink bg-pink px-3 py-2.5">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                <p className="text-xs font-bold leading-snug">
                  The check-in window closed at {slot ? formatTime(slot.checkInClosesAt) : ''}. Ask the counter if
                  you’ve just arrived.
                </p>
              </div>
            ) : null}

            {checkInError ? (
              <ErrorState
                className="mt-3"
                title="Couldn’t check you in"
                description={checkInError}
                onRetry={() => void handleCheckIn()}
                retryLabel="Try again"
              />
            ) : null}

            {canCancel ? (
              <button
                type="button"
                onClick={() => setCancelOpen(true)}
                className={buttonClasses({ variant: 'surface', className: 'mt-2 w-full text-red' })}
              >
                {m.ticket.leaveQueue}
              </button>
            ) : null}
          </div>
        </section>
      ) : null}

      {ticket.status === 'waiting' ? (
        <section aria-labelledby="waiting-title" className="brutal-card overflow-hidden">
          <div className="flex items-center justify-between border-b-[3px] border-ink bg-ink px-4 py-2.5 text-surface">
            <h2 id="waiting-title" className="text-[10px] font-black uppercase tracking-[0.18em]">
              Your place
            </h2>
            <span className="inline-flex items-center gap-1.5 text-[9px] font-black uppercase tracking-[0.12em] text-lime">
              <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-lime" />
              {m.ticket.liveUpdating}
            </span>
          </div>
          <div className="p-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex items-end gap-3">
                <p className="token-type text-[64px] font-black leading-[0.8]">#{ticket.position ?? '—'}</p>
                <div className="pb-1">
                  <p className="brutal-label">{m.ticket.position}</p>
                  <p className="mt-1 text-xs font-bold">
                    {ticket.peopleAhead ?? '—'} {ticket.peopleAhead === 1 ? 'person ahead' : m.ticket.peopleAhead}
                  </p>
                </div>
              </div>
              <div className="border-[3px] border-ink bg-yellow px-3 py-2">
                <p className="brutal-label">{m.ticket.eta}</p>
                <p className="mt-0.5 text-lg font-black">{minutesLabel(ticket.etaMinutes)}</p>
              </div>
            </div>

            <PositionMeter className="mt-5" position={ticket.position} peopleAhead={ticket.peopleAhead} />

            <div className="mt-4 grid grid-cols-2 gap-2">
              <div className="border-[3px] border-ink bg-surface p-3">
                <p className="brutal-label">{m.ticket.nowServing}</p>
                <p className="token-type mt-1 truncate text-lg font-black">
                  {ticket.nowServing.length > 0 ? ticket.nowServing.join(' · ') : '—'}
                </p>
              </div>
              <div className="border-[3px] border-ink bg-surface p-3">
                <p className="brutal-label">Joined</p>
                <p className="mt-1 text-sm font-black">{formatTime(ticket.joinedAt)}</p>
              </div>
            </div>

            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {canDefer ? (
                <button
                  type="button"
                  disabled={deferUnavailable}
                  onClick={() => setDeferOpen(true)}
                  className={buttonClasses({ variant: 'dark', className: 'w-full' })}
                >
                  <RotateCcw className="size-4" aria-hidden />
                  {m.ticket.pushMeBack}
                </button>
              ) : null}
              {canCancel ? (
                <button
                  type="button"
                  onClick={() => setCancelOpen(true)}
                  className={buttonClasses({ variant: 'surface', className: 'w-full text-red' })}
                >
                  {m.ticket.leaveQueue}
                </button>
              ) : null}
            </div>

            {canDefer ? (
              <p className="mt-2 text-[10px] font-bold uppercase tracking-wide text-ink/45">
                {deferUnavailable
                  ? 'No push-backs left on this ticket.'
                  : `Moves you back ${ticket.defer.positions} places · ${ticket.defer.remaining} left`}
              </p>
            ) : null}
          </div>
        </section>
      ) : null}

      {ticket.status === 'called' ? (
        <section aria-labelledby="called-card-title" className="brutal-card overflow-hidden bg-yellow">
          <div className="flex items-center justify-between border-b-[3px] border-ink bg-orange px-4 py-2.5">
            <h2 id="called-card-title" className="inline-flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.18em]">
              <BellRing className="size-4" aria-hidden />
              {m.ticket.calledTitle}
            </h2>
            <span className="text-[9px] font-black uppercase tracking-[0.14em]">Live call</span>
          </div>
          <div className="p-5">
            <p className="brutal-label">Your token</p>
            <p className="token-type mt-1 text-5xl font-black leading-none">{ticket.tokenLabel}</p>
            <div className="mt-4 border-[3px] border-ink bg-ink px-4 py-3 text-surface">
              <p className="text-[9px] font-black uppercase tracking-[0.18em] text-surface/55">Go to</p>
              <p className="mt-0.5 font-display text-2xl font-black uppercase text-yellow">
                {ticket.counter?.name ?? 'the counter'}
              </p>
            </div>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <button type="button" onClick={replayCall} className={buttonClasses({ variant: 'dark', className: 'w-full' })}>
                <Volume2 className="size-4" aria-hidden />
                Play alert again
              </button>
              <button type="button" onClick={dismissAlert} className={buttonClasses({ variant: 'surface', className: 'w-full' })}>
                I’m on my way
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {ticket.status === 'skipped' ? (
        <section aria-labelledby="skipped-title" className="brutal-card overflow-hidden">
          <div className="flex items-center justify-between border-b-[3px] border-ink bg-pink px-4 py-2.5">
            <h2 id="skipped-title" className="inline-flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.18em]">
              <AlertTriangle className="size-4" aria-hidden />
              {m.ticket.skippedTitle}
            </h2>
            <Clock3 className="size-4" aria-hidden />
          </div>
          <div className="p-5">
            <p className="max-w-md text-sm font-semibold leading-relaxed text-ink/70">
              You were called but we didn’t see you. Tap “I’m here” before the timer runs out to jump back in line.
            </p>
            {graceEndsAt ? (
              <div className={cn('mt-4 border-[3px] border-ink px-4 py-3 text-center', graceEnded ? 'bg-surface' : 'bg-yellow')}>
                <p className="brutal-label">{graceEnded ? 'Grace window' : 'Time left to rejoin'}</p>
                {graceEnded ? (
                  <p className="mt-1 text-lg font-black uppercase text-red">{m.ticket.expiredTitle}</p>
                ) : (
                  <Countdown to={graceEndsAt} className="mt-1 block text-4xl" />
                )}
              </div>
            ) : null}
            {graceEnded ? (
              <p className="mt-3 border-[3px] border-ink bg-surface px-3 py-2.5 text-xs font-bold leading-snug">
                The grace window has closed. This ticket will be marked as a no-show. Ask the counter if you’re
                still at the branch.
              </p>
            ) : (
              <p className="mt-3 text-xs font-semibold text-ink/55">
                You’ll be placed after the next few people — your token stays the same.
              </p>
            )}
            <button
              type="button"
              disabled={rejoin.isPending || graceEnded || !canRejoin}
              onClick={() => rejoin.mutate()}
              className={buttonClasses({ variant: 'accent', size: 'lg', className: 'mt-4 w-full' })}
            >
              {rejoin.isPending ? <Spinner /> : <ArrowRight className="size-5" aria-hidden />}
              {rejoin.isPending ? 'Rejoining…' : m.ticket.imHere}
            </button>
            {!canRejoin ? (
              <p className="mt-2 text-center text-[10px] font-bold uppercase tracking-wide text-ink/45">
                Rejoining isn’t available for this ticket.
              </p>
            ) : null}
            {canCancel ? (
              <button
                type="button"
                onClick={() => setCancelOpen(true)}
                className={buttonClasses({ variant: 'surface', className: 'mt-2 w-full text-red' })}
              >
                {m.ticket.leaveQueue}
              </button>
            ) : null}
          </div>
        </section>
      ) : null}

      {terminal ? <TerminalCard ticket={ticket} /> : null}

      {!terminal ? (
        <p className="mt-5 flex items-center justify-center gap-2 text-[9px] font-black uppercase tracking-[0.18em] text-ink/40">
          <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-lime" />
          Updates automatically · no refresh needed
        </p>
      ) : null}

      <CalledAlert
        open={alertOpen && ticket.status === 'called'}
        token={ticket.tokenLabel}
        counterName={ticket.counter?.name ?? null}
        serviceName={ticket.service.name}
        onDismiss={dismissAlert}
      />

      <Dialog
        open={deferOpen}
        onClose={closeDefer}
        title={m.ticket.pushMeBack}
        description={`You’ll move back ${ticket.defer.positions} places. ${ticket.defer.remaining} push-back${ticket.defer.remaining === 1 ? '' : 's'} left.`}
        tone="yellow"
        footer={
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={closeDefer} className={buttonClasses({ variant: 'surface' })}>
              {m.common.cancel}
            </button>
            <button
              type="button"
              disabled={deferTicket.isPending}
              onClick={() => deferTicket.mutate()}
              className={buttonClasses({ variant: 'dark' })}
            >
              {deferTicket.isPending ? <Spinner /> : null}
              {m.common.confirm}
            </button>
          </div>
        }
      >
        <div className="grid grid-cols-2 gap-2">
          <div className="border-[3px] border-ink bg-surface p-3">
            <p className="brutal-label">Now</p>
            <p className="token-type mt-1 text-2xl font-black">#{ticket.position ?? '—'}</p>
          </div>
          <div className="border-[3px] border-ink bg-surface p-3">
            <p className="brutal-label">After</p>
            <p className="token-type mt-1 text-2xl font-black">
              #{ticket.position === null ? '—' : ticket.position + ticket.defer.positions}
            </p>
          </div>
        </div>
        <p className="mt-3 text-xs font-semibold leading-snug text-ink/60">
          Your new place and ETA update automatically. The branch keeps your token.
        </p>
      </Dialog>

      <Dialog
        open={cancelOpen}
        onClose={closeCancel}
        title={m.ticket.leaveQueue}
        description={m.ticket.leaveConfirm}
        tone="pink"
        footer={
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={closeCancel} className={buttonClasses({ variant: 'surface' })}>
              {m.common.cancel}
            </button>
            <button
              type="button"
              disabled={cancelTicket.isPending}
              onClick={() => cancelTicket.mutate()}
              className={buttonClasses({ variant: 'danger' })}
            >
              {cancelTicket.isPending ? <Spinner /> : null}
              {m.ticket.leaveQueue}
            </button>
          </div>
        }
      >
        <p className="text-sm font-semibold leading-snug text-ink/70">
          If you leave, your place is freed immediately for the next person. You can rejoin later if the queue is
          open, but you’ll start from the back.
        </p>
      </Dialog>
    </PageShell>
  );
}

function TicketGate() {
  const id = useParam('id');

  if (!id) {
    return (
      <PageShell
        header={<AppHeader backHref={routes.me} backLabel="My tickets" right={<span className="brutal-chip bg-yellow">Ticket</span>} />}
      >
        <ErrorState
          title="Ticket link is incomplete"
          description="Check the link from your SMS, or open My tickets to find your place."
          href={routes.me}
          hrefLabel={m.nav.myTickets}
        />
      </PageShell>
    );
  }

  return (
    <RequireAuth>
      <TicketScreen id={id} />
    </RequireAuth>
  );
}

export default function TicketPage() {
  return (
    <Suspense fallback={<TicketPageFallback />}>
      <TicketGate />
    </Suspense>
  );
}
