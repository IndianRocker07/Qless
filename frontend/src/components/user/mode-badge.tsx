import { CalendarClock, Footprints, Layers } from 'lucide-react';
import type { ServiceMode } from '@qless/shared';
import { cn } from '@/lib/utils';

const config = {
  walk_in: { label: 'Walk-in', Icon: Footprints },
  slots: { label: 'Book a slot', Icon: CalendarClock },
  hybrid: { label: 'Walk-in + slots', Icon: Layers },
} satisfies Record<ServiceMode, { label: string; Icon: typeof Footprints }>;

export function modeLabel(mode: ServiceMode) {
  return config[mode].label;
}

export function ModeBadge({ mode, className }: { mode: ServiceMode; className?: string }) {
  const { label, Icon } = config[mode];
  return (
    <span className={cn('brutal-chip', className)}>
      <Icon className="size-3 shrink-0" aria-hidden />
      {label}
    </span>
  );
}
