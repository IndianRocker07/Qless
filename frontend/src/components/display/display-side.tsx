'use client';

import type { DisplayBoard } from '@qless/shared';
import { QrCode } from '@/components/common/qr-code';
import { m } from '@/messages/en';

export function UpNextColumn({ services }: { services: DisplayBoard['upNext'] }) {
  return (
    <section className="border-[3px] border-surface/60 bg-surface/[0.03]" aria-label={m.display.upNext}>
      <div className="flex items-center justify-between gap-3 border-b-[3px] border-surface/60 px-4 py-2.5">
        <h2 className="font-display text-[clamp(1rem,1.6vw,1.5rem)] font-black uppercase tracking-[0.18em] text-cyan">
          {m.display.upNext}
        </h2>
        <span className="text-[10px] font-black uppercase tracking-[0.25em] text-surface/40">
          {services.length} {services.length === 1 ? 'service' : 'services'}
        </span>
      </div>

      {services.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm font-bold uppercase tracking-wide text-surface/40">No one waiting.</p>
      ) : (
        <div className="divide-y-[3px] divide-surface/30">
          {services.map((service) => (
            <div key={service.serviceId} className="px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-xs font-black uppercase leading-tight tracking-wide text-surface/80">
                  {service.serviceName}
                </p>
                <span className="shrink-0 text-[10px] font-black uppercase tracking-[0.2em] text-surface/35">
                  {service.tokens.length}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {service.tokens.length === 0 ? (
                  <span className="text-xs font-bold text-surface/30">—</span>
                ) : (
                  service.tokens.map((token) => (
                    <span
                      key={token.tokenLabel}
                      className="inline-flex items-center gap-2 border-2 border-surface/55 bg-surface/[0.06] px-2 py-1"
                    >
                      <span className="token-type text-[clamp(1.1rem,1.5vw,1.75rem)] font-black leading-none text-yellow">{token.tokenLabel}</span>
                      <span className="text-[clamp(0.7rem,0.85vw,0.95rem)] font-bold leading-none text-surface/60">{token.displayName}</span>
                    </span>
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function JoinPanel({ joinUrl }: { joinUrl: string }) {
  return (
    <section className="flex flex-col items-center gap-4 border-[3px] border-surface bg-yellow p-4 text-ink sm:flex-row">
      <QrCode value={joinUrl} size={168} alt="QR code to join the queue" className="border-ink" />
      <div className="min-w-0 text-center sm:text-left">
        <p className="font-display text-[clamp(1.15rem,1.7vw,1.8rem)] font-black uppercase leading-[0.95] tracking-tight">
          {m.display.scanToJoin}
        </p>
        <p className="mt-2 text-[10px] font-black uppercase tracking-[0.16em] text-ink/55">
          Point your camera · no app needed
        </p>
        <p className="mt-1 break-all font-mono text-[10px] font-bold text-ink/45">{joinUrl}</p>
      </div>
    </section>
  );
}
