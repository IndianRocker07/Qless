import { randomUUID } from 'node:crypto';
import { desc, inArray, like } from 'drizzle-orm';
import { db } from '../db/client';
import { notifications, users } from '../db/schema';
import { env } from '../env';
import { AppError } from '../lib/errors';
import { logger } from '../lib/logger';
import { now, setTimeOffsetMinutes } from '../lib/time';
import { createTicket } from '../usecases/tickets';
import { route, type App } from './_define';

const FIRST_NAMES = ['Aarav', 'Diya', 'Vivaan', 'Ananya', 'Rohan', 'Ishita', 'Karthik', 'Meera', 'Arjun', 'Priya', 'Sanjay', 'Lakshmi', 'Rahul', 'Divya', 'Manoj', 'Neha'];
const LAST_NAMES = ['Sharma', 'Iyer', 'Reddy', 'Nair', 'Gowda', 'Patel', 'Rao', 'Menon', 'Das', 'Kumar', 'Singh', 'Shetty'];
const PHONE_PREFIX = '+9190000';

/** Create `count` fake users with unused `+9190000xxxxx` phones. */
async function createFakeUsers(count: number): Promise<Array<{ id: string; name: string }>> {
  const taken = new Set((await db.select({ phone: users.phone }).from(users).where(like(users.phone, `${PHONE_PREFIX}%`))).map((r) => r.phone));
  const rows: Array<{ id: string; phone: string; name: string }> = [];
  let cursor = Math.floor(Math.random() * 90_000);
  while (rows.length < count) {
    const phone = `${PHONE_PREFIX}${String(cursor++ % 100_000).padStart(5, '0')}`;
    if (taken.has(phone)) continue;
    taken.add(phone);
    const i = rows.length;
    rows.push({
      id: randomUUID(),
      phone,
      name: `${FIRST_NAMES[Math.floor(Math.random() * FIRST_NAMES.length)]} ${LAST_NAMES[(i + Math.floor(Math.random() * LAST_NAMES.length)) % LAST_NAMES.length]}`,
    });
  }
  await db.insert(users).values(rows);
  return rows.map((r) => ({ id: r.id, name: r.name }));
}

export function registerDevRoutes(app: App): void {
  route(app, 'devInbox', async ({ query }) => {
    const rows = await db
      .select()
      .from(notifications)
      .where(inArray(notifications.channel, ['sms', 'voice', 'whatsapp', 'web_push']))
      .orderBy(desc(notifications.createdAt))
      .limit(query.limit ?? 50);
    return {
      items: rows.map((n) => ({
        id: n.id,
        ticketId: n.ticketId,
        userId: n.userId,
        channel: n.channel,
        trigger: n.trigger,
        status: n.status,
        provider: n.provider,
        payload: { ...n.payload },
        createdAt: n.createdAt.toISOString(),
      })),
    };
  });

  route(app, 'devSimulate', async ({ body }) => {
    const fakeUsers = await createFakeUsers(body.count);
    const spread = body.spreadSeconds ?? 0;
    const join = (userId: string) =>
      createTicket({ userId, body: { type: 'walk_in', serviceId: body.serviceId, docsAcknowledged: true }, bypassGeofence: true, bypassRateLimit: true });

    const ticketIds: string[] = [];
    let firstError: unknown;
    const immediate = spread > 0 ? 1 : fakeUsers.length;
    for (const u of fakeUsers.slice(0, immediate)) {
      try {
        ticketIds.push((await join(u.id)).id);
      } catch (err) {
        firstError ??= err;
        logger.warn({ err }, 'dev simulate join failed');
      }
    }
    if (!ticketIds.length && firstError) {
      if (firstError instanceof AppError) throw firstError;
      throw new AppError('INTERNAL', undefined, firstError instanceof Error ? firstError.message : undefined);
    }
    // Remaining joins are staggered in the background so the response is not blocked.
    const rest = fakeUsers.slice(immediate);
    rest.forEach((u, i) => {
      const timer = setTimeout(
        () => {
          join(u.id).catch((err) => logger.warn({ err }, 'dev simulate staggered join failed'));
        },
        Math.round(((i + 1) * spread * 1000) / Math.max(1, rest.length)),
      );
      timer.unref();
    });
    return { created: ticketIds.length, ticketIds };
  });

  route(app, 'devTimeTravel', async ({ body }) => {
    if (env.NODE_ENV === 'production') throw new AppError('FORBIDDEN');
    setTimeOffsetMinutes(body.offsetMinutes);
    return { offsetMinutes: body.offsetMinutes, now: now().toISOString() };
  });
}
