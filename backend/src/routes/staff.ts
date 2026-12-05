import { and, asc, eq, inArray, or } from 'drizzle-orm';
import { ADMIN_PERMISSIONS as ADMIN } from '@qless/shared';
import { db } from '../db/client';
import { branches, counters, staff, staffCounters } from '../db/schema';
import { AppError } from '../lib/errors';
import { route, type App } from './_define';

export function registerStaffRoutes(app: App): void {
  route(app, 'getStaffMe', async ({ user }) => {
    let rows = await db
      .select({ s: staff, b: branches })
      .from(staff)
      .innerJoin(branches, eq(branches.id, staff.branchId))
      .where(and(or(eq(staff.userId, user.id), eq(staff.phone, user.phone)), inArray(staff.status, ['active', 'invited'])));
    rows = rows.filter((r) => r.b.isActive);

    // Side effect: link invited rows by phone and activate them.
    const toLink = rows.filter((r) => r.s.userId === null || r.s.status === 'invited').map((r) => r.s.id);
    if (toLink.length) {
      await db.update(staff).set({ userId: user.id, status: 'active', updatedAt: new Date() }).where(inArray(staff.id, toLink));
      rows = rows.map((r) => (toLink.includes(r.s.id) ? { ...r, s: { ...r.s, userId: user.id, status: 'active' as const } } : r));
    }
    const members = rows.filter((r) => r.s.status === 'active');
    if (!members.length) throw new AppError('NOT_STAFF');

    const memberships = [];
    for (const { s, b } of members) {
      const cols = { id: counters.id, name: counters.name, status: counters.status };
      const list =
        s.role === 'admin'
          ? await db.select(cols).from(counters).where(and(eq(counters.branchId, b.id), eq(counters.isDeleted, false))).orderBy(asc(counters.sortOrder), asc(counters.name))
          : await db
              .select(cols)
              .from(staffCounters)
              .innerJoin(counters, eq(counters.id, staffCounters.counterId))
              .where(and(eq(staffCounters.staffId, s.id), eq(counters.branchId, b.id), eq(counters.isDeleted, false)))
              .orderBy(asc(counters.sortOrder), asc(counters.name));
      memberships.push({
        staffId: s.id,
        branch: { id: b.id, name: b.name, slug: b.slug },
        role: s.role,
        permissions: s.role === 'admin' ? ADMIN : s.permissions,
        counters: list,
      });
    }
    return { memberships };
  });
}
