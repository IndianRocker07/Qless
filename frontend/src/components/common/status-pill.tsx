import {
  AlertTriangle,
  Ban,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Clock3,
  TimerOff,
  UserX,
} from 'lucide-react';
import type { TicketStatus } from '@qless/shared';
import { cn } from '@/lib/utils';

const config: Record<TicketStatus, { label: string; className: string; Icon: typeof Clock3 }> = {
  booked: { label: 'Booked', className: 'bg-cyan', Icon: CalendarClock },
  waiting: { label: 'Waiting', className: 'bg-yellow', Icon: Clock3 },
  called: { label: 'Called', className: 'bg-orange animate-pulse-hard', Icon: BellRing },
  served: { label: 'Served', className: 'bg-lime', Icon: CheckCircle2 },
  skipped: { label: 'Skipped', className: 'bg-pink', Icon: AlertTriangle },
  no_show: { label: 'No-show', className: 'bg-ink text-surface', Icon: UserX },
  cancelled: { label: 'Cancelled', className: 'bg-surface', Icon: Ban },
  expired: { label: 'Expired', className: 'bg-surface', Icon: TimerOff },
};

export function StatusPill({ status, className }: { status: TicketStatus; className?: string }) {
  const { label, className: tone, Icon } = config[status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 border-[3px] border-ink px-2.5 py-1 text-[11px] font-black uppercase leading-none tracking-[0.08em]',
        tone,
        className,
      )}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden />
      {label}
    </span>
  );
}

const serviceTones: Record<string, { label: string; className: string }> = {
  open: { label: 'Open', className: 'bg-lime' },
  paused: { label: 'Paused', className: 'bg-yellow' },
  closed: { label: 'Closed', className: 'bg-surface text-ink/60' },
};

export function ServiceStatusPill({ status, className }: { status: string; className?: string }) {
  const tone = serviceTones[status] ?? serviceTones.closed!;
  return (
    <span className={cn('brutal-chip', tone.className, className)}>
      <span className="size-1.5 rounded-full bg-ink" aria-hidden />
      {tone.label}
    </span>
  );
}

const counterTones: Record<string, { label: string; className: string }> = {
  open: { label: 'Open', className: 'bg-lime' },
  paused: { label: 'Paused', className: 'bg-yellow' },
  closed: { label: 'Closed', className: 'bg-surface text-ink/60' },
};

export function CounterStatusPill({ status, className }: { status: string; className?: string }) {
  const tone = counterTones[status] ?? {
    label: status.replaceAll('_', ' '),
    className: counterTones.closed!.className,
  };
  return (
    <span className={cn('brutal-chip', tone.className, className)}>
      <span className="size-1.5 rounded-full bg-ink" aria-hidden />
      {tone.label}
    </span>
  );
}
