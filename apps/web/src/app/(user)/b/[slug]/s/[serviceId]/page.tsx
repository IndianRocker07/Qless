"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  CalendarPlus,
  Check,
  CheckCircle2,
  Loader2,
  LocateFixed,
  MapPin,
  ShieldCheck,
  Sparkles,
  Users,
  XCircle,
} from "lucide-react";
import { api } from "@/lib/api";
import { ApiError } from "@/lib/errors";
import { formatDayLabel, formatMinutes, formatSlotWindow } from "@/lib/format";
import { useAuth } from "@/lib/auth";
import { getLocation, verifyNearby } from "@/lib/geo";
import type { SlotView } from "@/lib/types";
import { cn } from "@/lib/utils";
import { AnnouncementBanner } from "@/components/common/announcement";
import { ErrorState } from "@/components/common/states";
import { HeatmapGrid } from "@/components/user/heatmap";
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

type LocationState = "idle" | "checking" | "ok" | "denied" | "far";

function modeLabel(mode: "walk_in" | "slots" | "hybrid") {
  if (mode === "walk_in") return "Live walk-in queue";
  if (mode === "slots") return "Booked windows";
  return "Walk-ins + booked windows";
}

export default function ServicePage() {
  const { slug, serviceId } = useParams<{ slug: string; serviceId: string }>();
  const pathname = usePathname();
  const router = useRouter();
  const { session } = useAuth();

  const serviceQuery = useQuery({
    queryKey: ["service", slug, serviceId],
    queryFn: () => api.getService(slug, serviceId),
    refetchInterval: 5000,
  });

  const activeQuery = useQuery({
    queryKey: ["activeTicket", session?.phone],
    queryFn: () => api.getActiveTicketId(session!.phone),
    enabled: !!session,
  });

  const data = serviceQuery.data;
  const service = data?.service;

  const [ack, setAck] = React.useState(false);
  const [joinOpen, setJoinOpen] = React.useState(false);
  const [bookOpen, setBookOpen] = React.useState(false);
  const [busy, setBusy] = React.useState<"join" | "book" | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [activeTicketId, setActiveTicketId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (activeTicketId && activeQuery.isFetched && !activeQuery.data) {
      setActiveTicketId(null);
    }
  }, [activeTicketId, activeQuery.isFetched, activeQuery.data]);

  const [locationState, setLocationState] = React.useState<LocationState>("idle");
  const [distance, setDistance] = React.useState<number | null>(null);
  const [locationNote, setLocationNote] = React.useState<string | null>(null);

  const [selectedDay, setSelectedDay] = React.useState<string | null>(null);
  const [selectedSlotId, setSelectedSlotId] = React.useState<string | null>(null);

  const days = React.useMemo(() => {
    const grouped = new Map<string, { key: string; dateISO: string; slots: SlotView[] }>();
    for (const slot of serviceQuery.data?.slots ?? []) {
      const entry = grouped.get(slot.dayKey);
      if (entry) entry.slots.push(slot);
      else grouped.set(slot.dayKey, { key: slot.dayKey, dateISO: slot.start, slots: [slot] });
    }
    return Array.from(grouped.values());
  }, [serviceQuery.data?.slots]);

  React.useEffect(() => {
    if (days.length === 0) return;
    if (!selectedDay || !days.some((day) => day.key === selectedDay)) {
      setSelectedDay(days[0].key);
    }
  }, [days, selectedDay]);

  const daySlots = days.find((day) => day.key === selectedDay)?.slots ?? [];
  const selectedDayInfo = days.find((day) => day.key === selectedDay);
  const selectedSlot = serviceQuery.data?.slots.find((slot) => slot.id === selectedSlotId) ?? null;
  const effectiveActiveId = activeTicketId ?? activeQuery.data ?? null;

  const selectedDayIndex = React.useMemo(() => {
    if (!serviceQuery.data || !selectedDayInfo) return undefined;
    const weekday = new Intl.DateTimeFormat("en-US", {
      weekday: "short",
      timeZone: "Asia/Kolkata",
    }).format(new Date(selectedDayInfo.dateISO));
    return serviceQuery.data.heatmap.days.indexOf(weekday);
  }, [serviceQuery.data, selectedDayInfo]);

  function handleError(err: unknown) {
    if (err instanceof ApiError) {
      if (err.code === "ACTIVE_TICKET_EXISTS" && err.details?.ticketId) {
        setActiveTicketId(String(err.details.ticketId));
      }
      setError(err.message);
      toast.error(err.message);
    } else {
      setError("Something went wrong. Please try again.");
      toast.error("Something went wrong.");
    }
  }

  function startJoin() {
    if (!session) {
      router.push(`/login?next=${encodeURIComponent(pathname)}`);
      return;
    }
    setError(null);
    setJoinOpen(true);
  }

  function startBooking() {
    if (!session) {
      router.push(`/login?next=${encodeURIComponent(pathname)}`);
      return;
    }
    setError(null);
    setBookOpen(true);
  }

  async function checkLocation() {
    if (!data) return;
    setLocationState("checking");
    setLocationNote(null);
    try {
      const coords = await getLocation();
      const result = verifyNearby(data.branch, coords);
      setDistance(result.distance);
      if (result.inside) {
        setLocationState("ok");
        setLocationNote(`You're about ${result.distance} m from the branch.`);
      } else {
        setLocationState("far");
        setLocationNote(
          `You're about ${(result.distance / 1000).toFixed(1)} km away. Come within ${data.branch.radiusMeters} m to join.`
        );
      }
    } catch (err) {
      setLocationState("denied");
      setLocationNote(err instanceof Error ? err.message : "Location check failed.");
    }
  }

  function useDemoLocation() {
    if (!data) return;
    setLocationState("ok");
    setDistance(180);
    setLocationNote("Demo location accepted — 180 m from the branch.");
  }

  const geofenceSatisfied =
    !service?.geofenceOnJoin ||
    locationState === "ok" ||
    (locationState === "denied" && service?.deniedPolicy === "allow_flagged");

  const canJoin = !!service && ackOk(service.requireAck, ack) && geofenceSatisfied;

  async function joinQueue() {
    if (!session || !service || !data) return;
    setBusy("join");
    setError(null);
    try {
      const id = await api.joinQueue(session.phone, session.name, service.id);
      toast.success("You're in line. We'll keep your place.");
      router.push(`/t/${id}`);
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(null);
    }
  }

  async function bookSlot() {
    if (!session || !service || !selectedSlot) return;
    setBusy("book");
    setError(null);
    try {
      const id = await api.bookSlot(session.phone, session.name, service.id, selectedSlot.id);
      toast.success("Slot booked. Check in when you arrive.");
      router.push(`/t/${id}`);
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(null);
    }
  }

  if (serviceQuery.isLoading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-56 w-full rounded-3xl" />
        <Skeleton className="h-40 w-full rounded-3xl" />
        <Skeleton className="h-24 w-full rounded-3xl" />
      </div>
    );
  }

  if (serviceQuery.isError || !data || !service) {
    const notFound =
      serviceQuery.error instanceof ApiError && serviceQuery.error.code === "NOT_FOUND";
    return (
      <ErrorState
        title={notFound ? "Service not found" : "Something went wrong"}
        description={
          notFound
            ? "This service may have been removed. Head back to the branch to see what's available."
            : "We couldn't load this service. Please try again."
        }
      />
    );
  }

  const canJoinService = service.mode !== "slots";
  const canBookService = service.mode !== "walk_in";
  const remainingSlots = data.slots.filter((slot) => slot.remaining > 0 && !slot.past).length;

  return (
    <div className="space-y-5">
      <Link
        href={`/b/${slug}`}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted transition-colors hover:text-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        All services
      </Link>

      <section className="animate-rise rounded-3xl border border-line bg-paper p-5 shadow-soft">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="coral">{modeLabel(service.mode)}</Badge>
          <span className="text-xs font-semibold text-muted">{data.branch.name}</span>
        </div>
        <h1 className="mt-3 font-display text-3xl font-semibold leading-tight tracking-tight text-ink">
          {service.name}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">{service.description}</p>

        <div className="mt-5 grid grid-cols-3 divide-x divide-line rounded-2xl border border-line bg-cream/70">
          <div className="p-3.5">
            <p className="text-[10px] font-semibold uppercase tracking-widest text-muted">Waiting</p>
            <p className="mt-1 font-display text-2xl font-semibold tabular-nums">{data.waiting}</p>
          </div>
          <div className="p-3.5">
            <p className="text-[10px] font-semibold uppercase tracking-widest text-muted">Est. wait</p>
            <p className="mt-1 font-display text-2xl font-semibold tabular-nums">
              {data.waiting === 0 ? "0" : formatMinutes(data.etaMinutes).replace("~", "")}
            </p>
          </div>
          <div className="min-w-0 p-3.5">
            <p className="text-[10px] font-semibold uppercase tracking-widest text-muted">
              Now serving
            </p>
            <p className="mt-1 truncate font-display text-lg font-semibold tabular-nums">
              {data.nowServing ? data.nowServing.token : "—"}
            </p>
            <p className="truncate text-[10px] text-muted">
              {data.nowServing?.counterName ?? "no one yet"}
            </p>
          </div>
        </div>
      </section>

      <AnnouncementBanner message={data.branch.announcement} />

      {effectiveActiveId && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-blue/15 bg-blue-soft px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-blue">You already have a ticket</p>
            <p className="text-xs text-blue/80">One active ticket per branch, so your place stays fair.</p>
          </div>
          <Link
            href={`/t/${effectiveActiveId}`}
            className="shrink-0 text-xs font-semibold text-blue underline underline-offset-4"
          >
            View
          </Link>
        </div>
      )}

      <Card className="p-5">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-ink">Before you join</h2>
            <p className="text-sm text-muted">
              {service.requireAck
                ? "The counter will ask for these. Tick the box when you join."
                : "Keep these handy — the counter will check originals."}
            </p>
          </div>
          <ShieldCheck className="h-5 w-5 shrink-0 text-teal" />
        </div>

        <ul className="mt-4 space-y-2.5">
          {service.requirements.map((item) => (
            <li key={item} className="flex items-start gap-2.5 text-sm text-ink">
              <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-teal-soft text-teal">
                <Check className="h-3 w-3" />
              </span>
              {item}
            </li>
          ))}
        </ul>

        {service.geofenceOnJoin && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl bg-cream px-3 py-2.5 text-xs leading-relaxed text-muted">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-coral" />
            Joining needs you within {service.geofenceRadius} m of the branch. You can book a slot
            from home instead.
          </div>
        )}

        {service.mode === "hybrid" && (
          <div className="mt-3 flex items-start gap-2.5 rounded-xl bg-cream px-3 py-2.5 text-xs leading-relaxed text-muted">
            <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-coral" />
            Booked and walk-in tickets are called in a {service.ratioBooked}:{service.ratioWalkIn} ratio.
          </div>
        )}
      </Card>

      <div className="space-y-2.5">
        {canJoinService && (
          <Button
            size="xl"
            className="w-full"
            onClick={startJoin}
            disabled={!!effectiveActiveId}
          >
            <Users className="h-5 w-5" />
            Join the queue
            <ArrowRight className="h-4 w-4" />
          </Button>
        )}
        {canBookService && (
          <Button
            size="xl"
            variant={canJoinService ? "secondary" : "default"}
            className="w-full"
            onClick={startBooking}
            disabled={!!effectiveActiveId}
          >
            <CalendarPlus className="h-5 w-5" />
            Book a slot
            {remainingSlots > 0 ? (
              <span className="text-xs font-normal text-muted">· {remainingSlots} slots</span>
            ) : (
              <span className="text-xs font-normal text-muted">· check dates</span>
            )}
          </Button>
        )}
      </div>

      <p className="pb-4 text-center text-xs leading-relaxed text-muted">
        {canJoinService
          ? "You can leave the queue or push yourself back any time before your turn."
          : "Check in on arrival. If you miss the window, the booking may expire."}
      </p>

      {/* Join dialog */}
      <Dialog open={joinOpen} onOpenChange={setJoinOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Join {service.name}</DialogTitle>
            <DialogDescription>
              One tap puts you in line. We&apos;ll show your position and call you when it&apos;s
              your turn.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="rounded-2xl border border-line bg-cream/60 p-3.5">
              <p className="text-xs font-semibold uppercase tracking-widest text-muted">
                Current wait
              </p>
              <p className="mt-1 text-sm text-ink">
                {data.waiting} waiting · {formatMinutes(data.etaMinutes)} estimated
              </p>
            </div>

            {service.requireAck && (
              <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line p-3.5 text-sm leading-relaxed text-ink">
                <input
                  type="checkbox"
                  checked={ack}
                  onChange={(event) => setAck(event.target.checked)}
                  className="mt-0.5 h-5 w-5 shrink-0 accent-coral"
                />
                <span>I have the documents listed for this service.</span>
              </label>
            )}

            {service.geofenceOnJoin && (
              <div className="rounded-2xl border border-line p-3.5">
                <div className="flex items-center gap-2">
                  <LocateFixed className="h-4 w-4 text-coral" />
                  <p className="text-sm font-semibold text-ink">Location check</p>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  Confirm you&apos;re within {service.geofenceRadius} m of {data.branch.name}.
                </p>

                <div className="mt-2.5 flex items-start gap-2 rounded-xl bg-cream px-3 py-2 text-xs">
                  {locationState === "checking" && (
                    <>
                      <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-muted" />
                      <span className="text-muted">Checking your location…</span>
                    </>
                  )}
                  {locationState === "ok" && (
                    <>
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-green" />
                      <span className="text-green">{locationNote}</span>
                    </>
                  )}
                  {locationState === "far" && (
                    <>
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-orange" />
                      <span className="text-orange">{locationNote}</span>
                    </>
                  )}
                  {(locationState === "denied" || locationState === "idle") && (
                    <>
                      <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" />
                      <span className="text-muted">
                        {locationNote ??
                          "We only check at the moment you join. Your location isn't stored."}
                      </span>
                    </>
                  )}
                </div>

                <div className="mt-2.5 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={checkLocation}
                    disabled={locationState === "checking"}
                  >
                    <LocateFixed className="h-3.5 w-3.5" />
                    Check my location
                  </Button>
                  <Button size="sm" variant="ghost" onClick={useDemoLocation}>
                    Use demo location
                  </Button>
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                <p>{error}</p>
                {activeTicketId && (
                  <Link
                    href={`/t/${activeTicketId}`}
                    className="mt-1 inline-block font-semibold underline underline-offset-4"
                    onClick={() => setJoinOpen(false)}
                  >
                    View your ticket
                  </Link>
                )}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setJoinOpen(false)}>
              Cancel
            </Button>
            <Button onClick={joinQueue} disabled={!canJoin || busy !== null || !!effectiveActiveId}>
              {busy === "join" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Joining…
                </>
              ) : (
                <>
                  Join queue
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Booking dialog */}
      <Dialog
        open={bookOpen}
        onOpenChange={(open) => {
          setBookOpen(open);
          if (!open) {
            setError(null);
            setSelectedSlotId(null);
          }
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Book a slot</DialogTitle>
            <DialogDescription>
              Choose a window, then check in when you arrive. Capacity is live.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="scrollbar-none -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
              {days.map((day) => {
                const active = day.key === selectedDay;
                const openCount = day.slots.filter((slot) => slot.remaining > 0).length;
                return (
                  <button
                    key={day.key}
                    type="button"
                    onClick={() => {
                      setSelectedDay(day.key);
                      setSelectedSlotId(null);
                    }}
                    className={cn(
                      "min-w-[5.4rem] shrink-0 rounded-2xl border px-3 py-2.5 text-left transition-colors",
                      active
                        ? "border-coral bg-coral-soft text-coral-deep"
                        : "border-line bg-paper text-ink hover:border-coral/30"
                    )}
                  >
                    <span className="block text-xs font-semibold">
                      {formatDayLabel(day.dateISO)}
                    </span>
                    <span className={cn("block text-[10px]", active ? "text-coral-deep/70" : "text-muted")}>
                      {openCount} windows
                    </span>
                  </button>
                );
              })}
            </div>

            {data.heatmap && <HeatmapGrid heatmap={data.heatmap} selectedDayIndex={selectedDayIndex} />}

            <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
              {daySlots.length === 0 && (
                <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">
                  No windows left for this day. Try another date.
                </p>
              )}
              {daySlots.map((slot) => {
                const full = slot.remaining === 0;
                const selected = slot.id === selectedSlotId;
                return (
                  <button
                    key={slot.id}
                    type="button"
                    disabled={full}
                    onClick={() => setSelectedSlotId(slot.id)}
                    className={cn(
                      "flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition-colors",
                      selected
                        ? "border-coral bg-coral-soft"
                        : full
                          ? "cursor-not-allowed border-line/60 bg-cream/40 opacity-55"
                          : "border-line bg-paper hover:border-coral/30"
                    )}
                  >
                    <div>
                      <p className="text-sm font-semibold text-ink">
                        {formatSlotWindow(slot.start, slot.end)}
                      </p>
                      <p className="text-xs text-muted">
                        {full ? "Full" : `${slot.remaining} of ${slot.capacity} places left`}
                        {slot.checkInOpen && !full ? " · check-in open" : ""}
                      </p>
                    </div>
                    {selected ? (
                      <span className="grid h-6 w-6 place-items-center rounded-full bg-coral text-white">
                        <Check className="h-3.5 w-3.5" />
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-muted">
                        {full ? "—" : "Select"}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {selectedSlot && (
              <div className="flex items-start gap-2 rounded-xl bg-teal-soft px-3 py-2.5 text-xs text-teal">
                <CalendarClock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Booked for {formatDayLabel(selectedSlot.start)} ·{" "}
                  {formatSlotWindow(selectedSlot.start, selectedSlot.end)}. Check in from 30 min
                  before.
                </span>
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setBookOpen(false)}>
              Cancel
            </Button>
            <Button onClick={bookSlot} disabled={!selectedSlot || busy !== null || !!effectiveActiveId}>
              {busy === "book" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Booking…
                </>
              ) : (
                <>
                  Confirm booking
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ackOk(requireAck: boolean, ack: boolean) {
  return !requireAck || ack;
}
