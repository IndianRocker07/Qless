import { CalendarCheck2, MapPin, MapPinOff } from 'lucide-react';
import { isTerminalStatus, type TicketView } from '@qless/shared';
import { StatusPill } from '@/components/common/status-pill';
import { m } from '@/messages/en';

export function TicketHero({ ticket }: { ticket: TicketView }) {
  const firstName = ticket.name.trim().split(/\s+/)[0] || 'there';
  const hasRequirements = ticket.requirements.length > 0;
  const live = !isTerminalStatus(ticket.status);

  return (
    <section className="relative mb-4" aria-labelledby="ticket-token">
      <span aria-hidden className="absolute inset-0 translate-x-1.5 translate-y-1.5 border-[3px] border-ink bg-yellow" />
      <div className="relative border-[3px] border-ink bg-surface">
        <div className="flex items-center justify-between gap-3 border-b-[3px] border-ink bg-ink px-4 py-2.5 text-surface">
          <span className="text-[10px] font-black uppercase tracking-[0.2em]">{m.ticket.yourToken}</span>
          {live ? (
            <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.12em] text-lime">
              <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-lime" />
              Live ticket
            </span>
          ) : (
            <span className="text-[10px] font-black uppercase tracking-[0.12em] text-surface/45">Closed</span>
          )}
        </div>
        <div className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-black uppercase tracking-[0.16em] text-ink/50">
              {m.ticket.hi.replace('{name}', firstName)}
            </p>
            <StatusPill status={ticket.status} />
          </div>
          <h1 id="ticket-token" className="mt-2">
            <span className="relative inline-block">
              <span aria-hidden className="absolute inset-x-0 bottom-1 h-5 bg-yellow" />
              <span className="token-type relative block text-[64px] font-black leading-none sm:text-7xl">{ticket.tokenLabel}</span>
            </span>
          </h1>
          <div className="mt-4 border-t-[2px] border-dashed border-ink/20 pt-3">
            <p className="text-base font-black uppercase leading-tight tracking-tight">{ticket.service.name}</p>
            <p className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-ink/55">
              <MapPin className="size-3.5 shrink-0" aria-hidden />
              {ticket.branch.name}
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {ticket.counter ? (
                <span className="brutal-chip bg-cyan">
                  <MapPin className="size-3" aria-hidden />
                  {ticket.counter.name}
                </span>
              ) : null}
              {ticket.geoVerified === false ? (
                <span className="brutal-chip bg-pink">
                  <MapPinOff className="size-3" aria-hidden />
                  {m.ticket.locationUnverified}
                </span>
              ) : null}
              {hasRequirements ? (
                <span className="brutal-chip bg-yellow">
                  <CalendarCheck2 className="size-3" aria-hidden />
                  {m.ticket.docsNeeded}
                </span>
              ) : null}
              {ticket.checkedInAt ? (
                <span className="brutal-chip bg-cyan">
                  <CalendarCheck2 className="size-3" aria-hidden />
                  {m.ticket.checkedIn}
                </span>
              ) : null}
              {ticket.source === 'booking' ? <span className="brutal-chip bg-surface">Booked</span> : null}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
