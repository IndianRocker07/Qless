import { and, eq, isNull } from 'drizzle-orm';
import { etaMinutes, localParts, type NotifChannel, type NotifTrigger, type ServiceConfig } from '@qless/shared';
import { db, type DbLike } from '../db/client';
import { branches, counters, notifications, services, slotWindows, tickets, type BranchRow, type NotificationPayload, type ServiceRow, type TicketRow } from '../db/schema';
import { withTx } from '../db/tx';
import { logger } from '../lib/logger';
import { now } from '../lib/time';
import { countActiveCountersForService, getProjectedOrder } from '../repo/queue';
import { MockAdapter } from './adapters/mock';
import { WebPushAdapter } from './adapters/webPush';
import { renderTemplate, type TemplateVars } from './templates';

/** SPEC §11.1 */
export interface SendInput {
  to: { userId?: string; phone?: string };
  title: string;
  body: string;
  url: string;
  trigger: NotifTrigger;
  ticketId: string;
}
export interface SendResult {
  status: 'sent' | 'simulated' | 'failed' | 'skipped';
  providerRef?: string;
  error?: string;
}
export interface ChannelAdapter {
  channel: NotifChannel;
  provider: string;
  send(n: SendInput): Promise<SendResult>;
}

export const MAX_SEND_ATTEMPTS = 3;

// ---- adapter registry --------------------------------------------------------------------------------------
const overrides = new Map<NotifChannel, ChannelAdapter>();
const cache = new Map<NotifChannel, ChannelAdapter>();

/** Tests: replace (or with null, restore) the adapter for a channel. */
export function setAdapter(channel: NotifChannel, adapter: ChannelAdapter | null): void {
  if (adapter) overrides.set(channel, adapter);
  else overrides.delete(channel);
}

/** `in_app` has no adapter (it is the realtime event + UI). Only `mock` providers exist in Phase 1. */
export function getAdapter(channel: NotifChannel): ChannelAdapter | null {
  const o = overrides.get(channel);
  if (o) return o;
  if (channel === 'in_app') return null;
  let a = cache.get(channel);
  if (!a) {
    a = channel === 'web_push' ? new WebPushAdapter() : new MockAdapter(channel);
    cache.set(channel, a);
  }
  return a;
}

// ---- channel selection -------------------------------------------------------------------------------------
/** Channels enabled for a service (in_app is always on). */
export function enabledChannels(cfg: ServiceConfig): NotifChannel[] {
  const c = cfg.notifications.channels;
  const out: NotifChannel[] = ['in_app'];
  if (c.webPush) out.push('web_push');
  if (c.sms) out.push('sms');
  if (c.voice) out.push('voice');
  if (c.whatsapp) out.push('whatsapp');
  return out;
}

/** Channels to use for a direct trigger, honouring the trigger-specific flags. Empty = do not notify. */
export function channelsForDirect(cfg: ServiceConfig, trigger: NotifTrigger): NotifChannel[] {
  if ((trigger === 'called' || trigger === 'recalled') && !cfg.notifications.onCalled) return ['in_app'];
  if (trigger === 'skipped' && !cfg.notifications.onSkipped) return ['in_app'];
  // PRD §9: "Removed / expired" is in-app only.
  if (trigger === 'ended') return ['in_app'];
  return enabledChannels(cfg);
}

export const ticketUrl = (ticketId: string): string => `/ticket/?id=${ticketId}`;

// ---- template variables ------------------------------------------------------------------------------------
const fmtTime = (d: Date, tz: string): string => {
  const p = localParts(d, tz);
  return `${String(Math.floor(p.minutes / 60)).padStart(2, '0')}:${String(p.minutes % 60).padStart(2, '0')}`;
};
const fmtDate = (d: Date, tz: string): string => new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).format(d);

export interface TicketContext {
  ticket: TicketRow;
  service: ServiceRow;
  branch: BranchRow;
}

