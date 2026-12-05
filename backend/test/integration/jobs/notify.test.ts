import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, db } from '../../../src/db/client';
import { notifications, pushSubscriptions, tickets } from '../../../src/db/schema';
import { handlers } from '../../../src/jobs/registry';
import { sentJobsLog } from '../../../src/jobs/boss';
import { dispatchNotification, evaluateApproaching, notifyDirect, setAdapter } from '../../../src/notifications/dispatcher';
import { WebPushAdapter } from '../../../src/notifications/adapters/webPush';
import { renderTemplate, spellToken } from '../../../src/notifications/templates';
import { insertBranch, insertCounter, insertService, insertUser } from '../../helpers/factories';
import { resetDb } from '../../helpers/pg';
import { insertTicket } from './_helpers';

describe('notification templates', () => {
  it('renders copy, spells tokens for voice and caps sms at 160', () => {
    expect(renderTemplate('called', { token: 'A-042', counter: 'Counter 2' }).body).toBe('Token A-042: go to Counter 2 now.');
    expect(renderTemplate('called', { token: 'A-042', counter: 'Counter 2' }, 'voice').body).toContain('A 0 4 2');
    expect(spellToken('U-007')).toBe('U 0 0 7');
    const sms = renderTemplate('slot_reminder', { service: 'x'.repeat(300), branch: 'b', time: '10:00' }, 'sms');
    expect(sms.body.length).toBeLessThanOrEqual(160);
    expect(renderTemplate('skipped', { mins: 10 }).body).toContain('within 10 min');
    expect(renderTemplate('skipped', {}).body).not.toContain('{');
  });
});

