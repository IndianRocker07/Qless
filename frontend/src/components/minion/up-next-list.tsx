'use client';

import { ArrowRight } from 'lucide-react';
import type { StaffTicket } from '@qless/shared';
import { Button } from '@/components/ui/button';
import { minutesLabel } from '@/lib/format';
import { m } from '@/messages/en';
import { waitingMinutes } from './utils';

export function UpNextList({
  items,
  canCallOutOfOrder,
  pending,
  online,
  onCall,
}: {
  items: StaffTicket[];
  canCallOutOfOrder: boolean;
  pending: boolean;
  online: boolean;
  onCall: (ticketId: string) => void;
}) {
  return (
    <section aria-label={m.minion.upNext}>
      <div className="mb-2 flex items-end justify-between gap-2">
        <h2 className="brutal-h2 text-lg">{m.minion.upNext}</h2>
        <span className="brutal-chip bg-surface">{items.length}</span>
      </div>
      {items.length === 0 ? (
        <p className="border-[3px] border-dashed border-ink/40 bg-surface px-4 py-5 text-center text-sm font-bold uppercase tracking-wide text-ink/45">
          {m.minion.noQueue}
        </p>
      ) : (
        <ul className="space-y-2">
          {items.map((ticket, index) => {
            const wait = waitingMinutes(ticket.queueEnteredAt);
            return (
              <li key={ticket.id} className="flex items-center gap-3 border-[3px] border-ink bg-surface p-2.5 shadow-brutal-sm">
                <span className="grid w-8 shrink-0 place-items-center border-r-[3px] border-ink pr-2 font-mono text-[11px] font-black text-ink/40">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span className="token-type w-[5.5rem] shrink-0 border-[3px] border-ink bg-paper px-1.5 py-1 text-center text-lg font-black leading-none">
                  {ticket.tokenLabel}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-black uppercase leading-tight">{ticket.name}</p>
                  <p className="truncate text-[11px] font-bold uppercase tracking-wide text-ink/45">
                    {ticket.serviceName}
                    {wait !== null ? ` · ${minutesLabel(wait)}` : ''}
                  </p>
                </div>
                {canCallOutOfOrder ? (
                  <Button
                    size="sm"
                    variant="dark"
                    disabled={pending || !online}
                    onClick={() => onCall(ticket.id)}
                    className="min-h-12 shrink-0 px-3"
                    aria-label={`${m.minion.callNow}: ${ticket.tokenLabel}`}
                  >
                    <span className="hidden sm:inline">{m.minion.callNow}</span>
                    <ArrowRight className="size-4 sm:hidden" aria-hidden />
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
