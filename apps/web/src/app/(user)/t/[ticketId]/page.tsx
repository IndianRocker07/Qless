"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  BellRing,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock3,
  DoorOpen,
  Loader2,
  MapPin,
  Megaphone,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Timer,
  Users,
  Volume2,
  XCircle,
} from "lucide-react";
import { api } from "@/lib/api";
import { ApiError } from "@/lib/errors";
import { useAuth } from "@/lib/auth";
import {
  firstName,
  formatCountdown,
  formatDayLabel,
  formatMinutes,
  formatSlotWindow,
  formatTime,
} from "@/lib/format";
import { playCalledChime, unlockAudio, vibrateCalled } from "@/lib/sound";
import type { TicketView } from "@/lib/types";
import { cn } from "@/lib/utils";
import { AnnouncementBanner } from "@/components/common/announcement";
import { StatusPill } from "@/components/common/status-pill";
import { ErrorState } from "@/components/common/states";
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
import { Skeleton } from "@/components/ui/skeleton";

type NotifState = "unknown" | "granted" | "denied" | "unsupported";

function SignInPrompt({ ticketId }: { ticketId: string }) {
  return (
    <Card className="p-6 text-center">
      <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-coral-soft text-coral-deep">
        <ShieldCheck className="h-6 w-6" />
      </div>
      <h1 className="mt-4 font-display text-2xl font-semibold text-ink">Your ticket is private</h1>
      <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted">
        Sign in with the phone number you used to join. Your place is safe — you won&apos;t lose it.
      </p>
      <Link
        href={`/login?next=${encodeURIComponent(`/t/${ticketId}`)}`}
        className="mt-5 inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-coral px-5 text-sm font-semibold text-white shadow-soft hover:bg-coral-deep"
      >
        Sign in to view
        <ArrowRight className="h-4 w-4" />
      </Link>
    </Card>
  );
}

function PositionRail({ ahead }: { ahead: number }) {
  const dots = Math.min(ahead, 7);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {Array.from({ length: dots }).map((_, index) => (
        <span key={index} className="h-2.5 w-2.5 rounded-full bg-blue/25" />
      ))}
      {ahead > 7 && <span className="text-[10px] font-semibold text-blue">+{ahead - 7}</span>}
      <span className="ml-1 h-3.5 w-3.5 rounded-full bg-coral ring-4 ring-coral/15" />
      <span className="ml-1.5 text-xs font-semibold text-ink">You</span>
    </div>
  );
}

