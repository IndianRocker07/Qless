import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import type { TicketView } from '@qless/shared';
import { StatusPill } from '@/components/common/status-pill';
import { formatDateShort, formatDay, formatRange, formatTime, minutesLabel } from '@/lib/format';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';

function metaLine(ticket: TicketView) {
  switch (ticket.status) {
    case 'booked':
      return ticket.slotWindow
        ? `${formatDay(ticket.slotWindow.startsAt)} · ${formatRange(ticket.slotWindow.startsAt, ticket.slotWindow.endsAt)}`
        : 'Booked slot';
    case 'waiting': {
      const place = ticket.position !== null ? `#${ticket.position} in line` : 'In line';
      return ticket.etaMinutes !== null ? `${place} · ${minutesLabel(ticket.etaMinutes)}` : place;
    }
    case 'called':
      return ticket.counter ? `Go to ${ticket.counter.name}` : 'Go to the counter';
    case 'skipped':
      return ticket.skip?.graceEndsAt ? `Rejoin by ${formatTime(ticket.skip.graceEndsAt)}` : 'Tap to rejoin';
    case 'served':
      return `Completed · ${formatDateShort(ticket.calledAt ?? ticket.joinedAt)}`;
    case 'no_show':
      return 'Marked as not present';
    case 'cancelled':
      return 'You left this queue';
    case 'expired':
      return 'This ticket expired';
  }
}

export function TicketRow({ ticket }: { ticket: TicketView }) {
  const accent = ticket.status === 'called' ? 'bg-orange' : 'bg-yellow';

  return (
    <Link
      href={routes.ticket(ticket.id)}
      aria-label={`${ticket.service.name} at ${ticket.branch.name} — ${ticket.status}`}
      className="brutal-card-hover group grid grid-cols-[4.75rem_1fr] overflow-hidden"
    >
      <div className={cn('flex flex-col items-center justify-center gap-1 border-r-[3px] border-ink px-2 py-3', accent)}>
        <span className="token-type block max-w-full break-all text-center text-xl font-black leading-none">
          {ticket.tokenLabel}
        </span>
        <span className="text-[8px] font-black uppercase tracking-[0.16em] text-ink/50">token</span>
      </div>
      <div className="min-w-0 p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-black uppercase leading-tight tracking-tight">{ticket.service.name}</h3>
            <p className="mt-0.5 truncate text-[11px] font-semibold text-ink/50">{ticket.branch.name}</p>
          </div>
          <StatusPill status={ticket.status} className="shrink-0" />
        </div>
        <div className="mt-2.5 flex items-center justify-between gap-2 border-t-[2px] border-dashed border-ink/15 pt-2">
          <p className="min-w-0 truncate text-[11px] font-black uppercase tracking-wide text-ink/65">{metaLine(ticket)}</p>
          <ChevronRight className="size-4 shrink-0 text-ink/30 transition-transform group-hover:translate-x-0.5 group-hover:text-ink" aria-hidden />
        </div>
      </div>
    </Link>
  );
}
