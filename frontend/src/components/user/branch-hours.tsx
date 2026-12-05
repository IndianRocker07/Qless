import type { BranchPublic, TimeRange } from '@qless/shared';
import { cn } from '@/lib/utils';
import { m } from '@/messages/en';

export function formatClock(hhmm: string) {
  const [rawHour, rawMinute] = hhmm.split(':');
  const hour = Number(rawHour ?? 0);
  const minute = Number(rawMinute ?? 0);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return hhmm;
  const period = hour >= 12 ? 'PM' : 'AM';
  const display = hour % 12 || 12;
  return `${display}:${String(minute).padStart(2, '0')} ${period}`;
}

export function todayHoursLabel(ranges: TimeRange[]) {
  if (ranges.length === 0) return 'Closed today';
  return ranges.map((range) => `${formatClock(range.start)} – ${formatClock(range.end)}`).join(', ');
}

function nowInTimezone(timezone: string) {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date());
    const hour = parts.find((part) => part.type === 'hour')?.value ?? '00';
    const minute = parts.find((part) => part.type === 'minute')?.value ?? '00';
    return `${hour === '24' ? '00' : hour}:${minute}`;
  } catch {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  }
}

/** Best-effort next opening from today's published hours. */
export function nextOpeningLabel(branch: Pick<BranchPublic, 'isOpenNow' | 'todayHours' | 'timezone'>) {
  if (branch.isOpenNow) return null;
  if (branch.todayHours.length === 0) return 'No hours listed for today. Check with the branch.';
  const current = nowInTimezone(branch.timezone);
  const upcoming = branch.todayHours.find((range) => range.start > current);
  if (upcoming) return `Opens today at ${formatClock(upcoming.start)}.`;
  const first = branch.todayHours[0];
  return first ? `Closed for today. Usual opening: ${formatClock(first.start)} tomorrow.` : 'Closed for today.';
}

export function BranchOpenChip({ isOpenNow, className }: { isOpenNow: boolean; className?: string }) {
  return (
    <span className={cn('brutal-chip', isOpenNow ? 'bg-lime' : 'bg-ink text-surface', className)}>
      <span aria-hidden className={cn('size-1.5 rounded-full', isOpenNow ? 'bg-ink' : 'bg-surface')} />
      {isOpenNow ? m.branch.openNow : m.branch.closedNow}
    </span>
  );
}
