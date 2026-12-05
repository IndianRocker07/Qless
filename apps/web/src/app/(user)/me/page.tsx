"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, LogOut, UserRound, Ticket as TicketIcon, History } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  firstName,
  formatDayLabel,
  formatMinutes,
  formatSlotWindow,
  initials,
  maskPhone,
} from "@/lib/format";
import type { TicketView } from "@/lib/types";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/common/states";
import { StatusPill } from "@/components/common/status-pill";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

const ACTIVE = new Set(["booked", "waiting", "called", "skipped"]);

function TicketRow({ view, past = false }: { view: TicketView; past?: boolean }) {
  const { ticket, service, position, etaMinutes, slot } = view;
  return (
    <Link
      href={`/t/${ticket.id}`}
      className={cn(
        "group flex items-center justify-between gap-3 rounded-2xl border bg-paper px-4 py-3.5 transition-all",
        past
          ? "border-line/70 hover:border-line"
          : "border-line shadow-soft hover:-translate-y-0.5 hover:border-coral/30 hover:shadow-lift"
      )}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-display text-lg font-semibold tabular-nums text-ink">
            {ticket.token}
          </span>
          <StatusPill status={ticket.status} />
        </div>
        <p className="mt-0.5 truncate text-sm text-muted">{service.name}</p>
        <p className="mt-0.5 text-xs text-muted">
          {ticket.status === "waiting" && position
            ? `#${position} in line · ${formatMinutes(etaMinutes)}`
            : ticket.status === "called"
              ? `Go to ${view.counterName ?? "the counter"}`
              : ticket.status === "booked" && slot
                ? `${formatDayLabel(slot.start)} · ${formatSlotWindow(slot.start, slot.end)}`
                : ticket.status === "skipped"
                  ? "Tap to rejoin if the grace timer is still on"
                  : `Ended ${formatDayLabel(ticket.createdAt)}`}
        </p>
      </div>
      <ArrowRight className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}

export default function MyTicketsPage() {
  const { session, ready, logout } = useAuth();
  const ticketsQuery = useQuery({
    queryKey: ["myTickets", session?.phone],
    queryFn: () => api.getMyTickets(session!.phone),
    enabled: !!session,
    refetchInterval: 5000,
  });

  if (!ready) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-28 w-full rounded-3xl" />
        <Skeleton className="h-20 w-full rounded-2xl" />
        <Skeleton className="h-20 w-full rounded-2xl" />
      </div>
    );
  }

  if (!session) {
    return (
      <Card className="p-6 text-center">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-coral-soft text-coral-deep">
          <UserRound className="h-6 w-6" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-semibold text-ink">Your tickets, in one place</h1>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted">
          Sign in to see active tickets and your history across branches.
        </p>
        <Link
          href={`/login?next=${encodeURIComponent("/me")}`}
          className="mt-5 inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-coral px-5 text-sm font-semibold text-white shadow-soft hover:bg-coral-deep"
        >
          Sign in
          <ArrowRight className="h-4 w-4" />
        </Link>
      </Card>
    );
  }

  const tickets = ticketsQuery.data ?? [];
  const active = tickets.filter((view) => ACTIVE.has(view.ticket.status));
  const past = tickets.filter((view) => !ACTIVE.has(view.ticket.status));

  return (
    <div className="space-y-5">
      <section className="animate-rise rounded-3xl border border-line bg-paper p-5 shadow-soft">
        <div className="flex items-center gap-4">
          <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-coral-soft font-display text-xl font-semibold text-coral-deep">
            {initials(session.name)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted">Signed in</p>
            <h1 className="truncate font-display text-2xl font-semibold leading-tight text-ink">
              {session.name}
            </h1>
            <p className="text-sm text-muted">+91 {session.phone}</p>
          </div>
          <Button variant="ghost" size="icon" onClick={logout} aria-label="Sign out">
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
        <div className="mt-4 flex items-center gap-2 border-t border-line/70 pt-3 text-xs text-muted">
          <Badge variant="outline">{active.length} active</Badge>
          <Badge variant="outline">{past.length} past</Badge>
          <span className="ml-auto inline-flex items-center gap-1">
            <UserRound className="h-3 w-3" />
            {maskPhone(session.phone)}
          </span>
        </div>
      </section>

      <section>
        <div className="mb-2.5 flex items-center gap-2">
          <TicketIcon className="h-4 w-4 text-coral" />
          <h2 className="font-display text-lg font-semibold text-ink">Active tickets</h2>
        </div>
        {ticketsQuery.isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-20 w-full rounded-2xl" />
            <Skeleton className="h-20 w-full rounded-2xl" />
          </div>
        ) : active.length === 0 ? (
          <EmptyState
            icon={TicketIcon}
            title="No active tickets"
            description="Join a queue or book a slot and it will show up here, live."
            action={{ label: "Open demo branch", href: "/b/demo" }}
          />
        ) : (
          <div className="space-y-2.5">
            {active.map((view) => (
              <TicketRow key={view.ticket.id} view={view} />
            ))}
          </div>
        )}
      </section>

      {past.length > 0 && (
        <section>
          <div className="mb-2.5 flex items-center gap-2">
            <History className="h-4 w-4 text-muted" />
            <h2 className="font-display text-lg font-semibold text-ink">History</h2>
          </div>
          <div className="space-y-2">
            {past.map((view) => (
              <TicketRow key={view.ticket.id} view={view} past />
            ))}
          </div>
        </section>
      )}

      <p className="pb-4 text-center text-xs text-muted">
        {firstName(session.name)}, your tickets sync live across open tabs.
      </p>
    </div>
  );
}
