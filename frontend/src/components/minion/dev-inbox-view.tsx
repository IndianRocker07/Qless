'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bell,
  Inbox,
  MessageCircle,
  MessageSquare,
  PhoneCall,
  Plus,
  RefreshCw,
  Wrench,
} from 'lucide-react';
import type { DevInboxItem, NotifChannel, NotifStatus } from '@qless/shared';
import { api } from '@/lib/api';
import { env, isDemo } from '@/lib/env';
import { errorMessage } from '@/lib/errors';
import { formatTime, titleCase } from '@/lib/format';
import { queryKeys } from '@/lib/queryKeys';
import { routes } from '@/lib/routes';
import { AppHeader, PageShell, SectionTitle } from '@/components/common/page-shell';
import { EmptyState, ErrorState } from '@/components/common/states';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button, Spinner } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { m } from '@/messages/en';

const channelMeta: Record<NotifChannel, { label: string; Icon: typeof MessageSquare }> = {
  sms: { label: 'SMS', Icon: MessageSquare },
  voice: { label: 'Voice call', Icon: PhoneCall },
  whatsapp: { label: 'WhatsApp', Icon: MessageCircle },
  web_push: { label: 'Web push', Icon: Bell },
  in_app: { label: 'In-app', Icon: Inbox },
};

const statusTone: Record<NotifStatus, BadgeTone> = {
  pending: 'yellow',
  sent: 'lime',
  failed: 'red',
  simulated: 'cyan',
  skipped: 'neutral',
};

export function DevInboxView() {
  const { toast } = useToast();
  const devOn = env.devTools || isDemo;
  const [serviceId, setServiceId] = useState('');
  const [busy, setBusy] = useState(false);
  const [simulateAvailable, setSimulateAvailable] = useState(true);

  const inbox = useQuery({
    queryKey: queryKeys.devInbox,
    queryFn: () => api.devInbox({ query: { limit: 50 } }),
    enabled: devOn,
    retry: false,
    refetchInterval: 5_000,
  });

  if (!devOn) {
    return (
      <PageShell header={<AppHeader backHref={routes.home} right={<Badge tone="ink">DEV</Badge>} />}>
        <div className="brutal-card mx-auto max-w-md bg-surface p-6 text-center">
          <div className="mx-auto mb-4 grid size-12 place-items-center border-[3px] border-ink bg-orange shadow-brutal-sm">
            <Wrench className="size-6" aria-hidden />
          </div>
          <h1 className="brutal-h2 text-2xl">Dev tools are off</h1>
          <p className="mt-2 text-sm font-medium leading-snug text-ink/60">
            This inbox only exists in development. Set <code className="border-2 border-ink bg-paper px-1 font-mono text-xs">NEXT_PUBLIC_DEV_TOOLS=true</code>{' '}
            to inspect simulated notifications.
          </p>
          <Link href={routes.home} className="mt-4 inline-block border-b-2 border-ink text-[11px] font-black uppercase tracking-wide hover:bg-yellow">
            Back to home
          </Link>
        </div>
      </PageShell>
    );
  }

  const items = inbox.data?.items ?? [];

  async function simulate() {
    if (busy) return;
    setBusy(true);
    try {
      let target = serviceId.trim();
      if (!target) {
        const branch = await api.getPublicBranch({ params: { slug: 'csc-demo' } });
        target = branch.services[0]?.id ?? '';
        if (!target) throw new Error('No services found on csc-demo');
      }
      const result = await api.devSimulate({ body: { serviceId: target, count: 5 } });
      toast({ title: m.dev.simulated, description: `${result.created} tickets added to the queue.`, tone: 'success' });
      setServiceId('');
      await inbox.refetch();
    } catch (err) {
      toast({ title: 'Could not simulate a crowd', description: errorMessage(err), tone: 'error' });
      if (!serviceId.trim()) setSimulateAvailable(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageShell header={<AppHeader backHref={routes.home} right={<Badge tone="ink">DEV</Badge>} />}>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="brutal-h1">{m.dev.inbox}</h1>
          <p className="mt-2 max-w-lg text-sm font-semibold leading-snug text-ink/60">{m.dev.inboxHint}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone="orange">Dev only</Badge>
          <Button size="sm" variant="surface" onClick={() => void inbox.refetch()} disabled={inbox.isFetching}>
            <RefreshCw className={inbox.isFetching ? 'size-4 animate-spin' : 'size-4'} aria-hidden />
            Refresh
          </Button>
        </div>
      </div>

      {simulateAvailable ? (
        <div className="brutal-card-flat mb-5 bg-surface p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1">
              <Label htmlFor="simulate-service">Service ID (optional)</Label>
              <Input
                id="simulate-service"
                value={serviceId}
                onChange={(e) => setServiceId(e.target.value)}
                placeholder="Leave blank to use the first csc-demo service"
                autoComplete="off"
                spellCheck={false}
                className="font-mono text-sm"
              />
              <p className="mt-1.5 text-[11px] font-medium text-ink/50">{m.dev.simulateHint}</p>
            </div>
            <Button variant="accent" disabled={busy} onClick={() => void simulate()} className="min-h-12 shrink-0">
              {busy ? <Spinner className="size-4" /> : <Plus className="size-4" aria-hidden />}
              {m.dev.simulate}
            </Button>
          </div>
        </div>
      ) : null}

      <SectionTitle right={<span className="brutal-chip bg-surface">{items.length}</span>}>Inbox</SectionTitle>

      {inbox.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="brutal-card-flat h-44 bg-surface" />
          ))}
        </div>
      ) : inbox.isError ? (
        <ErrorState
          title="The inbox didn’t load"
          description={errorMessage(inbox.error)}
          onRetry={() => void inbox.refetch()}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Inbox className="size-6" aria-hidden />}
          title={m.dev.empty}
          description="Notifications appear here as the queue moves."
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {items.map((item) => (
            <NotificationCard key={item.id} item={item} />
          ))}
        </div>
      )}

      <p className="mt-6 text-center text-[10px] font-black uppercase tracking-[0.2em] text-ink/35">
        Polling every 5 seconds · {items.length} items
      </p>
    </PageShell>
  );
}

function NotificationCard({ item }: { item: DevInboxItem }) {
  const meta = channelMeta[item.channel];
  const Icon = meta.Icon;

  return (
    <article className="brutal-card-flat bg-surface p-3 shadow-brutal-sm">
      <header className="flex items-center gap-2">
        <span className="grid size-9 shrink-0 place-items-center border-[3px] border-ink bg-cyan">
          <Icon className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[11px] font-black uppercase leading-tight tracking-wide">{meta.label}</p>
          <p className="truncate text-[10px] font-bold uppercase tracking-wide text-ink/45">{titleCase(item.trigger)}</p>
        </div>
        <Badge tone={statusTone[item.status]}>{item.status}</Badge>
      </header>

      <div className="mt-2 border-[3px] border-ink bg-paper p-3">
        <p className="text-sm font-black leading-tight">{item.payload.title}</p>
        <p className="mt-1 text-xs font-medium leading-snug text-ink/65">{item.payload.body}</p>
      </div>

      <footer className="mt-2 flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wide text-ink/40">
        <span className="truncate">{item.provider ?? 'mock'}</span>
        <span className="shrink-0">{formatTime(item.createdAt)}</span>
      </footer>
    </article>
  );
}
