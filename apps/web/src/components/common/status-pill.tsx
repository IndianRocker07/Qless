import { Badge } from "@/components/ui/badge";
import type { TicketStatus } from "@/lib/types";
import {
  BellRing,
  CalendarCheck,
  CheckCircle2,
  Hourglass,
  BellOff,
  XCircle,
  Clock3,
} from "lucide-react";

const MAP: Record<
  TicketStatus,
  { label: string; variant: "blue" | "amber" | "teal" | "orange" | "green" | "default"; Icon: typeof Hourglass }
> = {
  booked: { label: "Booked", variant: "teal", Icon: CalendarCheck },
  waiting: { label: "In line", variant: "blue", Icon: Hourglass },
  called: { label: "Your turn", variant: "amber", Icon: BellRing },
  skipped: { label: "Missed call", variant: "orange", Icon: BellOff },
  served: { label: "Served", variant: "green", Icon: CheckCircle2 },
  cancelled: { label: "Cancelled", variant: "default", Icon: XCircle },
  expired: { label: "Expired", variant: "default", Icon: Clock3 },
  no_show: { label: "No-show", variant: "default", Icon: XCircle },
};

export function StatusPill({ status, className }: { status: TicketStatus; className?: string }) {
  const meta = MAP[status];
  return (
    <Badge variant={meta.variant} className={className}>
      <meta.Icon className={status === "called" ? "h-3.5 w-3.5" : "h-3.5 w-3.5"} />
      {meta.label}
    </Badge>
  );
}
