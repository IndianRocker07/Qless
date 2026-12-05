import { and, eq } from 'drizzle-orm';
import type { Me } from '@qless/shared';
import { db } from '../db/client';
import { branches, staff, users } from '../db/schema';
import { AppError } from '../lib/errors';
import { now } from '../lib/time';
import { invalidateUserCache } from '../middleware/auth';
import { route, type App } from './_define';

async function loadMe(userId: string): Promise<Me> {
  const [u] = await db.select().from(users).where(eq(users.id, userId));
  if (!u) throw new AppError('AUTH_REQUIRED');
  const memberships = await db
    .select({ branchId: staff.branchId, branchName: branches.name, role: staff.role })
    .from(staff)
    .innerJoin(branches, eq(branches.id, staff.branchId))
    .where(and(eq(staff.userId, userId), eq(staff.status, 'active')));
  return { id: u.id, phone: u.phone, name: u.name, staffMemberships: memberships };
}

export function registerMeRoutes(app: App): void {
  route(app, 'getMe', async ({ user }) => loadMe(user.id));

  route(app, 'updateMe', async ({ user, body }) => {
    await db.update(users).set({ name: body.name.trim(), updatedAt: now() }).where(eq(users.id, user.id));
    invalidateUserCache(user.id);
    return loadMe(user.id);
  });
}