export async function loadTicketContext(dbl: DbLike, ticketId: string): Promise<TicketContext | null> {
  const [r] = await dbl
    .select({ ticket: tickets, service: services, branch: branches })
    .from(tickets)
    .innerJoin(services, eq(services.id, tickets.serviceId))
    .innerJoin(branches, eq(branches.id, tickets.branchId))
    .where(eq(tickets.id, ticketId));
  return r ?? null;
}

export async function buildTemplateVars(dbl: DbLike, ctx: TicketContext, extra: Partial<TemplateVars> = {}): Promise<TemplateVars> {
  const { ticket, service, branch } = ctx;
  const tz = branch.timezone;
  const vars: TemplateVars = {
    token: ticket.tokenLabel,
    branch: branch.name,
    service: service.name,
    mins: service.config.noShow.policy === 'grace' ? service.config.noShow.graceMinutes : '',
  };
  if (ticket.counterId) {
    const [c] = await dbl.select({ name: counters.name }).from(counters).where(eq(counters.id, ticket.counterId));
    if (c) vars.counter = c.name;
  }
  if (ticket.slotWindowId) {
    const [w] = await dbl.select().from(slotWindows).where(eq(slotWindows.id, ticket.slotWindowId));
    if (w) {
      vars.time = fmtTime(w.startsAt, tz);
      vars.date = fmtDate(w.startsAt, tz);
      vars.window = `${fmtTime(w.startsAt, tz)}-${fmtTime(w.endsAt, tz)}`;
    }
  }
  if (ticket.status === 'waiting') {
    const order = await getProjectedOrder(dbl, service);
    const idx = order.findIndex((t) => t.id === ticket.id);
    if (idx >= 0) {
      vars.position = idx + 1;
      vars.eta = etaMinutes(idx, service.config.avgServiceMinutes, await countActiveCountersForService(dbl, service.id));
    }
  }
  return { ...vars, ...extra };
}

export function buildPayload(trigger: NotifTrigger, channel: NotifChannel, vars: TemplateVars, ticketId: string): NotificationPayload {
  const { title, body } = renderTemplate(trigger, vars, channel);
  return { title, body, url: ticketUrl(ticketId), vars: { ...vars } };
}

// ---- notify.direct -----------------------------------------------------------------------------------------
/** Create notification rows (+ notify.send jobs) for a direct trigger. Returns the number of rows created. */
export async function notifyDirect(ticketId: string, trigger: NotifTrigger): Promise<number> {
  const ctx = await loadTicketContext(db, ticketId);
  if (!ctx) return 0;
  const channels = channelsForDirect(ctx.service.config, trigger);
  const vars = await buildTemplateVars(db, ctx);
  return withTx(async (tx, fx) => {
    let n = 0;
    for (const channel of channels) {
      const [row] = await tx
        .insert(notifications)
        .values({
          ticketId,
          userId: ctx.ticket.userId,
          channel,
          trigger,
          status: channel === 'in_app' ? 'sent' : 'pending',
          payload: buildPayload(trigger, channel, vars, ticketId),
          ...(channel === 'in_app' ? { sentAt: now() } : {}),
        })
        .returning({ id: notifications.id });
      n++;
      if (channel !== 'in_app') fx.job('notify.send', { notificationId: row!.id });
    }
    return n;
  });
}

// ---- notify.send -------------------------------------------------------------------------------------------
/**
 * Dispatch one notification through its adapter and record the outcome.
 * Idempotent: only `pending` / `failed` rows are sent. Returns the final status (or null if the row is missing).
 */
