import { randomUUID } from 'node:crypto';
import {
  ADMIN_PERMISSIONS,
  DEFAULT_MINION_PERMISSIONS,
  materializeBranchSettings,
  materializeServiceConfig,
  type BranchSettings,
  type BranchType,
  type MinionPermissions,
  type ServiceConfig,
  type StaffRole,
} from '@qless/shared';
import { db } from '../../src/db/client';
import { branches, counterServices, counters, services, staff, users, staffCounters } from '../../src/db/schema';

type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };

let seq = 0;
const n = () => ++seq;

export async function insertUser(o: { id?: string; phone?: string; name?: string | null } = {}) {
  const i = n();
  const [row] = await db
    .insert(users)
    .values({ id: o.id ?? randomUUID(), phone: o.phone ?? `+9199000${String(10000 + i).slice(-5)}`, name: o.name === undefined ? `User ${i}` : o.name })
    .returning();
  return row!;
}

export async function insertBranch(
  o: { type?: BranchType; slug?: string; name?: string; lat?: number; lng?: number; settings?: DeepPartial<BranchSettings>; createdBy?: string; isActive?: boolean } = {},
) {
  const type = o.type ?? 'public_service';
  const creator = o.createdBy ?? (await insertUser()).id;
  const i = n();
  const [row] = await db
    .insert(branches)
    .values({
      slug: o.slug ?? `branch-${i}-${randomUUID().slice(0, 6)}`,
      name: o.name ?? `Branch ${i}`,
      type,
      lat: o.lat ?? 12.9279,
      lng: o.lng ?? 77.5832,
      settings: materializeBranchSettings(type, o.settings as never),
      isActive: o.isActive ?? true,
      createdBy: creator,
    })
    .returning();
  return row!;
}

export async function insertService(
  branch: { id: string; type: BranchType; settings: BranchSettings },
  o: { name?: string; tokenPrefix?: string; status?: 'open' | 'paused' | 'closed'; config?: DeepPartial<ServiceConfig>; sortOrder?: number } = {},
) {
  const i = n();
  const [row] = await db
    .insert(services)
    .values({
      branchId: branch.id,
      name: o.name ?? `Service ${i}`,
      tokenPrefix: o.tokenPrefix ?? String.fromCharCode(65 + ((i - 1) % 26)),
      status: o.status ?? 'open',
      sortOrder: o.sortOrder ?? i,
      config: materializeServiceConfig(branch.type, branch.settings, o.config as never),
    })
    .returning();
  return row!;
}

export async function insertCounter(branchId: string, o: { name?: string; serviceIds?: string[]; status?: 'closed' | 'open' | 'paused' } = {}) {
  const [row] = await db
    .insert(counters)
    .values({ branchId, name: o.name ?? `Counter ${n()}`, status: o.status ?? 'closed' })
    .returning();
  if (o.serviceIds?.length) await db.insert(counterServices).values(o.serviceIds.map((serviceId) => ({ counterId: row!.id, serviceId })));
  return row!;
}

export async function insertStaff(
  branchId: string,
  o: { role?: StaffRole; phone?: string; name?: string; status?: 'invited' | 'active' | 'disabled'; userId?: string | null; permissions?: Partial<MinionPermissions>; counterIds?: string[] } = {},
) {
  const i = n();
  const role = o.role ?? 'minion';
  const [row] = await db
    .insert(staff)
    .values({
      branchId,
      userId: o.userId ?? null,
      phone: o.phone ?? `+9198000${String(10000 + i).slice(-5)}`,
      name: o.name ?? `Staff ${i}`,
      role,
      status: o.status ?? 'active',
      permissions: role === 'admin' ? ADMIN_PERMISSIONS : { ...DEFAULT_MINION_PERMISSIONS, ...o.permissions },
    })
    .returning();
  if (o.counterIds?.length) await db.insert(staffCounters).values(o.counterIds.map((counterId) => ({ staffId: row!.id, counterId })));
  return row!;
}
