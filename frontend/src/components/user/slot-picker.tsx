'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CalendarDays, Check, RefreshCw } from 'lucide-react';
import type { SlotWindowPublic } from '@qless/shared';
import { api } from '@/lib/api';
import { errorCode, errorDetails, errorMessage } from '@/lib/errors';
import { addDaysIso, formatRange, todayIsoLocal } from '@/lib/format';
import { queryKeys } from '@/lib/queryKeys';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';
import { Spinner, buttonClasses } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { m } from '@/messages/en';
import { HeatmapGrid } from './heatmap-grid';

export type BookingOutcome = 'ok' | 'redirected';

const WEEKDAY_FMT = new Intl.DateTimeFormat('en-IN', { weekday: 'short', timeZone: 'Asia/Kolkata' });
const DAY_FMT = new Intl.DateTimeFormat('en-IN', { day: 'numeric', timeZone: 'Asia/Kolkata' });
const MONTH_FMT = new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'Asia/Kolkata' });

function dateChip(date: string) {
  const parsed = new Date(`${date}T12:00:00+05:30`);
  return {
    weekday: WEEKDAY_FMT.format(parsed),
    day: DAY_FMT.format(parsed),
    month: MONTH_FMT.format(parsed),
  };
}

function windowBadge(window: SlotWindowPublic) {
  if (window.status === 'past') return m.service.past;
  if (window.status === 'closed') return m.service.closed;
  if (window.status === 'blocked') return 'Blocked';
  if (window.status === 'full' || window.remaining <= 0) return m.service.full;
  const left = m.service.remaining.replace('{n}', String(window.remaining));
  const nowMs = Date.now();
  const inProgress = new Date(window.startsAt).getTime() <= nowMs && nowMs < new Date(window.endsAt).getTime();
  return inProgress ? `${m.service.now} · ${left}` : left;
}

