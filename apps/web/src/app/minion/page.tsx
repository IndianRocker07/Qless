"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowRight,
  BriefcaseBusiness,
  Clock3,
  Loader2,
  LockKeyhole,
  LogOut,
  PauseCircle,
  PlayCircle,
  ShieldCheck,
  Users,
} from "lucide-react";
import { api } from "@/lib/api";
import { ApiError } from "@/lib/errors";
import { DEMO_MINION_NAME, DEMO_MINION_PHONE, useAuth } from "@/lib/auth";
import { initials } from "@/lib/format";
import type { CounterView } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

function statusMeta(status: CounterView["counter"]["status"]) {
  if (status === "open") return { label: "Open", variant: "green" as const, Icon: PlayCircle };
  if (status === "paused") return { label: "Paused", variant: "amber" as const, Icon: PauseCircle };
  return { label: "Closed", variant: "default" as const, Icon: LockKeyhole };
}

const SERVICE_NAMES: Record<string, string> = {
  "svc-aadhaar-update": "Aadhaar – Update",
  "svc-aadhaar-new": "Aadhaar – New Enrolment",
  "svc-pan": "PAN Correction",
};

export default function MinionPickerPage() {
  const { session, ready, isMinion, login, logout } = useAuth();
  const router = useRouter();
  const [busyId, setBusyId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (ready && !session) {
      router.replace(`/login?next=${encodeURIComponent("/minion")}&role=staff`);
    }
  }, [ready, session, router]);

  const overview = useQuery({
    queryKey: ["minionOverview", session?.phone],
    queryFn: () => api.getMinionOverview(session!.phone),
    enabled: !!session && isMinion,
    refetchInterval: 5000,
  });

  async function openCounter(counter: CounterView) {
    if (!session) return;
    setBusyId(counter.counter.id);
    try {
      await api.openCounter(counter.counter.id, session.phone);
      router.push(`/minion/counter/${counter.counter.id}`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Couldn't open that counter.");
    } finally {
      setBusyId(null);
    }
  }

  if (!ready || !session) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-24 w-full rounded-3xl" />
        <Skeleton className="h-36 w-full rounded-3xl" />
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
          This number isn&apos;t registered
        </h1>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted">
          Minion access is limited to numbers added by a branch admin. For the demo, sign in as the
          seeded minion Suresh Babu.
        </p>
        <div className="mt-5 flex flex-col gap-2">
          <Button
            onClick={() => login(DEMO_MINION_PHONE, DEMO_MINION_NAME)}
            className="w-full"
          >
            <ShieldCheck className="h-4 w-4" />
            Use demo minion · Suresh
          </Button>
          <Button variant="ghost" className="w-full" onClick={logout}>
            <LogOut className="h-4 w-4" />
            Sign out
          </Button>
          <Link href="/" className="pt-1 text-xs font-semibold text-muted hover:text-ink">
            Back to Qless
          </Link>
        </div>
      </Card>
    );
  }

  const data = overview.data;
  const minion = data?.minion;
  const openCount = data?.counters.filter((c) => c.counter.status === "open").length ?? 0;

  return (
    <div className="space-y-5">
      <section className="animate-rise rounded-3xl border border-line bg-paper p-5 shadow-soft">
        <div className="flex items-center gap-4">
          <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-teal-soft font-display text-xl font-semibold text-teal">
            {initials(session.name)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted">
              On shift
            </p>
            <h1 className="truncate font-display text-2xl font-semibold leading-tight text-ink">
              {session.name}
            </h1>
            <p className="truncate text-sm text-muted">
              {data?.branch.name ?? "Citizen Service Centre"}
            </p>
          </div>
          <Button variant="ghost" size="icon" onClick={logout} aria-label="Sign out">
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line/70 pt-3">
          <Badge variant="green">{openCount} open</Badge>
          <Badge variant="outline">{data?.counters.length ?? 0} assigned</Badge>
          <span className="ml-auto text-xs text-muted">
            One tap per person. Pick a counter to begin.
          </span>
        </div>
      </section>

      {overview.isError && (
        <Card className="p-5">
          <p className="text-sm font-semibold text-ink">Couldn&apos;t load your counters</p>
          <p className="mt-1 text-sm text-muted">
            {overview.error instanceof ApiError
              ? overview.error.message
              : "Check your connection and refresh."}
          </p>
        </Card>
      )}

      <div className="flex items-end justify-between">
        <div>
          <h2 className="font-display text-xl font-semibold text-ink">Your counters</h2>
          <p className="text-sm text-muted">Open one to start calling the queue.</p>
        </div>
        <span className="text-xs font-semibold text-muted">{minion?.counterIds.length ?? 0} assigned</span>
      </div>

      {overview.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-40 w-full rounded-3xl" />
          <Skeleton className="h-40 w-full rounded-3xl" />
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {data?.counters.map((counter) => {
            const meta = statusMeta(counter.counter.status);
            const serviceNames = counter.counter.serviceIds
              .map((id) => SERVICE_NAMES[id] ?? id)
              .join(" · ");

            return (
              <Card
                key={counter.counter.id}
                className="flex flex-col justify-between p-5 transition-shadow hover:shadow-lift"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display text-xl font-semibold text-ink">
                        {counter.counter.name}
                      </h3>
                      <p className="mt-0.5 text-xs text-muted">{serviceNames}</p>
                    </div>
                    <Badge variant={meta.variant}>
                      <meta.Icon className="h-3.5 w-3.5" />
                      {meta.label}
                    </Badge>
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-cream/70 p-3">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-widest text-muted">
                        Waiting
                      </p>
                      <p className="mt-0.5 font-display text-xl font-semibold tabular-nums">
                        {counter.waiting}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-widest text-muted">
                        ETA
                      </p>
                      <p className="mt-0.5 font-display text-xl font-semibold tabular-nums">
                        {counter.etaMinutes}m
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-widest text-muted">
                        Now
                      </p>
                      <p className="mt-0.5 font-display text-xl font-semibold tabular-nums">
                        {counter.currentToken ?? "—"}
                      </p>
                    </div>
                  </div>

                  {counter.minionName && (
                    <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-muted">
                      <Users className="h-3.5 w-3.5" />
                      {counter.counter.status === "open"
                        ? `Open for ${counter.minionName}`
                        : `Last used by ${counter.minionName}`}
                    </p>
                  )}
                </div>

                <div className="mt-4">
                  {counter.counter.status === "open" ? (
                    <Link
                      href={`/minion/counter/${counter.counter.id}`}
                      className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-teal px-4 text-sm font-semibold text-white shadow-soft transition-colors hover:bg-teal/90"
                    >
                      Continue at this counter
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  ) : (
                    <Button
                      className="h-12 w-full"
                      onClick={() => openCounter(counter)}
                      disabled={busyId !== null}
                    >
                      {busyId === counter.counter.id ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Opening…
                        </>
                      ) : (
                        <>
                          {counter.counter.status === "paused" ? (
                            <PlayCircle className="h-4 w-4" />
                          ) : (
                            <LockKeyhole className="h-4 w-4" />
                          )}
                          {counter.counter.status === "paused" ? "Resume counter" : "Open counter"}
                        </>
                      )}
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <div className="flex items-start gap-2.5 rounded-2xl border border-line bg-paper/60 px-4 py-3 text-xs leading-relaxed text-muted">
        <Clock3 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-coral" />
        Demo tip: keep this console in one tab and the visitor ticket in another. Pressing NEXT
        updates the visitor&apos;s phone instantly.
      </div>
    </div>
  );
}
