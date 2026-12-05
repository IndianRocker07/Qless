import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../src/app';
import { closeDb, db } from '../../../src/db/client';
import { notifications, tickets, users } from '../../../src/db/schema';
import { env } from '../../../src/env';
import { getTimeOffsetMinutes, setTimeOffsetMinutes } from '../../../src/lib/time';
import { notifyDirect } from '../../../src/notifications/dispatcher';
import { insertBranch, insertService } from '../../helpers/factories';
import { resetDb } from '../../helpers/pg';
import { insertTicket } from './_helpers';

const app = createApp();
const post = (path: string, body: unknown) => app.request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

describe('dev routes', () => {
  beforeEach(resetDb);
  afterEach(() => setTimeOffsetMinutes(0));
  afterAll(closeDb);

  it('inbox lists sms/voice/whatsapp/web_push notifications newest first, honouring limit', async () => {
    const branch = await insertBranch();
    const svc = await insertService(branch, { config: { mode: 'walk_in', notifications: { channels: { webPush: true, sms: true, voice: true, whatsapp: false } } } as never });
    const t = await insertTicket(branch, svc, { status: 'called', lane: null, positionKey: null });
    await notifyDirect(t.id, 'called');
    const res = await app.request('/v1/dev/inbox');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: Array<{ channel: string; status: string; payload: { body: string } }> };
    expect(body.items.map((i) => i.channel).sort()).toEqual(['sms', 'voice', 'web_push']);
    expect(body.items.every((i) => i.status === 'pending')).toBe(true);
    const lim = (await (await app.request('/v1/dev/inbox?limit=1')).json()) as { items: unknown[] };
    expect(lim.items).toHaveLength(1);
    expect((await db.select().from(notifications)).length).toBe(4);
  });

  it('time-travel sets the offset and is refused in production', async () => {
    const res = await post('/v1/dev/time-travel', { offsetMinutes: 90 });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { offsetMinutes: number; now: string };
    expect(body.offsetMinutes).toBe(90);
    expect(getTimeOffsetMinutes()).toBe(90);
    expect(Math.abs(new Date(body.now).getTime() - (Date.now() + 90 * 60_000))).toBeLessThan(5000);

    const prev = env.NODE_ENV;
    (env as { NODE_ENV: string }).NODE_ENV = 'production';
    try {
      const r = await post('/v1/dev/time-travel', { offsetMinutes: 5 });
      expect(r.status).toBe(403);
    } finally {
      (env as { NODE_ENV: string }).NODE_ENV = prev;
    }
    expect(getTimeOffsetMinutes()).toBe(90);
  });

  it('simulate creates fake users and joins them', async () => {
    const allDay = { operatingHours: Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, [{ start: '00:00', end: '23:59' }]])) };
    const branch = await insertBranch({ settings: allDay as never });
    const svc = await insertService(branch, { config: { mode: 'walk_in' } as never });
    const res = await post('/v1/dev/simulate', { serviceId: svc.id, count: 3 });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { created: number; ticketIds: string[] };
    expect(body.created).toBe(3);
    expect(await db.select().from(tickets).where(eq(tickets.serviceId, svc.id))).toHaveLength(3);
    const us = (await db.select().from(users)).filter((u) => u.phone.startsWith('+9190000'));
    expect(us).toHaveLength(3);
    expect(us.every((u) => /^\+9190000\d{5}$/.test(u.phone))).toBe(true);
    // spread: first immediately, rest later
    const r2 = await post('/v1/dev/simulate', { serviceId: svc.id, count: 2, spreadSeconds: 60 });
    expect(((await r2.json()) as { created: number }).created).toBe(1);
  });
});
