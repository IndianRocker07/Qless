import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import type { ServiceSummary } from '@qless/shared';
import { ServiceStatusPill } from '@/components/common/status-pill';
import { routes } from '@/lib/routes';
import { m } from '@/messages/en';
import { ModeBadge, modeLabel } from './mode-badge';

export function ServiceCard({ slug, service }: { slug: string; service: ServiceSummary }) {
  return (
    <Link
      href={routes.service(slug, service.id)}
      aria-label={`${service.name} — ${modeLabel(service.mode)}`}
      className="brutal-card-hover group grid grid-cols-[4.5rem_1fr] overflow-hidden"
    >
      <div className="flex flex-col items-center justify-center gap-1 border-r-[3px] border-ink bg-yellow px-2 py-4">
        <span className="token-type text-2xl font-black leading-none">{service.tokenPrefix}</span>
        <span className="text-[8px] font-black uppercase tracking-[0.16em] text-ink/50">token</span>
      </div>
      <div className="min-w-0 p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="min-w-0 text-[17px] font-black uppercase leading-[1.05] tracking-tight">{service.name}</h3>
          <ArrowUpRight className="mt-0.5 size-4 shrink-0 text-ink/30 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-ink" aria-hidden />
        </div>
        {service.description ? (
          <p className="mt-1 line-clamp-1 text-xs font-medium text-ink/55">{service.description}</p>
        ) : null}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <ModeBadge mode={service.mode} />
          <ServiceStatusPill status={service.status} />
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-x-4 gap-y-1 border-t-[2px] border-dashed border-ink/15 pt-2.5">
          <span className="inline-flex items-baseline gap-1">
            <strong className="token-type text-lg font-black leading-none">{service.waitingCount ?? '—'}</strong>
            <span className="text-[9px] font-black uppercase tracking-wide text-ink/45">{m.branch.waiting}</span>
          </span>
          {service.etaMinutes !== null ? (
            <span className="inline-flex items-baseline gap-1">
              <strong className="text-sm font-black leading-none">~{Math.round(service.etaMinutes)} min</strong>
              <span className="text-[9px] font-black uppercase tracking-wide text-ink/45">est.</span>
            </span>
          ) : null}
        </div>
      </div>
    </Link>
  );
}
