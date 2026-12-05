import { and, eq, or, inArray } from 'drizzle-orm';
import type { Context, MiddlewareHandler } from 'hono';
import { ADMIN_PERMISSIONS, type MinionPermissions } from '@qless/shared';
import { db } from '../db/client';
import { branches, staff } from '../db/schema';
import { AppError } from '../lib/errors';
import type { AppEnv, StaffCtx } from '../types';
import { authenticate } from './auth';

export interface StaffRequirement {
  /** 'admin' => admin only; 'minion' => minion or admin. Omit => any active staff. */
  role?: 'admin' | 'minion';
  permission?: keyof MinionPermissions;
}

/**
 * Resolve the caller's staff membership (§12.2). Uses X-Branch-Id, or the only membership.
 * First login by an invited phone links the staff row to the user and activates it.
 */
export async function resolveStaff(c: Context<AppEnv>, req: StaffRequirement = {}): Promise<StaffCtx> {
  const user = await authenticate(c);
  let rows = await db
    .select({ s: staff, active: branches.isActive })
    .from(staff)
    .innerJoin(branches, eq(branches.id, staff.branchId))
    .where(and(or(eq(staff.userId, user.id), eq(staff.phone, user.phone)), inArray(staff.status, ['active', 'invited'])));
  rows = rows.filter((r) => r.active);

  // Link + activate invited rows on first login.
  const toLink = rows.filter((r) => r.s.userId === null || r.s.status === 'invited').map((r) => r.s.id);
  if (toLink.length) {
    await db.update(staff).set({ userId: user.id, status: 'active', updatedAt: new Date() }).where(inArray(staff.id, toLink));
    rows = rows.map((r) => (toLink.includes(r.s.id) ? { ...r, s: { ...r.s, userId: user.id, status: 'active' as const } } : r));
  }
  const members = rows.map((r) => r.s).filter((s) => s.status === 'active');
  if (!members.length) throw new AppError('NOT_STAFF');

  const wanted = c.req.header('x-branch-id');
  let chosen = wanted ? members.find((m) => m.branchId === wanted) : undefined;
  if (wanted && !chosen) throw new AppError('FORBIDDEN');
  if (!chosen) {
    if (members.length > 1) {
      throw new AppError('VALIDATION_FAILED', { message: 'X-Branch-Id header required (multiple branch memberships)', branchIds: members.map((m) => m.branchId) });
    }
    chosen = members[0]!;
  }

  const ctx: StaffCtx = {
    id: chosen.id,
    branchId: chosen.branchId,
    role: chosen.role,
    permissions: chosen.role === 'admin' ? ADMIN_PERMISSIONS : chosen.permissions,
    userId: user.id,
    name: chosen.name,
  };
  if (req.role === 'admin' && ctx.role !== 'admin') throw new AppError('FORBIDDEN');
  if (req.permission && ctx.role !== 'admin' && !ctx.permissions[req.permission]) throw new AppError('FORBIDDEN', { permission: req.permission });
  c.set('staff', ctx);
  c.set('branchId', ctx.branchId);
  return ctx;
}

export const requireStaff = (req: StaffRequirement = {}): MiddlewareHandler<AppEnv> => async (c, next) => {
  await resolveStaff(c, req);
  await next();
};
