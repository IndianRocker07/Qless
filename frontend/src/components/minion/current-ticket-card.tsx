'use client';

import { UserX } from 'lucide-react';
import type { StaffTicket } from '@qless/shared';
import { Badge } from '@/components/ui/badge';
import { formatTime, minutesLabel } from '@/lib/format';
import { m } from '@/messages/en';
import { waitingMinutes } from './utils';

export function CurrentTicketCard({ ticket }: { ticket: StaffTicket | null }) {
  if (!ticket) {
    return (
      <div className="brutal-card-flat flex items-center gap-3 bg-surface px-4 py-5">
        <div className="grid size-12 shrink-0 place-items-center border-[3px] border-ink bg-paper">
          <UserX className="size-6" aria-hidden />
        </div>
        <div className="min-w-0">
          <p className="brutal-label">{m.minion.current}</p>
          <p className="truncate text-lg font-black uppercase leading-tight">{m.minion.noCurrent}</p>
        </div>
      </div>
    );
  }

  const wait = waitingMinutes(ticket.queueEnteredAt);
  const booked = ticket.slotWindow ?? (ticket.source === 'booking' ? true : null);

  return (
    <article className="brutal-card overflow-hidden" aria-label={`${m.minion.current}: ${ticket.tokenLabel}`}>
      <div className="flex items-center justify-between gap-3 border-b-[3px] border-ink bg-ink px-4 py-2 text-surface">
        <span className="text-[10px] font-black uppercase tracking-[0.28em]">{m.minion.current}</span>
        <span className="truncate text-[10px] font-bold uppercase tracking-wide text-surface/60">{ticket.serviceName}</span>
      </div>
      <div className="grid sm:grid-cols-[auto_1fr]">
        <div className="flex flex-col items-center justify-center border-b-[3px] border-ink bg-yellow px-5 py-4 sm:border-b-0 sm:border-r-[3px]">
          <p className="token-type max-w-full break-all text-center text-[clamp(4rem,20vw,6rem)] font-black leading-none">{ticket.tokenLabel}</p>
          <p className="mt-1 text-[10px] font-black uppercase tracking-[0.22em] text-ink/50">Token</p>
        </div>
        <div className="min-w-0 p-4">
          <p className="truncate text-xl font-black uppercase leading-tight">{ticket.name}</p>
          <p className="mt-0.5 truncate text-xs font-bold uppercase tracking-wide text-ink/50">{ticket.serviceName}</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {wait !== null ? <Badge tone="ink">Waiting {minutesLabel(wait)}</Badge> : null}
            {ticket.skipCount > 0 ? <Badge tone="red">Skipped ×{ticket.skipCount}</Badge> : null}
            {ticket.geoVerified === false ? <Badge tone="pink">{m.minion.locationUnverified}</Badge> : null}
            {ticket.docsAcknowledged ? <Badge tone="lime">{m.minion.docsOk}</Badge> : null}
            {ticket.slotWindow ? <Badge tone="cyan">{`Booked ${formatTime(ticket.slotWindow.startsAt)}`}</Badge> : null}
            {!ticket.slotWindow && booked ? <Badge tone="cyan">Booked</Badge> : null}
          </div>
          {ticket.phoneLast4 ? (
            <p className="mt-2 text-[11px] font-bold uppercase tracking-wide text-ink/40">Phone ···· {ticket.phoneLast4}</p>
          ) : null}
        </div>
      </div>
    </article>
  );
}
