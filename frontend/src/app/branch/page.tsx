'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Clock3, DoorClosed, ExternalLink, MapPin, Megaphone, MonitorPlay } from 'lucide-react';
import { AppHeader, PageShell } from '@/components/common/page-shell';
import { ErrorState, EmptyState } from '@/components/common/states';
import { Skeleton } from '@/components/ui/skeleton';
import { buttonClasses } from '@/components/ui/button';
import { ServiceCard } from '@/components/user/service-card';
import { BranchOpenChip, nextOpeningLabel, todayHoursLabel } from '@/components/user/branch-hours';
import { api } from '@/lib/api';
import { errorCode, errorMessage } from '@/lib/errors';
import { formatDateShort, titleCase } from '@/lib/format';
import { queryKeys } from '@/lib/queryKeys';
import { useBranchRealtime } from '@/lib/realtime';
import { routes } from '@/lib/routes';
import { useParam } from '@/lib/useParam';
import { m } from '@/messages/en';

function BranchFallback() {
  return (
    <PageShell
      header={
        <AppHeader
          backHref={routes.home}
          backLabel="Home"
          right={<Link href={routes.me} className={buttonClasses({ variant: 'ghost', size: 'sm' })}>My tickets</Link>}
        />
      }
    >
      <div className="mb-5">
        <Skeleton className="mb-3 h-3 w-32" />
        <Skeleton className="mb-2 h-4 w-24" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="mt-2 h-12 w-3/4" />
      </div>
      <div className="space-y-3">
        <Skeleton className="h-36 w-full" />
        <Skeleton className="h-36 w-full" />
      </div>
    </PageShell>
  );
}

