'use client';

import { useState } from 'react';
import { ArrowRightLeft, BellRing, Check, SkipForward } from 'lucide-react';
import type { MinionConsole, StaffTicket } from '@qless/shared';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Label, Select } from '@/components/ui/input';
import { m } from '@/messages/en';

type Service = MinionConsole['services'][number];

export function ActionBar({
  current,
  services,
  canTransfer,
  pending,
  online,
  onComplete,
  onSkip,
  onRecall,
  onTransfer,
}: {
  current: StaffTicket | null;
  services: Service[];
  canTransfer: boolean;
  pending: boolean;
  online: boolean;
  onComplete: () => void;
  onSkip: () => void;
  onRecall: () => void;
  onTransfer: (toServiceId: string) => void;
}) {
  const [skipOpen, setSkipOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);

  const targets = current ? services.filter((s) => s.id !== current.serviceId) : [];
  const [target, setTarget] = useState<string>('');

  const disabled = pending || !online;
  const noCurrent = !current;

  function confirmSkip() {
    setSkipOpen(false);
    onSkip();
  }

  function confirmTransfer() {
    if (!target) return;
    setTransferOpen(false);
    onTransfer(target);
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Button
          variant="lime"
          disabled={noCurrent || disabled}
          onClick={onComplete}
          className="min-h-16 text-sm"
        >
          <Check className="size-5" aria-hidden />
          {m.minion.complete}
        </Button>
        <Button
          variant="surface"
          disabled={noCurrent || disabled}
          onClick={() => setSkipOpen(true)}
          className="min-h-16 bg-orange text-sm"
        >
          <SkipForward className="size-5" aria-hidden />
          {m.minion.skip}
        </Button>
        <Button
          variant="cyan"
          disabled={noCurrent || disabled}
          onClick={onRecall}
          className="min-h-16 text-sm"
        >
          <BellRing className="size-5" aria-hidden />
          {m.minion.recall}
        </Button>
        <Button
          variant="surface"
          disabled={noCurrent || disabled || !canTransfer || targets.length === 0}
          onClick={() => {
            setTarget(targets[0]?.id ?? '');
            setTransferOpen(true);
          }}
          className="min-h-16 text-sm"
          title={!canTransfer ? 'Transfer is not enabled for your account' : undefined}
        >
          <ArrowRightLeft className="size-5" aria-hidden />
          {m.minion.transfer}
        </Button>
      </div>

      <Dialog
        open={skipOpen}
        onClose={() => setSkipOpen(false)}
        title={`${m.minion.skip} ${current?.tokenLabel ?? ''}`.trim()}
        tone="pink"
        footer={
          <div className="grid grid-cols-2 gap-2">
            <Button variant="surface" onClick={() => setSkipOpen(false)}>
              {m.common.cancel}
            </Button>
            <Button variant="danger" onClick={confirmSkip}>
              {m.minion.skip}
            </Button>
          </div>
        }
      >
        <p className="text-sm font-semibold leading-relaxed">{m.minion.confirmSkip}</p>
        <p className="mt-2 text-xs font-bold uppercase tracking-wide text-ink/50">
          Token {current?.tokenLabel ?? '—'} · {current?.name ?? 'No one'}
        </p>
      </Dialog>

      <Dialog
        open={transferOpen}
        onClose={() => setTransferOpen(false)}
        title={m.minion.transfer}
        description={current ? `${current.tokenLabel} · ${current.name}` : undefined}
        footer={
          <div className="grid grid-cols-2 gap-2">
            <Button variant="surface" onClick={() => setTransferOpen(false)}>
              {m.common.cancel}
            </Button>
            <Button variant="accent" disabled={!target || disabled} onClick={confirmTransfer}>
              {m.minion.transfer}
            </Button>
          </div>
        }
      >
        <Label htmlFor="transfer-target">Move to service</Label>
        <Select id="transfer-target" value={target} onChange={(e) => setTarget(e.target.value)}>
          {targets.length === 0 ? <option value="">No other services</option> : null}
          {targets.map((service) => (
            <option key={service.id} value={service.id}>
              {service.name}
            </option>
          ))}
        </Select>
        <p className="mt-2 text-xs font-medium text-ink/55">The token and queue position are kept.</p>
      </Dialog>
    </>
  );
}