describe('notifications', () => {
  beforeEach(resetDb);
  afterEach(() => setAdapter('web_push', null));
  afterAll(closeDb);

  async function setup(cfg: object = {}) {
    const branch = await insertBranch();
    const svc = await insertService(branch, {
      tokenPrefix: 'Q',
      config: { mode: 'walk_in', avgServiceMinutes: 10, notifications: { channels: { webPush: true, sms: true, voice: true, whatsapp: false }, approaching: { enabled: true, basis: 'people_ahead', threshold: 1, channels: ['in_app', 'web_push', 'sms'] } }, ...cfg } as never,
    });
    return { branch, svc };
  }
  const rows = (ticketId: string) => db.select().from(notifications).where(eq(notifications.ticketId, ticketId));

  it('notify.evaluate notifies tickets within the threshold exactly once', async () => {
    const { branch, svc } = await setup();
    const u = await insertUser();
    const base = Date.now();
    const ts = [];
    for (let i = 0; i < 4; i++) ts.push(await insertTicket(branch, svc, { userId: u.id, positionKey: base + i }));
    sentJobsLog.length = 0;
    await handlers['notify.evaluate']({ serviceId: svc.id });
    // threshold 1 -> indices 0 and 1
    for (let i = 0; i < 4; i++) {
      const r = await rows(ts[i]!.id);
      expect(r.length).toBe(i <= 1 ? 3 : 0);
    }
    const first = await rows(ts[0]!.id);
    expect(first.find((n) => n.channel === 'in_app')?.status).toBe('sent');
    expect(first.find((n) => n.channel === 'sms')?.status).toBe('pending');
    expect(first[0]!.payload.body).toContain("You're #1");
    expect(sentJobsLog.filter((j) => j.name === 'notify.send')).toHaveLength(4);

    const total = async () => (await db.select().from(notifications)).length;
    const before = await total();
    await handlers['notify.evaluate']({ serviceId: svc.id });
    expect(await total()).toBe(before);
    const [t0] = await db.select().from(tickets).where(eq(tickets.id, ts[0]!.id));
    expect(t0!.approachingNotifiedAt).not.toBeNull();
  });

  it('notify.evaluate honours minutes_ahead basis and channel intersection', async () => {
    const { branch, svc } = await setup({
      notifications: { channels: { webPush: false, sms: false, voice: false, whatsapp: false }, approaching: { enabled: true, basis: 'minutes_ahead', threshold: 10, channels: ['in_app'] } },
    });
    await insertCounter(branch.id, { serviceIds: [svc.id], status: 'open' });
    const base = Date.now();
    const ts = [];
    for (let i = 0; i < 3; i++) ts.push(await insertTicket(branch, svc, { positionKey: base + i }));
    // eta(i) = round((i+.5)*10) -> 5, 15, 25 -> only first
    expect(await evaluateApproaching(svc.id)).toEqual([ts[0]!.id]);
    expect((await rows(ts[0]!.id)).map((n) => n.channel)).toEqual(['in_app']);
  });

  it('notify.direct + notify.send with the mock adapter produce simulated rows', async () => {
    const { branch, svc } = await setup();
    const u = await insertUser();
    const t = await insertTicket(branch, svc, { userId: u.id, status: 'called', lane: null, positionKey: null, phone: u.phone });
    sentJobsLog.length = 0;
    await handlers['notify.direct']({ ticketId: t.id, trigger: 'called' });
    const created = await rows(t.id);
    expect(created.map((n) => n.channel).sort()).toEqual(['in_app', 'sms', 'voice', 'web_push']);
    expect(created.find((n) => n.channel === 'voice')?.payload.body).toContain('Q');
    const sends = sentJobsLog.filter((j) => j.name === 'notify.send');
    expect(sends).toHaveLength(3);
    for (const s of sends) await handlers['notify.send'](s.data as { notificationId: string });
    const after = await rows(t.id);
    expect(after.find((n) => n.channel === 'sms')).toMatchObject({ status: 'simulated', provider: 'mock' });
    expect(after.find((n) => n.channel === 'voice')?.status).toBe('simulated');
    expect(after.find((n) => n.channel === 'in_app')?.status).toBe('sent');
    // idempotent
    const sms = after.find((n) => n.channel === 'sms')!;
    await dispatchNotification(sms.id);
    expect((await db.select().from(notifications).where(eq(notifications.id, sms.id)))[0]!.attempts).toBe(1);
    expect(sms.payload.url).toBe(`/ticket/?id=${t.id}`);
  });

  it('respects onCalled / onSkipped flags and in-app-only triggers', async () => {
    const { branch, svc } = await setup({ notifications: { channels: { webPush: true, sms: true, voice: false, whatsapp: false }, onCalled: false, onSkipped: true } });
    const t = await insertTicket(branch, svc, { status: 'called', lane: null, positionKey: null });
    expect(await notifyDirect(t.id, 'called')).toBe(1);
    expect(await notifyDirect(t.id, 'skipped')).toBe(3);
    expect(await notifyDirect(t.id, 'ended')).toBe(1);
  });

  it('web push without VAPID is skipped; with a sender it sends, and 410 prunes', async () => {
    const { branch, svc } = await setup();
    const u = await insertUser();
    const t = await insertTicket(branch, svc, { userId: u.id, status: 'called', lane: null, positionKey: null });
    await notifyDirect(t.id, 'called');
    const wp = (await rows(t.id)).find((n) => n.channel === 'web_push')!;
    await handlers['notify.send']({ notificationId: wp.id });
    const r = (await db.select().from(notifications).where(eq(notifications.id, wp.id)))[0]!;
    expect(r).toMatchObject({ status: 'skipped', error: 'vapid_not_configured' });

    const [sub] = await db.insert(pushSubscriptions).values({ userId: u.id, endpoint: 'https://push.example/1', p256dh: 'p', auth: 'a' }).returning();
    const vapid = { publicKey: 'pub', privateKey: 'priv', subject: 'mailto:t@example.com' };
    const payloads: string[] = [];
    setAdapter('web_push', new WebPushAdapter({ vapid, sender: async (_s, p) => void payloads.push(p) }));
    await db.update(notifications).set({ status: 'pending' }).where(eq(notifications.id, wp.id));
    await dispatchNotification(wp.id);
    expect((await db.select().from(notifications).where(eq(notifications.id, wp.id)))[0]!.status).toBe('sent');
    expect(JSON.parse(payloads[0]!)).toMatchObject({ url: `/ticket/?id=${t.id}`, tag: `ticket-${t.id}`, renotify: true, requireInteraction: true });

    sentJobsLog.length = 0;
    setAdapter('web_push', new WebPushAdapter({ vapid, sender: async () => { throw Object.assign(new Error('gone'), { statusCode: 410 }); } }));
    await db.update(notifications).set({ status: 'pending' }).where(eq(notifications.id, wp.id));
    await dispatchNotification(wp.id);
    expect(sentJobsLog).toContainEqual(expect.objectContaining({ name: 'push.prune', data: { subscriptionId: sub!.id } }));
    await handlers['push.prune']({ subscriptionId: sub!.id });
    expect(await db.select().from(pushSubscriptions)).toHaveLength(0);
  });

  it('slots.reminder only notifies still-booked tickets', async () => {
    const { branch, svc } = await setup();
    const booked = await insertTicket(branch, svc, { status: 'booked', lane: null, positionKey: null });
    const cancelled = await insertTicket(branch, svc, { status: 'cancelled', lane: null, positionKey: null });
    await handlers['slots.reminder']({ ticketId: booked.id });
    await handlers['slots.reminder']({ ticketId: cancelled.id });
    expect((await rows(booked.id)).every((n) => n.trigger === 'slot_reminder')).toBe(true);
    expect((await rows(booked.id)).length).toBeGreaterThan(0);
    expect(await rows(cancelled.id)).toHaveLength(0);
  });
});
