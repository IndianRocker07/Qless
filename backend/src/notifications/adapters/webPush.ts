import * as webpush from 'web-push';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { pushSubscriptions } from '../../db/schema';
import { env } from '../../env';
import { sendJob } from '../../jobs/boss';
import { logger } from '../../lib/logger';
import { now } from '../../lib/time';
import type { ChannelAdapter, SendInput, SendResult } from '../dispatcher';

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export type PushSender = (
  sub: { endpoint: string; keys: { p256dh: string; auth: string } },
  payload: string,
  vapid: VapidConfig,
) => Promise<unknown>;

const defaultSender: PushSender = (sub, payload, vapid) =>
  webpush.sendNotification(sub, payload, {
    TTL: 3600,
    vapidDetails: { subject: vapid.subject, publicKey: vapid.publicKey, privateKey: vapid.privateKey },
  });

function envVapid(): VapidConfig | null {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return null;
  return { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT ?? 'mailto:admin@qless.local' };
}

/** Payload per SPEC §11.2. */
export function webPushPayload(n: Pick<SendInput, 'title' | 'body' | 'url' | 'trigger' | 'ticketId'>) {
  return {
    title: n.title,
    body: n.body,
    url: n.url,
    tag: `ticket-${n.ticketId}`,
    renotify: true,
    requireInteraction: n.trigger === 'called',
  };
}

export class WebPushAdapter implements ChannelAdapter {
  readonly channel = 'web_push' as const;
  readonly provider = 'web-push';

  constructor(private readonly opts: { vapid?: VapidConfig | null; sender?: PushSender } = {}) {}

  async send(n: SendInput): Promise<SendResult> {
    const vapid = this.opts.vapid === undefined ? envVapid() : this.opts.vapid;
    if (!vapid) return { status: 'skipped', error: 'vapid_not_configured' };
    if (!n.to.userId) return { status: 'skipped', error: 'no_user' };

    const subs = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, n.to.userId));
    if (!subs.length) return { status: 'skipped', error: 'no_subscription' };

    const sender = this.opts.sender ?? defaultSender;
    const payload = JSON.stringify(webPushPayload(n));
    let ok = 0;
    let lastError: string | undefined;
    for (const s of subs) {
      try {
        await sender({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, vapid);
        ok++;
        await db.update(pushSubscriptions).set({ lastUsedAt: now() }).where(eq(pushSubscriptions.id, s.id));
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await sendJob('push.prune', { subscriptionId: s.id });
          lastError = `subscription_gone_${status}`;
        } else {
          lastError = err instanceof Error ? err.message : String(err);
          logger.warn({ err, subscriptionId: s.id }, 'web push failed');
        }
      }
    }
    if (ok > 0) return { status: 'sent', providerRef: `${ok}/${subs.length}` };
    // Every subscription was gone: nothing to retry.
    if (lastError?.startsWith('subscription_gone')) return { status: 'skipped', error: lastError };
    return { status: 'failed', error: lastError ?? 'unknown' };
  }
}