export async function dispatchNotification(notificationId: string): Promise<{ status: string; attempts: number } | null> {
  const [row] = await db
    .select({ n: notifications, phone: tickets.phone, ticketUserId: tickets.userId })
    .from(notifications)
    .innerJoin(tickets, eq(tickets.id, notifications.ticketId))
    .where(eq(notifications.id, notificationId));
  if (!row) return null;
  const n = row.n;
  if (n.status !== 'pending' && n.status !== 'failed') return { status: n.status, attempts: n.attempts };

  if (n.channel === 'in_app') {
    await db.update(notifications).set({ status: 'sent', sentAt: now() }).where(eq(notifications.id, n.id));
    return { status: 'sent', attempts: n.attempts };
  }

  const adapter = getAdapter(n.channel);
  const attempts = n.attempts + 1;
  let result: SendResult;
  try {
    if (!adapter) throw new Error(`no adapter for channel ${n.channel}`);
    const to: SendInput['to'] = {};
    const userId = n.userId ?? row.ticketUserId;
    if (userId) to.userId = userId;
    if (row.phone) to.phone = row.phone;
    result = await adapter.send({
      to,
      title: n.payload.title,
      body: n.payload.body,
      url: n.payload.url ?? ticketUrl(n.ticketId),
      trigger: n.trigger,
      ticketId: n.ticketId,
    });
  } catch (err) {
    logger.warn({ err, notificationId }, 'adapter threw');
    result = { status: 'failed', error: err instanceof Error ? err.message : String(err) };
  }

  await db
    .update(notifications)
    .set({
      status: result.status,
      attempts,
      provider: adapter?.provider ?? null,
      providerRef: result.providerRef ?? null,
      error: result.error ?? null,
      sentAt: result.status === 'sent' || result.status === 'simulated' ? now() : null,
    })
    .where(eq(notifications.id, n.id));
  return { status: result.status, attempts };
}

// ---- notify.evaluate (SPEC 7.13) ---------------------------------------------------------------------------
/** Notify waiting tickets that have come within the approaching threshold. Idempotent. Returns notified ticket ids. */
export async function evaluateApproaching(serviceId: string): Promise<string[]> {
  const [svc] = await db.select({ service: services, branch: branches }).from(services).innerJoin(branches, eq(branches.id, services.branchId)).where(eq(services.id, serviceId));
  if (!svc) return [];
  const cfg = svc.service.config;
  const appr = cfg.notifications.approaching;
  if (!appr.enabled) return [];

  const order = await getProjectedOrder(db, svc.service);
  const active = await countActiveCountersForService(db, serviceId);
  const allowed = new Set(enabledChannels(cfg));
  const channels = [...new Set(appr.channels)].filter((c) => allowed.has(c));
  const notified: string[] = [];

  for (let i = 0; i < order.length; i++) {
    const t = order[i]!;
    if (t.approachingNotifiedAt) continue;
    const cond = appr.basis === 'people_ahead' ? i <= appr.threshold : etaMinutes(i, cfg.avgServiceMinutes, active) <= appr.threshold;
    if (!cond) continue;

    const did = await withTx(async (tx, fx) => {
      const [claimed] = await tx
        .update(tickets)
        .set({ approachingNotifiedAt: now() })
        .where(and(eq(tickets.id, t.id), isNull(tickets.approachingNotifiedAt), eq(tickets.status, 'waiting')))
        .returning({ id: tickets.id });
      if (!claimed) return false;
      const vars: TemplateVars = {
        token: t.tokenLabel,
        branch: svc.branch.name,
        service: svc.service.name,
        position: i + 1,
        eta: etaMinutes(i, cfg.avgServiceMinutes, active),
      };
      for (const channel of channels) {
        const [row] = await tx
          .insert(notifications)
          .values({
            ticketId: t.id,
            userId: t.userId,
            channel,
            trigger: 'approaching',
            status: channel === 'in_app' ? 'sent' : 'pending',
            payload: buildPayload('approaching', channel, vars, t.id),
            ...(channel === 'in_app' ? { sentAt: now() } : {}),
          })
          .returning({ id: notifications.id });
        if (channel !== 'in_app') fx.job('notify.send', { notificationId: row!.id });
      }
      return true;
    });
    if (did) notified.push(t.id);
  }
  return notified;
}