function BranchScreen() {
  const slug = useParam('s');
  const queryClient = useQueryClient();

  const branchQuery = useQuery({
    queryKey: queryKeys.branch(slug ?? ''),
    queryFn: () => api.getPublicBranch({ params: { slug: slug ?? '' } }),
    enabled: Boolean(slug),
  });

  const branch = branchQuery.data;

  useBranchRealtime(
    branch?.id,
    () => {
      if (slug) void queryClient.invalidateQueries({ queryKey: queryKeys.branch(slug) });
    },
    Boolean(branch),
  );

  const header = (
    <AppHeader
      backHref={routes.home}
      backLabel="Home"
      right={
        <Link href={routes.me} className={buttonClasses({ variant: 'ghost', size: 'sm' })}>
          My tickets
        </Link>
      }
    />
  );

  if (!slug) {
    return (
      <PageShell header={header}>
        <ErrorState
          title="Branch link is incomplete"
          description="Check the QR code or link you scanned. Branch links look like /branch/?s=csc-demo."
          href={routes.home}
          hrefLabel="Go home"
        />
      </PageShell>
    );
  }

  if (branchQuery.isPending) return <BranchFallback />;

  if (branchQuery.isError || !branch) {
    const notFound = errorCode(branchQuery.error) === 'NOT_FOUND';
    return (
      <PageShell header={header}>
        <ErrorState
          title={notFound ? 'Branch not found' : 'Couldn’t load this branch'}
          description={
            notFound
              ? 'Check the QR code or link again. If someone shared it with you, ask them for a fresh link.'
              : errorMessage(branchQuery.error)
          }
          onRetry={notFound ? undefined : () => void branchQuery.refetch()}
          href={routes.home}
          hrefLabel="Go home"
        />
      </PageShell>
    );
  }

  const mapsHref = `https://www.google.com/maps/search/?api=1&query=${branch.lat},${branch.lng}`;
  const opening = nextOpeningLabel(branch);
  const serviceCount = branch.services.length;

  return (
    <PageShell header={header}>
      <section aria-labelledby="branch-title" className="relative mb-5">
        <span aria-hidden className="absolute -right-1.5 -top-1.5 size-16 border-[3px] border-ink bg-cyan" />
        <div className="relative border-[3px] border-ink bg-surface p-5 shadow-brutal">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="brutal-label">Branch · {titleCase(branch.type)}</p>
            <BranchOpenChip isOpenNow={branch.isOpenNow} />
          </div>
          <h1 id="branch-title" className="brutal-h1 mt-3 text-[2.5rem] sm:text-5xl">
            {branch.name}
          </h1>
          {branch.address ? (
            <a
              href={mapsHref}
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-flex items-start gap-2 text-sm font-semibold leading-snug text-ink/70 underline decoration-2 underline-offset-2 hover:bg-yellow hover:text-ink"
            >
              <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>{branch.address}</span>
              <ExternalLink className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            </a>
          ) : (
            <p className="mt-3 text-sm font-semibold text-ink/45">Address not listed — ask at the entrance.</p>
          )}

          <div className="mt-4 flex items-start gap-2.5 border-t-[3px] border-ink pt-3">
            <Clock3 className="mt-0.5 size-4 shrink-0" aria-hidden />
            <div>
              <p className="brutal-label">Today’s hours</p>
              <p className="mt-0.5 text-sm font-bold">{todayHoursLabel(branch.todayHours)}</p>
            </div>
          </div>

          {!branch.isOpenNow && opening ? (
            <div className="mt-3 flex items-start gap-3 border-[3px] border-ink bg-ink px-3 py-2.5 text-surface">
              <DoorClosed className="mt-0.5 size-4 shrink-0 text-yellow" aria-hidden />
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.14em] text-surface/55">{m.branch.closedNow}</p>
                <p className="mt-0.5 text-xs font-bold leading-snug">{opening}</p>
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {branch.announcement ? (
        <aside
          aria-label={m.branch.announcement}
          className="mb-6 flex items-start gap-3 border-[3px] border-ink bg-yellow p-4 shadow-brutal-sm"
        >
          <Megaphone className="mt-0.5 size-5 shrink-0" aria-hidden />
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-ink/55">{m.branch.announcement}</p>
            <p className="mt-1 text-sm font-bold leading-snug">{branch.announcement.message}</p>
            <p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-ink/40">
              Posted {formatDateShort(branch.announcement.createdAt)}
            </p>
          </div>
        </aside>
      ) : null}

      <section aria-labelledby="services-title">
        <div className="mb-3 flex items-end justify-between gap-3">
          <div>
            <p className="brutal-label">Service directory</p>
            <h2 id="services-title" className="brutal-h2 mt-0.5 text-2xl">
              {m.branch.services}
            </h2>
          </div>
          <span className="brutal-chip bg-surface">
            {serviceCount} {serviceCount === 1 ? 'service' : 'services'}
          </span>
        </div>

        {serviceCount === 0 ? (
          <EmptyState
            title="No services listed yet"
            description="This branch hasn’t published its services. Ask at the counter or check back shortly."
            action={
              <Link href={routes.home} className={buttonClasses({ variant: 'accent' })}>
                {m.common.getStarted}
              </Link>
            }
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {branch.services.map((service) => (
              <ServiceCard key={service.id} slug={branch.slug} service={service} />
            ))}
          </div>
        )}
      </section>

      <Link
        href={routes.display(branch.slug)}
        className="brutal-card-hover mt-5 flex items-center gap-3 bg-ink p-4 text-surface"
      >
        <span className="grid size-10 shrink-0 place-items-center border-[3px] border-surface">
          <MonitorPlay className="size-5 text-yellow" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-[9px] font-black uppercase tracking-[0.18em] text-surface/50">Waiting-hall screen</p>
          <p className="font-display text-lg font-black uppercase leading-none tracking-tight text-yellow">
            {m.branch.displayLink}
          </p>
        </div>
        <ArrowRight className="ml-auto size-5 shrink-0" aria-hidden />
      </Link>

      <p className="mt-5 flex items-center justify-center gap-2 text-[9px] font-black uppercase tracking-[0.18em] text-ink/40">
        <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-lime" />
        Live queue · updates automatically
      </p>
    </PageShell>
  );
}

export default function BranchPage() {
  return (
    <Suspense fallback={<BranchFallback />}>
      <BranchScreen />
    </Suspense>
  );
}
