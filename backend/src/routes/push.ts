import { and, eq } from 'drizzle-orm';
import { db } from '../db/client';
import { pushSubscriptions } from '../db/schema';
import { route, type App } from './_define';

export function registerPushRoutes(app: App): void {
  route(app, 'createPushSubscription', async ({ c, user, body }) => {
    const userAgent = c.req.header('user-agent')?.slice(0, 300) ?? null;
    await db
      .insert(pushSubscriptions)
      .values({ userId: user.id, endpoint: body.endpoint, p256dh: body.keys.p256dh, auth: body.keys.auth, userAgent })
      .onConflictDoUpdate({
        target: pushSubscriptions.endpoint,
        set: { userId: user.id, p256dh: body.keys.p256dh, auth: body.keys.auth, userAgent },
      });
    return undefined;
  });

  route(app, 'deletePushSubscription', async ({ user, body }) => {
    await db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.endpoint, body.endpoint), eq(pushSubscriptions.userId, user.id)));
    return undefined;
  });
}