export function SlotPicker({
  serviceId,
  showHeatmap,
  acknowledged,
  requireAck,
  onAcknowledge,
  onBook,
}: {
  serviceId: string;
  showHeatmap: boolean;
  acknowledged: boolean;
  requireAck: boolean;
  onAcknowledge: (value: boolean) => void;
  onBook: (windowId: string) => Promise<BookingOutcome>;
}) {
  const [selectedDate, setSelectedDate] = useState(() => todayIsoLocal());
  const [selectedWindowId, setSelectedWindowId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeTicketId, setActiveTicketId] = useState<string | null>(null);

  const dates = useMemo(() => {
    const start = todayIsoLocal();
    return Array.from({ length: 7 }, (_, index) => addDaysIso(start, index));
  }, []);

  const slotsQuery = useQuery({
    queryKey: queryKeys.serviceSlots(serviceId, selectedDate),
    queryFn: () => api.getPublicSlots({ params: { serviceId }, query: { date: selectedDate } }),
  });

  const heatmapQuery = useQuery({
    queryKey: queryKeys.heatmap(serviceId),
    queryFn: () => api.getPublicHeatmap({ params: { serviceId } }),
    enabled: showHeatmap,
    retry: false,
  });

  const booking = useMutation({
    mutationFn: (windowId: string) => onBook(windowId),
    onSuccess: () => {
      // The parent navigates on success.
    },
    onError: (err) => {
      const code = errorCode(err);
      const details = errorDetails(err);
      if (code === 'ACTIVE_TICKET_EXISTS' && typeof details.ticketId === 'string') {
        setActiveTicketId(details.ticketId);
        return;
      }
      setError(errorMessage(err));
      if (code === 'SLOT_FULL' || code === 'SLOT_NOT_BOOKABLE') {
        setSelectedWindowId(null);
        void slotsQuery.refetch();
      }
    },
  });

  useEffect(() => {
    setSelectedWindowId(null);
    setError(null);
    setActiveTicketId(null);
  }, [selectedDate]);

  useEffect(() => {
    if (!selectedWindowId) return;
    const selected = slotsQuery.data?.windows.find((item) => item.id === selectedWindowId);
    if (selected && (selected.status !== 'open' || selected.remaining <= 0)) setSelectedWindowId(null);
  }, [slotsQuery.data, selectedWindowId]);

  const windows = slotsQuery.data?.windows ?? [];
  const canConfirm = Boolean(selectedWindowId) && !booking.isPending && (!requireAck || acknowledged);
  const selectedWindow = windows.find((item) => item.id === selectedWindowId) ?? null;

  return (
    <div className="space-y-5">
      <div>
        <p className="brutal-label mb-2">{m.service.pickDate}</p>
        <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {dates.map((date, index) => {
            const chip = dateChip(date);
            const selected = date === selectedDate;
            return (
              <button
                key={date}
                type="button"
                aria-pressed={selected}
                aria-label={`${index === 0 ? 'Today, ' : ''}${chip.weekday} ${chip.day} ${chip.month}`}
                onClick={() => setSelectedDate(date)}
                className={cn(
                  'flex min-h-16 w-[64px] shrink-0 flex-col items-center justify-center gap-0.5 border-[3px] border-ink px-1 py-1.5 text-center transition-transform',
                  selected ? 'bg-yellow shadow-brutal-sm' : 'bg-surface hover:-translate-y-0.5',
                )}
              >
                <span className="text-[9px] font-black uppercase tracking-[0.08em] text-ink/60">
                  {index === 0 ? 'Today' : chip.weekday}
                </span>
                <span className="token-type text-xl font-black leading-none">{chip.day}</span>
                <span className="text-[8px] font-black uppercase tracking-wide text-ink/45">{chip.month}</span>
              </button>
            );
          })}
        </div>
      </div>

      {showHeatmap && !heatmapQuery.isError ? (
        <div>
          <div className="mb-2 flex items-end justify-between gap-2">
            <div>
              <p className="brutal-label">{m.service.heatmap}</p>
              <p className="mt-0.5 text-[10px] font-medium text-ink/50">{m.service.heatmapHint}</p>
            </div>
          </div>
          {heatmapQuery.isPending ? (
            <Skeleton className="h-[126px] w-full" />
          ) : heatmapQuery.data ? (
            <HeatmapGrid heatmap={heatmapQuery.data} selectedDate={selectedDate} />
          ) : null}
        </div>
      ) : null}

      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="brutal-label">{m.service.pickWindow}</p>
          <button
            type="button"
            aria-label="Refresh available windows"
            onClick={() => void slotsQuery.refetch()}
            className="inline-flex min-h-8 items-center gap-1 border-[2px] border-ink bg-surface px-2 py-1 text-[9px] font-black uppercase tracking-wide hover:bg-yellow disabled:opacity-40"
            disabled={slotsQuery.isFetching}
          >
            <RefreshCw className={cn('size-3', slotsQuery.isFetching && 'animate-spin')} />
            Refresh
          </button>
        </div>

        {slotsQuery.isPending ? (
          <div className="space-y-2">
            {[0, 1, 2].map((row) => (
              <Skeleton key={row} className="h-14 w-full" />
            ))}
          </div>
        ) : slotsQuery.isError ? (
          <div role="alert" className="border-[3px] border-ink bg-pink p-3">
            <p className="text-sm font-black uppercase">Couldn’t load windows</p>
            <p className="mt-1 text-xs font-semibold text-ink/70">{errorMessage(slotsQuery.error)}</p>
            <button
              type="button"
              onClick={() => void slotsQuery.refetch()}
              className={buttonClasses({ variant: 'surface', size: 'sm', className: 'mt-2' })}
            >
              {m.common.retry}
            </button>
          </div>
        ) : windows.length === 0 ? (
          <div className="flex items-center gap-3 border-[3px] border-ink bg-surface px-4 py-4">
            <CalendarDays className="size-5 shrink-0" aria-hidden />
            <p className="text-sm font-bold">{m.service.noSlots}</p>
          </div>
        ) : (
          <div className="space-y-2">
            {windows.map((window) => {
              // The server decides bookability (status); an in-progress window can still be open.
              const disabled = window.status !== 'open' || window.remaining <= 0;
              const selected = window.id === selectedWindowId;
              return (
                <button
                  key={window.id}
                  type="button"
                  disabled={disabled}
                  aria-pressed={selected}
                  onClick={() => {
                    setSelectedWindowId(window.id);
                    setError(null);
                    setActiveTicketId(null);
                  }}
                  className={cn(
                    'flex min-h-14 w-full items-center justify-between gap-3 border-[3px] border-ink px-3.5 py-2.5 text-left transition-transform',
                    selected ? 'bg-yellow shadow-brutal-sm' : 'bg-surface',
                    disabled ? 'cursor-not-allowed opacity-45' : 'hover:-translate-y-0.5',
                  )}
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-black uppercase tracking-tight">
                      {formatRange(window.startsAt, window.endsAt)}
                    </span>
                    <span className="mt-0.5 block text-[10px] font-bold uppercase tracking-wide text-ink/45">
                      {window.capacity} seats
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span
                      className={cn(
                        'brutal-chip',
                        window.status === 'open' && window.remaining > 0 ? 'bg-lime' : 'bg-surface text-ink/55',
                      )}
                    >
                      {selected ? <Check className="size-3" aria-hidden /> : null}
                      {windowBadge(window)}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {activeTicketId ? (
        <div className="border-[3px] border-ink bg-yellow p-3 shadow-brutal-sm" role="alert">
          <p className="text-sm font-black uppercase">You’re already in line</p>
          <p className="mt-1 text-xs font-semibold text-ink/70">
            One active ticket per branch. View it, or come back after it’s done.
          </p>
          <Link
            href={routes.ticket(activeTicketId)}
            className={buttonClasses({ variant: 'dark', size: 'sm', className: 'mt-2 w-full' })}
          >
            View my ticket
          </Link>
        </div>
      ) : null}

      {error ? (
        <div role="alert" className="border-[3px] border-ink bg-pink p-3">
          <p className="text-sm font-black uppercase">Couldn’t book that slot</p>
          <p className="mt-1 text-xs font-semibold text-ink/75">{error}</p>
        </div>
      ) : null}

      {requireAck ? (
        <label className="flex min-h-12 cursor-pointer items-start gap-3 border-[3px] border-ink bg-surface p-3">
          <input
            type="checkbox"
            checked={acknowledged}
            onChange={(event) => onAcknowledge(event.target.checked)}
            className="mt-0.5 size-5 shrink-0 accent-ink"
          />
          <span className="text-xs font-bold leading-snug">{m.service.ackLabel}</span>
        </label>
      ) : null}

      <div>
        <button
          type="button"
          disabled={!canConfirm}
          onClick={() => {
            if (!selectedWindowId) return;
            setError(null);
            setActiveTicketId(null);
            booking.mutate(selectedWindowId);
          }}
          className={buttonClasses({ variant: 'accent', size: 'lg', className: 'w-full' })}
        >
          {booking.isPending ? <Spinner /> : null}
          {booking.isPending ? 'Booking…' : m.service.confirmBooking}
        </button>
        {!selectedWindowId ? (
          <p className="mt-2 text-center text-[10px] font-bold uppercase tracking-wide text-ink/45">
            Pick a window to continue
          </p>
        ) : requireAck && !acknowledged ? (
          <p className="mt-2 text-center text-[10px] font-bold uppercase tracking-wide text-ink/55">
            Tick the documents box to continue
          </p>
        ) : selectedWindow ? (
          <p className="mt-2 text-center text-[10px] font-bold uppercase tracking-wide text-ink/45">
            {formatRange(selectedWindow.startsAt, selectedWindow.endsAt)} · check in when your window opens
          </p>
        ) : null}
      </div>
    </div>
  );
}
