"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  CalendarClock,
  ChevronRight,
  Clock3,
  MapPin,
  Navigation,
  Users,
} from "lucide-react";
import { api } from "@/lib/api";
import { ApiError } from "@/lib/errors";
import { branchOpenNow, formatMinutes } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AnnouncementBanner } from "@/components/common/announcement";
import { ErrorState } from "@/components/common/states";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

function modeLabel(mode: "walk_in" | "slots" | "hybrid") {
  if (mode === "walk_in") return "Walk-in";
  if (mode === "slots") return "Book a slot";
  return "Walk-in + slots";
}

export default function BranchPage() {
  const { slug } = useParams<{ slug: string }>();
  const branchQuery = useQuery({
    queryKey: ["branch", slug],
    queryFn: () => api.getBranch(slug),
    refetchInterval: 5000,
  });

  if (branchQuery.isLoading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-40 w-full rounded-3xl" />
        <Skeleton className="h-24 w-full rounded-3xl" />
        <Skeleton className="h-24 w-full rounded-3xl" />
        <Skeleton className="h-24 w-full rounded-3xl" />
      </div>
    );
  }

  if (branchQuery.isError) {
    const notFound =
      branchQuery.error instanceof ApiError && branchQuery.error.code === "NOT_FOUND";
    return (
      <ErrorState
        title={notFound ? "We couldn't find that branch" : "Something went wrong"}
        description={
          notFound
            ? "Double-check the QR code or the link you were given. Branch codes are short, like “demo”."
            : "The branch page didn't load. Check your connection and try again."
        }
      />
    );
  }

  const data = branchQuery.data!;
  const { branch, services } = data;
  const openState = branchOpenNow();

  return (
    <div className="space-y-5">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted transition-colors hover:text-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        All branches
      </Link>

      <section className="animate-rise rounded-3xl border border-line bg-paper p-5 shadow-soft">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  "h-2 w-2 rounded-full",
                  openState.open ? "bg-green shadow-[0_0_0_4px_rgba(47,158,104,0.14)]" : "bg-grey"
                )}
              />
              <span className={cn("text-xs font-semibold", openState.open ? "text-green" : "text-muted")}>
                {openState.label}
              </span>
            </div>
            <h1 className="mt-2 font-display text-2xl font-semibold leading-tight tracking-tight text-ink">
              {branch.name}
            </h1>
            <p className="mt-1 text-sm text-muted">{branch.hoursLabel}</p>
          </div>
          <Badge variant="teal" className="shrink-0">
            Live queue
          </Badge>
        </div>

        <div className="mt-4 flex flex-col gap-2 border-t border-line/70 pt-4 text-sm text-muted sm:flex-row sm:items-center sm:gap-5">
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(branch.address)}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-start gap-2 hover:text-ink"
          >
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-coral" />
            {branch.address}
          </a>
          <a
            href={`https://www.google.com/maps/dir/?api=1&destination=${branch.lat},${branch.lng}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-teal hover:text-teal/80"
          >
            <Navigation className="h-3.5 w-3.5" />
            Directions
          </a>
        </div>
      </section>

      <AnnouncementBanner message={branch.announcement} />

      <div className="flex items-end justify-between pt-1">
        <div>
          <h2 className="font-display text-xl font-semibold text-ink">Choose a service</h2>
          <p className="text-sm text-muted">Wait times update live as people are called.</p>
        </div>
        <span className="text-xs font-semibold text-muted">{services.length} services</span>
      </div>

      <div className="space-y-3">
        {services.map(({ service, waiting, etaMinutes }) => (
          <Link
            key={service.id}
            href={`/b/${slug}/s/${service.id}`}
            className="group block rounded-3xl border border-line bg-paper p-5 shadow-soft transition-all hover:-translate-y-0.5 hover:border-coral/30 hover:shadow-lift"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-lg font-semibold leading-tight text-ink">
                    {service.name}
                  </h3>
                  <Badge variant="outline">{modeLabel(service.mode)}</Badge>
                </div>
                <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-muted">
                  {service.description}
                </p>
              </div>
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-cream text-muted transition-colors group-hover:bg-coral-soft group-hover:text-coral-deep">
                <ChevronRight className="h-4 w-4" />
              </span>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
              <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                <Users className="h-4 w-4 text-blue" />
                {waiting === 0 ? "No one waiting" : `${waiting} waiting`}
              </span>
              <span className="inline-flex items-center gap-1.5 text-muted">
                <Clock3 className="h-4 w-4 text-muted" />
                {waiting === 0 ? "Join right away" : `${formatMinutes(etaMinutes)} estimated`}
              </span>
              {service.mode !== "walk_in" && (
                <span className="inline-flex items-center gap-1.5 text-muted">
                  <CalendarClock className="h-4 w-4 text-teal" />
                  Slots available
                </span>
              )}
            </div>
          </Link>
        ))}
      </div>

      <Card className="mt-6 border-dashed bg-transparent p-4 shadow-none">
        <p className="text-center text-xs leading-relaxed text-muted">
          Tip: open this page on two tabs and use{" "}
          <span className="font-semibold text-ink">Demo → Simulate a crowd</span> to watch the queue
          update live.
        </p>
      </Card>
    </div>
  );
}