export default function TicketPage() {
  const { ticketId } = useParams<{ ticketId: string }>();
  const pathname = usePathname();
  const router = useRouter();
  const { session, ready } = useAuth();

  const ticketQuery = useQuery({
    queryKey: ["ticket", ticketId],
    queryFn: () => api.getTicket(ticketId),
    enabled: !!session,
    refetchInterval: 4000,
  });

  const [busy, setBusy] = React.useState<string | null>(null);
  const [deferOpen, setDeferOpen] = React.useState(false);
  const [leaveOpen, setLeaveOpen] = React.useState(false);
  const [calledDismissed, setCalledDismissed] = React.useState(false);
  const [graceSeconds, setGraceSeconds] = React.useState<number | null>(null);
  const [notif, setNotif] = React.useState<NotifState>("unknown");
  const [notifDismissed, setNotifDismissed] = React.useState(false);
  const previousStatus = React.useRef<string | null>(null);

  const data = ticketQuery.data;

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    if (!("Notification" in window)) {
      setNotif("unsupported");
      return;
    }
    setNotif(Notification.permission as NotifState);
  }, []);

  React.useEffect(() => {
    if (!data) return;
    const status = data.ticket.status;
    if (status === "called" && previousStatus.current !== "called") {
      setCalledDismissed(false);
      playCalledChime();
      vibrateCalled();
    }
    previousStatus.current = status;
  }, [data?.ticket.status]);

  React.useEffect(() => {
    if (!data || data.ticket.status !== "skipped" || !data.ticket.graceEndsAt) {
      setGraceSeconds(null);
      return;
    }
    const tick = () =>
      setGraceSeconds(
        Math.max(
          0,
          Math.floor((new Date(data.ticket.graceEndsAt!).getTime() - Date.now()) / 1000)
        )
      );
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [data?.ticket.status, data?.ticket.graceEndsAt]);

  async function enableAlerts() {
    unlockAudio();
    if (typeof window === "undefined" || !("Notification" in window)) {
      toast.success("Sound alerts are on while this page is open.");
      return;
    }
    const permission = await Notification.requestPermission();
    setNotif(permission as NotifState);
    if (permission === "granted") {
      toast.success("Alerts are on. We'll call you loudly.");
    } else {
      toast("No push permission — in-app sound still works.");
    }
  }

  async function action(kind: "checkin" | "defer" | "cancel" | "rejoin") {
    if (!data) return;
    setBusy(kind);
    try {
      if (kind === "checkin") {
        await api.checkIn(data.ticket.id, session!.phone);
        toast.success("Checked in. You're now in the booked lane.");
      } else if (kind === "defer") {
        const updated = await api.defer(data.ticket.id, session!.phone);
        toast.success(
          `Pushed back ${data.service.deferPlaces} places. You're now #${updated.position ?? "—"}.`
        );
      } else if (kind === "cancel") {
        await api.cancel(data.ticket.id, session!.phone);
        toast.success(
          data.ticket.status === "booked" ? "Booking cancelled." : "You left the queue."
        );
      } else {
        await api.rejoin(data.ticket.id, session!.phone);
        toast.success("Welcome back — your place is held.");
      }
      setDeferOpen(false);
      setLeaveOpen(false);
      await ticketQuery.refetch();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Something went wrong.");
    } finally {
      setBusy(null);
    }
  }

  if (!ready) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-64 w-full rounded-3xl" />
        <Skeleton className="h-40 w-full rounded-3xl" />
      </div>
    );
  }

  if (!session) return <SignInPrompt ticketId={ticketId} />;

  if (ticketQuery.isLoading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-64 w-full rounded-3xl" />
        <Skeleton className="h-40 w-full rounded-3xl" />
      </div>
    );
  }

  if (ticketQuery.isError || !data) {
    const notFound = ticketQuery.error instanceof ApiError && ticketQuery.error.code === "NOT_FOUND";
    return (
      <ErrorState
        title={notFound ? "Ticket not found" : "Couldn't load your ticket"}
        description={
          notFound
            ? "This ticket may have ended or the link is incorrect."
            : "Check your connection and try again — your place is safe."
        }
      />
    );
  }

  if (data.ticket.userId !== session.phone) {
    return (
      <Card className="p-6 text-center">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-amber-soft text-amber">
          <XCircle className="h-6 w-6" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-semibold text-ink">Different number</h1>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted">
          This ticket belongs to another phone number. Sign in with that number to see it.
        </p>
        <Link
          href={`/login?next=${encodeURIComponent(pathname)}`}
          className="mt-5 inline-flex h-11 items-center justify-center rounded-xl bg-coral px-5 text-sm font-semibold text-white shadow-soft hover:bg-coral-deep"
        >
          Switch account
        </Link>
      </Card>
    );
  }

  const { ticket, service, branch, position, peopleAhead, etaMinutes, slot } = data;
  const status = ticket.status;
  const isActive = ["booked", "waiting", "called", "skipped"].includes(status);
  const canDefer = status === "waiting" && ticket.deferCount < service.maxDefers;
  const calledCounter = data.counterName ?? "the counter";

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Link
          href={`/b/${branch.slug}`}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted transition-colors hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {branch.name}
        </Link>
        {isActive && (
          <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-widest text-green">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green/70" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-green" />
            </span>
            Live
          </span>
        )}
      </div>

      <section className="animate-rise overflow-hidden rounded-3xl border border-line bg-paper shadow-soft">
        <div className="border-b border-line/70 bg-gradient-to-br from-cream to-paper px-5 pb-5 pt-5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted">
              Hi <span className="font-semibold text-ink">{firstName(ticket.userName)}</span>
            </p>
            <StatusPill status={status} />
          </div>
          <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted">
            Your token
          </p>
          <p className="mt-0.5 font-display text-6xl font-semibold leading-none tracking-tight tabular-nums text-ink sm:text-7xl">
            {ticket.token}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
            <span className="font-semibold text-ink">{service.name}</span>
            <span className="inline-flex items-center gap-1 text-xs">
              <MapPin className="h-3 w-3" />
              {branch.name.replace("Citizen Service Centre — ", "")}
            </span>
          </div>
          {slot && (
            <div className="mt-3 inline-flex items-center gap-2 rounded-full bg-teal-soft px-3 py-1.5 text-xs font-semibold text-teal">
              <CalendarClock className="h-3.5 w-3.5" />
              {formatDayLabel(slot.start)} · {formatSlotWindow(slot.start, slot.end)}
            </div>
          )}
        </div>

        {status === "waiting" && (
          <div className="p-5">
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted">
                  Position
                </p>
                <p className="font-display text-5xl font-semibold leading-none tabular-nums text-ink">
                  #{position}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted">
                  Estimated wait
                </p>
                <p className="font-display text-2xl font-semibold text-ink">
                  {formatMinutes(etaMinutes)}
                </p>
              </div>
            </div>

            <div className="mt-4">
              <PositionRail ahead={peopleAhead ?? 0} />
              <p className="mt-1.5 text-xs text-muted">
                {peopleAhead === 0
                  ? "You're next. Please head to the waiting area."
                  : `${peopleAhead} ${peopleAhead === 1 ? "person" : "people"} ahead of you.`}
              </p>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2">
              <div className="rounded-2xl border border-line bg-cream/60 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-muted">
                  Now serving
                </p>
                <p className="mt-1 font-display text-lg font-semibold tabular-nums">
                  {data.nowServing?.token ?? "—"}
                </p>
                <p className="text-[10px] text-muted">
                  {data.nowServing?.counterName ?? "waiting for the first call"}
                </p>
              </div>
              <div className="rounded-2xl border border-line bg-cream/60 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-muted">
                  Your lane
                </p>
                <p className="mt-1 text-sm font-semibold capitalize">
                  {ticket.lane === "booked" ? "Booked" : "Walk-in"}
                </p>
                <p className="text-[10px] text-muted">
                  {ticket.type === "booking" ? "checked in" : "joined today"}
                </p>
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <Button
                variant="secondary"
                className="flex-1"
                onClick={() => setDeferOpen(true)}
                disabled={!canDefer}
              >
                <RotateCcw className="h-4 w-4" />
                {canDefer
                  ? `Push me back ${service.deferPlaces}`
                  : "No pushes left"}
              </Button>
              <Button variant="destructive" className="flex-1" onClick={() => setLeaveOpen(true)}>
                <DoorOpen className="h-4 w-4" />
                Leave queue
              </Button>
            </div>
            <p className="mt-2 text-center text-[11px] text-muted">
              {ticket.deferCount}/{service.maxDefers} pushes used · your place is held until you
              leave
            </p>
          </div>
        )}

        {status === "booked" && (
          <div className="p-5">
            <div className="rounded-2xl border border-line bg-cream/60 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-widest text-muted">
                Your window
              </p>
              <p className="mt-1 font-display text-2xl font-semibold">
                {slot ? formatSlotWindow(slot.start, slot.end) : "—"}
              </p>
              <p className="mt-1 text-xs text-muted">
                {slot ? formatDayLabel(slot.start) : ""} ·{" "}
                {data.checkInOpensAt ? `check-in opens ${formatTime(data.checkInOpensAt)}` : ""}
              </p>
            </div>

            <div className="mt-3 flex items-start gap-2 rounded-xl bg-blue-soft px-3 py-2.5 text-xs leading-relaxed text-blue">
              <Timer className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                Check in between {data.checkInOpensAt ? formatTime(data.checkInOpensAt) : "30 min before"}{" "}
                and {data.checkInClosesAt ? formatTime(data.checkInClosesAt) : "15 min after"}. If you
                miss it, the booking may expire.
              </span>
            </div>

            <Button
              size="xl"
              className="mt-4 w-full"
              onClick={() => action("checkin")}
              disabled={!data.canCheckIn || busy !== null}
            >
              {busy === "checkin" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Checking in…
                </>
              ) : data.canCheckIn ? (
                <>
                  <CheckCircle2 className="h-5 w-5" />
                  I&apos;ve arrived — check in
                </>
              ) : (
                <>
                  <Clock3 className="h-5 w-5" />
                  Check-in opens{" "}
                  {data.checkInOpensAt ? formatTime(data.checkInOpensAt) : "soon"}
                </>
              )}
            </Button>
            <Button
              variant="ghost"
              className="mt-2 w-full text-muted"
              onClick={() => setLeaveOpen(true)}
            >
              Cancel booking
            </Button>
          </div>
        )}

        {status === "called" && (
          <div className="p-5">
            <div className="rounded-2xl border border-amber/25 bg-amber-soft p-4">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber">
                <BellRing className="h-4 w-4" />
                You&apos;re being called now
              </p>
              <p className="mt-2 font-display text-3xl font-semibold leading-tight text-ink">
                Go to {calledCounter}
              </p>
              <p className="mt-1 text-sm text-amber">
                Show token <strong>{ticket.token}</strong> at the counter. If you need a moment, tap
                the button below.
              </p>
            </div>

            <div className="mt-3 flex gap-2">
              <Button
                variant="secondary"
                className="flex-1"
                onClick={() => {
                  setCalledDismissed(true);
                  unlockAudio();
                }}
              >
                <Check className="h-4 w-4" />
                Got it
              </Button>
              <Button
                variant="ghost"
                className="flex-1"
                onClick={() => {
                  unlockAudio();
                  toast.success("Sound is on for this page.");
                }}
              >
                <Volume2 className="h-4 w-4" />
                Enable sound
              </Button>
            </div>
          </div>
        )}

        {status === "skipped" && (
          <div className="p-5">
            <div className="rounded-2xl border border-orange/25 bg-orange-soft p-4">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange">
                <XCircle className="h-4 w-4" />
                We called your token
              </p>
              <p className="mt-1.5 font-display text-2xl font-semibold text-ink">
                You weren&apos;t at the counter
              </p>
              <p className="mt-1 text-sm text-orange">
                Tap &ldquo;I&apos;m here&rdquo; within the grace period to get back in line.
              </p>
              {graceSeconds !== null && (
                <p className="mt-3 font-display text-4xl font-semibold tabular-nums text-ink">
                  {formatCountdown(graceSeconds)}
                </p>
              )}
            </div>

            {graceSeconds !== null && graceSeconds > 0 ? (
              <Button
                size="xl"
                className="mt-4 w-full"
                onClick={() => action("rejoin")}
                disabled={busy !== null}
              >
                {busy === "rejoin" ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Rejoining…
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-5 w-5" />
                    I&apos;m here
                  </>
                )}
              </Button>
            ) : (
              <div className="mt-4 rounded-xl border border-line bg-cream px-4 py-3 text-center text-sm text-muted">
                The grace period has ended. This ticket is now a no-show.
              </div>
            )}
          </div>
        )}

        {status === "served" && (
          <div className="p-5 text-center">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-green-soft text-green">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <p className="mt-3 font-display text-2xl font-semibold text-ink">All done — thank you</p>
            <p className="mt-1 text-sm text-muted">
              Token {ticket.token} was served{data.counterName ? ` at ${data.counterName}` : ""}.
            </p>
            <Link
              href={`/b/${branch.slug}`}
              className="mt-5 inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-coral px-5 text-sm font-semibold text-white shadow-soft hover:bg-coral-deep"
            >
              Back to {branch.name.split("—")[0].trim()}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        )}

        {(status === "cancelled" || status === "expired" || status === "no_show") && (
          <div className="p-5 text-center">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-grey-soft text-grey">
              <XCircle className="h-7 w-7" />
            </div>
            <p className="mt-3 font-display text-2xl font-semibold text-ink">
              {status === "cancelled"
                ? "You left the queue"
                : status === "expired"
                  ? "This booking expired"
                  : "Marked as a no-show"}
            </p>
            <p className="mt-1 text-sm text-muted">
              Ticket {ticket.token} is closed. You can join again any time.
            </p>
            <div className="mt-5 flex flex-col justify-center gap-2 sm:flex-row">
              <Link
                href={`/b/${branch.slug}/s/${service.id}`}
                className="inline-flex h-11 items-center justify-center rounded-xl bg-coral px-5 text-sm font-semibold text-white shadow-soft hover:bg-coral-deep"
              >
                Join again
              </Link>
              <Link
                href={`/b/${branch.slug}`}
                className="inline-flex h-11 items-center justify-center rounded-xl border border-line bg-paper px-5 text-sm font-semibold text-ink hover:bg-cream"
              >
                Browse services
              </Link>
            </div>
          </div>
        )}
      </section>

      <AnnouncementBanner message={branch.announcement} />

      {isActive && !notifDismissed && notif !== "granted" && (
        <Card className="flex items-start gap-3 p-4">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-coral-soft text-coral-deep">
            <BellRing className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink">Turn on alerts</p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted">
              {notif === "denied"
                ? "Notifications are blocked in this browser. In-app sound and vibration still work."
                : "We'll sound an alarm and vibrate when your token is called."}
            </p>
            <div className="mt-2 flex gap-2">
              <Button size="sm" onClick={enableAlerts}>
                <Volume2 className="h-3.5 w-3.5" />
                Enable alerts
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setNotifDismissed(true)}>
                Not now
              </Button>
            </div>
          </div>
        </Card>
      )}

      {ticket.type === "booking" && status === "waiting" && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-line bg-paper px-4 py-3 text-xs leading-relaxed text-muted">
          <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal" />
          You&apos;re in the booked lane. Booked and walk-in tickets are called in a{" "}
          {service.ratioBooked}:{service.ratioWalkIn} ratio.
        </div>
      )}

      <div className="flex items-center justify-center gap-1.5 pb-4 text-[11px] text-muted">
        <Users className="h-3.5 w-3.5" />
        Ticket updates live. Keep this page open, or turn on alerts.
      </div>

      {/* Defer dialog */}
      <Dialog open={deferOpen} onOpenChange={setDeferOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Push yourself back?</DialogTitle>
            <DialogDescription>
              You&apos;ll move back about {service.deferPlaces} places, freeing your spot for
              someone else. You have {service.maxDefers - ticket.deferCount} push left.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDeferOpen(false)}>
              Keep my place
            </Button>
            <Button onClick={() => action("defer")} disabled={busy !== null}>
              {busy === "defer" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Push me back
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Leave dialog */}
      <Dialog open={leaveOpen} onOpenChange={setLeaveOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {status === "booked" ? "Cancel this booking?" : "Leave the queue?"}
            </DialogTitle>
            <DialogDescription>
              {status === "booked"
                ? "Your slot will be released immediately. You can book again if places remain."
                : "Your place is freed immediately and the person behind you moves up."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setLeaveOpen(false)}>
              Stay
            </Button>
            <Button variant="destructive" onClick={() => action("cancel")} disabled={busy !== null}>
              {busy === "cancel" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {status === "booked" ? "Cancel booking" : "Leave queue"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Called overlay */}
      {status === "called" && !calledDismissed && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-coral px-6 text-center text-white animate-rise">
          <div
            aria-hidden
            className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-white/10 blur-2xl"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute -bottom-32 -right-20 h-96 w-96 rounded-full bg-white/10 blur-3xl"
          />
          <span className="grid h-16 w-16 animate-pulse-ring place-items-center rounded-full bg-white/15">
            <BellRing className="h-8 w-8" />
          </span>
          <p className="mt-6 text-sm font-semibold uppercase tracking-[0.3em] text-white/80">
            It&apos;s your turn
          </p>
          <p className="mt-2 font-display text-7xl font-semibold leading-none tracking-tight tabular-nums sm:text-8xl">
            {ticket.token}
          </p>
          <p className="mt-6 font-display text-3xl font-semibold">Go to {calledCounter}</p>
          <p className="mt-2 max-w-xs text-sm text-white/85">
            {branch.name}. Show your token at the counter.
          </p>
          <div className="mt-8 flex flex-col items-center gap-2">
            <Button
              variant="secondary"
              size="xl"
              className="min-w-52"
              onClick={() => {
                setCalledDismissed(true);
                unlockAudio();
              }}
            >
              <Check className="h-5 w-5" />
              Got it
            </Button>
            <button
              type="button"
              onClick={() => {
                unlockAudio();
                toast.success("Sound is on.");
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/80 underline underline-offset-4"
            >
              <Volume2 className="h-3.5 w-3.5" />
              Enable sound
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
