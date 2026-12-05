'use client';

import { useEffect, useState } from 'react';
import { Search, UserCheck } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { minutesLabel } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { Button, Spinner } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { StatusPill } from '@/components/common/status-pill';
import { m } from '@/messages/en';
import { waitingMinutes } from './utils';

export function CheckInSearch({
  pending,
  online,
  onCheckIn,
}: {
  pending: boolean;
  online: boolean;
  onCheckIn: (ticketId: string) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [query, setQuery] = useState('');

  useEffect(() => {
    const id = window.setTimeout(() => setQuery(value.trim()), 350);
    return () => window.clearTimeout(id);
  }, [value]);

  const search = useQuery({
    queryKey: ['minion', 'search', query] as const,
    queryFn: () => api.searchTickets({ query: { q: query } }),
    enabled: open && query.length >= 2,
    retry: false,
    staleTime: 5_000,
  });

  const items = search.data?.items ?? [];

  if (!open) {
    return (
      <Button variant="surface" className="w-full" onClick={() => setOpen(true)}>
        <Search className="size-4" aria-hidden />
        {m.minion.search}
      </Button>
    );
  }

  return (
    <section className="brutal-card-flat bg-surface p-4" aria-label={m.minion.search}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <Label htmlFor="minion-checkin-search" className="mb-0">
          {m.minion.search}
        </Label>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="border-b-2 border-ink text-[10px] font-black uppercase tracking-wide hover:bg-yellow"
        >
          {m.common.close}
        </button>
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink/40" aria-hidden />
        <Input
          id="minion-checkin-search"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={m.minion.searchPlaceholder}
          autoComplete="off"
          className="pl-9"
          inputMode="text"
          aria-describedby="minion-checkin-hint"
        />
      </div>
      <p id="minion-checkin-hint" className="mt-1.5 text-[11px] font-medium text-ink/50">
        Search by full token or the last 4 digits of the phone.
      </p>

      {query.length < 2 ? (
        <p className="mt-3 text-xs font-bold uppercase tracking-wide text-ink/40">Type at least 2 characters.</p>
      ) : search.isFetching ? (
        <p className="mt-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-ink/45">
          <Spinner className="size-3.5" /> Searching…
        </p>
      ) : search.isError ? (
        <p className="mt-3 text-xs font-bold text-red-600">{errorMessage(search.error)}</p>
      ) : items.length === 0 ? (
        <p className="mt-3 border-[3px] border-dashed border-ink/40 px-3 py-3 text-center text-xs font-bold uppercase tracking-wide text-ink/45">
          No matching bookings.
        </p>
      ) : (
        <ul className="mt-3 space-y-2" aria-live="polite">
          {items.map((ticket) => {
            const wait = waitingMinutes(ticket.queueEnteredAt);
            return (
              <li key={ticket.id} className="flex items-center gap-2 border-[3px] border-ink bg-paper p-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="token-type text-base font-black leading-none">{ticket.tokenLabel}</span>
                    <StatusPill status={ticket.status} className="px-1.5 py-0.5 text-[9px]" />
                  </div>
                  <p className="mt-1 truncate text-xs font-black uppercase leading-tight">{ticket.name}</p>
                  <p className="truncate text-[10px] font-bold uppercase tracking-wide text-ink/45">
                    {ticket.serviceName}
                    {wait !== null ? ` · waited ${minutesLabel(wait)}` : ''}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="accent"
                  disabled={pending || !online}
                  onClick={() => {
                    void onCheckIn(ticket.id).then((ok) => {
                      if (ok) setValue('');
                    });
                  }}
                  className="min-h-12 shrink-0"
                >
                  <UserCheck className="size-4" aria-hidden />
                  <span className="hidden sm:inline">{m.minion.checkIn}</span>
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      {items.length > 0 ? (
        <div className="mt-2 flex justify-end">
          <Badge tone="neutral">{items.length} result{items.length === 1 ? '' : 's'}</Badge>
        </div>
      ) : null}
    </section>
  );
}
