"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Loader2,
  MoreVertical,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Search,
  SkipForward,
  UserCheck,
  Users,
  XCircle,
  BriefcaseBusiness,
  ShieldCheck,
} from "lucide-react";
import { api } from "@/lib/api";
import { ApiError } from "@/lib/errors";
import {
  DEMO_MINION_NAME,
  DEMO_MINION_PHONE,
  useAuth,
} from "@/lib/auth";
import { formatMinutes, timeAgo } from "@/lib/format";
import type { TicketView } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";

function UpNextRow({ view }: { view: TicketView }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line/60 px-4 py-3 last:border-0">
      <div className="flex min-w-0 items-center gap-3">
        <span className="w-16 shrink-0 font-display text-lg font-semibold tabular-nums text-ink">
          {view.ticket.token}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-ink">{view.ticket.userName}</p>
          <p className="truncate text-xs text-muted">
            {view.service.name}
            {view.ticket.lane === "booked" ? " · booked" : ""}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span className="text-xs text-muted">{formatMinutes(view.etaMinutes)}</span>
        <span className="h-2 w-2 rounded-full bg-blue/60" />
      </div>
    </div>
  );
}

export default function ConsolePage() {
  const { counterId } = useParams<{ counterId: string }>();
  const router = useRouter();
  const { session, ready, isMinion, login } = useAuth();

  const consoleQuery = useQuery({
    queryKey: ["console", counterId, session?.phone],
    queryFn: () => api.getConsole(counterId, session!.phone),
    enabled: !!session && isMinion,
    refetchInterval: 4000,
  });
  const queryClient = useQueryClient();

  const [busy, setBusy] = React.useState<string | null>(null);
  const [serviceFilter, setServiceFilter] = React.useState<string | null>(null);
  const [skipOpen, setSkipOpen] = React.useState(false);
  const [transferOpen, setTransferOpen] = React.useState(false);
  const [checkInOpen, setCheckInOpen] = React.useState(false);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");

  React.useEffect(() => {
    if (ready && !session) {
      router.replace(
        `/login?next=${encodeURIComponent(`/minion/counter/${counterId}`)}&role=staff`
      );
    }
  }, [ready, session, router, counterId]);

  const data = consoleQuery.data;

  React.useEffect(() => {
    if (!data || data.counter.status !== "open") return;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> };
    };
    let sentinel: { release: () => Promise<void> } | null = null;
    const request = async () => {
      try {
        sentinel = (await nav.wakeLock?.request("screen")) ?? null;
      } catch {
        // Wake lock is best-effort.
      }
    };
    void request();
    const onVisible = () => {
      if (document.visibilityState === "visible") void request();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      void sentinel?.release();
    };
  }, [data?.counter.status]);

  async function refresh() {
    await queryClient.invalidateQueries();
  }

  function handleError(err: unknown) {
    if (err instanceof ApiError) {
      if (err.code === "STALE") {
        toast("The queue moved — refreshing.");
        void refresh();
        return;
      }
      toast.error(err.message);
      return;
    }
    toast.error("Something went wrong.");
  }

  async function next() {
    if (!data || !session) return;
    setBusy("next");
    const upcoming =
      data.upNext.find((view) => !serviceFilter || view.service.id === serviceFilter)?.ticket
        .token ?? null;
    try {
      const called = await api.callNext(
        data.counter.id,
        session.phone,
        data.current?.ticket.id ?? null,
        serviceFilter
      );
      if (called && upcoming) toast.success(`Called ${upcoming}`);
      else if (!called) toast("No one left in that queue.");
      await refresh();
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(null);
    }
  }

  async function skip() {
    if (!data || !session) return;
    setBusy("skip");
    try {
      await api.skip(data.counter.id, session.phone);
      toast.success(
        `Skipped ${data.current?.ticket.token ?? "the current ticket"}. They can tap “I’m here” to rejoin.`
      );
      setSkipOpen(false);
      await refresh();
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(null);
    }
  }

  async function recall() {
    if (!data || !session) return;
    setBusy("recall");
    try {
      await api.recall(data.counter.id, session.phone);
      toast.success(`Recalled ${data.current?.ticket.token}.`);
      await refresh();
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(null);
    }
  }

  async function transfer(targetServiceId: string) {
    if (!data || !session) return;
    setBusy("transfer");
    try {
      const name = await api.transfer(data.counter.id, session.phone, targetServiceId);
      toast.success(`Moved to ${name}. Their place is kept.`);
      setTransferOpen(false);
      await refresh();
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(null);
    }
  }

  async function checkIn(event: React.FormEvent) {
    event.preventDefault();
    if (!search.trim()) return;
    setBusy("checkin");
    try {
      await api.checkInBooking(search);
      toast.success("Booking checked in — they're now in the booked lane.");
      setCheckInOpen(false);
      setSearch("");
      await refresh();
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(null);
    }
  }

  async function setStatus(status: "open" | "paused" | "closed") {
    if (!data || !session) return;
    setBusy("status");
    try {
      await api.setCounterStatus(data.counter.id, session.phone, status);
      setMenuOpen(false);
      if (status === "closed") {
        toast("Counter closed.");
        router.push("/minion");
      } else {
        toast(status === "paused" ? "Counter paused." : "Counter resumed.");
        await refresh();
      }
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(null);
    }
  }

  if (!ready || !session) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-10 w-40" />
        <Skeleton className="h-56 w-full rounded-3xl" />
        <Skeleton className="h-40 w-full rounded-3xl" />
      </div>
    );
  }

  if (!isMinion) {
    return (
      <Card className="mx-auto max-w-md p-6 text-center">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-amber-soft text-amber">
          <BriefcaseBusiness className="h-6 w-6" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-semibold text-ink">
          Minion access only
        </h1>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted">
          This console is for phone numbers added by a branch admin. Use the seeded minion account
          for the demo.
        </p>
        <Button
          className="mt-5 w-full"
          onClick={() => login(DEMO_MINION_PHONE, DEMO_MINION_NAME)}
        >
          <ShieldCheck className="h-4 w-4" />
          Use demo minion · Suresh
        </Button>
      </Card>
    );
  }

  if (consoleQuery.isLoading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-10 w-40" />
        <Skeleton className="h-56 w-full rounded-3xl" />
        <Skeleton className="h-40 w-full rounded-3xl" />
      </div>
    );
  }

  if (consoleQuery.isError || !data) {
    const notFound =
      consoleQuery.error instanceof ApiError && consoleQuery.error.code === "NOT_FOUND";
    return (
      <Card className="p-6 text-center">
        <h1 className="font-display text-2xl font-semibold text-ink">
          {notFound ? "Counter not found" : "Couldn't open the console"}
        </h1>
        <p className="mx-auto mt-2 max-w-sm text-sm text-muted">
          {notFound
            ? "This counter may have been removed by the admin."
            : consoleQuery.error instanceof ApiError
              ? consoleQuery.error.message
              : "Check your connection and try again."}
        </p>
        <Link
          href="/minion"
          className="mt-5 inline-flex h-11 items-center justify-center rounded-xl bg-coral px-5 text-sm font-semibold text-white"
        >
          Back to counters
        </Link>
      </Card>
    );
  }

  const { counter, current, upNext, services, permissions } = data;
  const upcoming = upNext.find((view) => !serviceFilter || view.service.id === serviceFilter) ?? null;
  const isOpen = counter.status === "open";
  const transferTargets = services.filter(
    (entry) => entry.service.id !== current?.service.id
  );
  const nextDisabled = !isOpen || busy !== null || (!current && upNext.length === 0);

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <Link
            href="/minion"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All counters
          </Link>
          <h1 className="mt-1 font-display text-2xl font-semibold leading-tight text-ink">
            {counter.name}
          </h1>
          <p className="text-xs text-muted">{data.branch.name}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge
            variant={
              counter.status === "open" ? "green" : counter.status === "paused" ? "amber" : "default"
            }
          >
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                counter.status === "open"
                  ? "bg-green"
                  : counter.status === "paused"
                    ? "bg-amber"
                    : "bg-grey"
              )}
            />
            {counter.status === "open" ? "Open" : counter.status === "paused" ? "Paused" : "Closed"}
          </Badge>
          <Button
            variant="secondary"
            size="icon"
            onClick={() => setMenuOpen(true)}
            aria-label="Counter menu"
          >
            <MoreVertical className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {services.map(({ service, waiting }) => (
          <span
            key={service.id}
            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-paper px-3 py-1.5 text-[11px] font-semibold text-muted"
          >
            <span className="max-w-40 truncate">{service.name}</span>
            <span className="rounded-full bg-cream px-1.5 py-0.5 text-ink">{waiting}</span>
          </span>
        ))}

        {permissions.canChooseService && services.length > 1 && (
          <div className="relative ml-auto">
            <select
              value={serviceFilter ?? "all"}
              onChange={(event) =>
                setServiceFilter(event.target.value === "all" ? null : event.target.value)
              }
              className="h-9 appearance-none rounded-xl border border-line bg-paper pl-3 pr-8 text-xs font-semibold text-ink focus:border-coral/50 focus:outline-none focus:ring-2 focus:ring-coral/20"
              aria-label="Next from service"
            >
              <option value="all">Next from: all</option>
              {services.map(({ service, waiting }) => (
                <option key={service.id} value={service.id}>
                  {service.name} ({waiting})
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
          </div>
        )}
      </div>

      {!isOpen && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber/25 bg-amber-soft px-4 py-3 text-sm text-amber">
          <span className="inline-flex items-center gap-2">
            <PauseCircle className="h-4 w-4" />
            {counter.status === "paused"
              ? "This counter is paused. Resume to call the next person."
              : "This counter is closed."}
          </span>
          {counter.status === "paused" && (
            <Button size="sm" onClick={() => setStatus("open")} disabled={busy !== null}>
              Resume
            </Button>
          )}
        </div>
      )}

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-line/70 bg-cream/60 px-5 py-3">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2 w-2">
              {isOpen && (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green/60" />
              )}
              <span
                className={cn(
                  "relative inline-flex h-2 w-2 rounded-full",
                  isOpen ? "bg-green" : "bg-grey"
                )}
              />
            </span>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted">
              {current ? "Now serving" : "Counter idle"}
            </p>
          </div>
          {current && (
            <div className="flex items-center gap-1.5">
              {current.ticket.lane === "booked" && <Badge variant="teal">Booked</Badge>}
              <span className="inline-flex items-center gap-1 text-[11px] text-muted">
                <Clock3 className="h-3.5 w-3.5" />
                {(() => {
                  const ago = timeAgo(current.ticket.calledAt ?? current.ticket.createdAt);
                  return ago === "just now" ? "called just now" : `called ${ago} ago`;
                })()}
              </span>
            </div>
          )}
        </div>

        <div className="px-5 py-5">
          {current ? (
            <>
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="font-display text-7xl font-semibold leading-none tracking-tight tabular-nums text-ink sm:text-8xl">
                    {current.ticket.token}
                  </p>
                  <p className="mt-2 text-lg font-semibold text-ink">{current.ticket.userName}</p>
                  <p className="text-sm text-muted">{current.service.name}</p>
                </div>
                <div className="flex flex-col items-end gap-1.5 text-right">
                  <Badge variant="blue">
                    <Clock3 className="h-3.5 w-3.5" />
                    waiting {timeAgo(current.ticket.createdAt)}
                  </Badge>
                  {current.service.requireAck && (
                    <Badge variant="green">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Docs acknowledged
                    </Badge>
                  )}
                  {current.service.geofenceOnJoin && (
                    <Badge variant="outline">Location checked</Badge>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="py-4 text-center">
              <p className="font-display text-2xl font-semibold text-ink">No one at the counter</p>
              <p className="mt-1 text-sm text-muted">
                Press NEXT to call the first person in line.
              </p>
            </div>
          )}
        </div>
      </Card>

      <button
        type="button"
        onClick={next}
        disabled={nextDisabled}
        className={cn(
          "group relative flex min-h-[30dvh] w-full flex-col items-center justify-center gap-1 rounded-3xl bg-coral px-6 py-8 text-white shadow-lift transition-all",
          "hover:bg-coral-deep focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-coral/30",
          "disabled:cursor-not-allowed disabled:bg-grey/60 disabled:shadow-none"
        )}
      >
        <span className="text-[11px] font-semibold uppercase tracking-[0.35em] text-white/75">
          {busy === "next" ? "Calling" : "One tap"}
        </span>
        <span className="font-display text-6xl font-semibold tracking-tight sm:text-7xl">
          {busy === "next" ? (
            <Loader2 className="h-14 w-14 animate-spin" />
          ) : (
            "NEXT"
          )}
        </span>
        <span className="mt-1 max-w-full truncate text-sm text-white/85">
          {upcoming
            ? `Next up: ${upcoming.ticket.token} · ${upcoming.ticket.userName}`
            : current
              ? "Last person in this queue"
              : "No one waiting"}
        </span>
        <span className="mt-1 inline-flex items-center gap-1 text-[10px] text-white/60">
          <RefreshCw className="h-3 w-3" />
          Safe against double taps
        </span>
      </button>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Button
          variant="secondary"
          className="h-14 justify-center border-orange/25 text-orange hover:bg-orange-soft"
          onClick={() => setSkipOpen(true)}
          disabled={!current || busy !== null || !isOpen}
        >
          <SkipForward className="h-4 w-4" />
          Skip
        </Button>
        <Button
          variant="secondary"
          className="h-14 justify-center"
          onClick={recall}
          disabled={!current || busy !== null || !isOpen}
        >
          {busy === "recall" ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4" />
          )}
          Recall
        </Button>
        {permissions.canTransfer && (
          <Button
            variant="secondary"
            className="h-14 justify-center"
            onClick={() => setTransferOpen(true)}
            disabled={!current || busy !== null || !isOpen || transferTargets.length === 0}
          >
            <ArrowRightLeft className="h-4 w-4" />
            Transfer
          </Button>
        )}
        {permissions.canCheckIn && (
          <Button
            variant="secondary"
            className="h-14 justify-center"
            onClick={() => setCheckInOpen(true)}
            disabled={busy !== null}
          >
            <UserCheck className="h-4 w-4" />
            Check in
          </Button>
        )}
      </div>

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-line/70 px-4 py-3">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-blue" />
            <h2 className="text-sm font-semibold text-ink">Up next</h2>
            <Badge variant="outline">{upNext.length}</Badge>
          </div>
          <span className="text-[11px] text-muted">
            {serviceFilter ? "filtered for NEXT" : "all services"}
          </span>
        </div>

        {upNext.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <p className="text-2xl">🎉</p>
            <p className="mt-1 font-display text-lg font-semibold text-ink">No one waiting</p>
            <p className="text-sm text-muted">
              New tickets will appear here the moment someone joins.
            </p>
          </div>
        ) : (
          <div>
            {upNext.map((view) => (
              <UpNextRow key={view.ticket.id} view={view} />
            ))}
          </div>
        )}
      </Card>

      <p className="pb-4 text-center text-[11px] text-muted">
        {data.minion.name} · {counter.name} · updated live every few seconds
      </p>

      {/* Skip dialog */}
      <Dialog open={skipOpen} onOpenChange={setSkipOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Skip {current?.ticket.token}?</DialogTitle>
            <DialogDescription>
              The person will be marked as not present. With the grace policy they get{" "}
              {current?.service.graceMinutes ?? 10} minutes to tap &ldquo;I&apos;m here&rdquo; and
              rejoin. The counter becomes free.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setSkipOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={skip} disabled={busy !== null}>
              {busy === "skip" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Skip person
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Transfer dialog */}
      <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Transfer {current?.ticket.token}</DialogTitle>
            <DialogDescription>
              Move this person to another service. Their original place in time is kept.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {transferTargets.length === 0 && (
              <p className="rounded-xl border border-dashed border-line px-4 py-5 text-center text-sm text-muted">
                This counter only serves one service.
              </p>
            )}
            {transferTargets.map(({ service, waiting }) => (
              <button
                key={service.id}
                type="button"
                onClick={() => transfer(service.id)}
                disabled={busy !== null}
                className="flex w-full items-center justify-between gap-3 rounded-2xl border border-line bg-paper px-4 py-3 text-left transition-colors hover:border-coral/30 hover:bg-cream/60 disabled:opacity-50"
              >
                <div>
                  <p className="text-sm font-semibold text-ink">{service.name}</p>
                  <p className="text-xs text-muted">{waiting} waiting</p>
                </div>
                <ArrowRight className="h-4 w-4 text-muted" />
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* Check-in dialog */}
      <Dialog open={checkInOpen} onOpenChange={setCheckInOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Check in a booking</DialogTitle>
            <DialogDescription>
              Search by the full token or the last 4 digits of their phone.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={checkIn} className="space-y-3">
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="e.g. U-046 or 0016"
                className="pl-10"
                autoFocus
              />
            </div>
            <div className="rounded-xl bg-cream px-3 py-2 text-xs text-muted">
              Try <strong className="text-ink">U-046</strong> (Lakshmi Rao) or{" "}
              <strong className="text-ink">0016</strong> in the demo.
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setCheckInOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy !== null || !search.trim()}>
                {busy === "checkin" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Check in
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Counter menu */}
      <Dialog open={menuOpen} onOpenChange={setMenuOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Counter controls</DialogTitle>
            <DialogDescription>
              Pause to take a break without losing the queue. Close when your shift ends.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {counter.status === "open" ? (
              <Button
                variant="secondary"
                className="w-full justify-start"
                onClick={() => setStatus("paused")}
                disabled={busy !== null}
              >
                <PauseCircle className="h-4 w-4" />
                Pause counter
              </Button>
            ) : (
              <Button
                variant="secondary"
                className="w-full justify-start"
                onClick={() => setStatus("open")}
                disabled={busy !== null}
              >
                <PlayCircle className="h-4 w-4" />
                Resume counter
              </Button>
            )}
            <Button
              variant="destructive"
              className="w-full justify-start"
              onClick={() => setStatus("closed")}
              disabled={busy !== null}
            >
              <XCircle className="h-4 w-4" />
              Close counter &amp; sign out of desk
            </Button>
            <Button variant="ghost" className="w-full justify-start" onClick={() => setMenuOpen(false)}>
              Back to console
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
