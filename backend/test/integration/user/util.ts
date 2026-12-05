import type { Hono } from 'hono';
import { createApp } from '../../../src/app';
import { db } from '../../../src/db/client';
import { slotWindows } from '../../../src/db/schema';
import { now } from '../../../src/lib/time';
import { resetRateLimits } from '../../../src/middleware/rateLimit';
import type { AppEnv } from '../../../src/types';
import { bearer, mintToken } from '../../helpers/auth';
import { insertBranch, insertService, insertUser } from '../../helpers/factories';

export const OPEN_ALL_DAY = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, [{ start: '00:00', end: '23:59' }]]));
export const BRANCH_LAT = 12.9279;
export const BRANCH_LNG = 77.5832;
export const NEAR = { lat: BRANCH_LAT, lng: BRANCH_LNG, accuracy: 10 };
export const FAR = { lat: BRANCH_LAT + 0.2, lng: BRANCH_LNG, accuracy: 10 };

export interface TestUser {
  id: string;
  phone: string;
  headers: Record<string, string>;
}

let app: Hono<AppEnv> | null = null;
export const getApp = () => (app ??= createApp());
export { resetRateLimits };

export async function makeUser(name: string | null = 'Test User'): Promise<TestUser> {
  const u = await insertUser({ name });
  const token = await mintToken({ sub: u.id, phone: u.phone });
  return { id: u.id, phone: u.phone, headers: bearer(token) };
}

export async function world(o: { config?: Record<string, unknown>; settings?: Record<string, unknown>; prefix?: string } = {}) {
  const branch = await insertBranch({ lat: BRANCH_LAT, lng: BRANCH_LNG, settings: { operatingHours: OPEN_ALL_DAY, ...(o.settings ?? {}) } as never });
  const service = await insertService(branch, { tokenPrefix: o.prefix ?? 'A', config: { requirements: { requireAcknowledgement: false }, ...(o.config ?? {}) } as never });
  return { branch, service };
}

export async function api(method: string, path: string, user: TestUser | null, body?: unknown, extra: Record<string, string> = {}) {
  const res = await getApp().request(path, {
    method,
    headers: { ...(user?.headers ?? {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...extra },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  return { status: res.status, json: text ? (JSON.parse(text) as any) : null };
}

export async function addWindow(serviceId: string, o: { startOffsetMin: number; lengthMin?: number; capacity?: number; status?: 'open' | 'blocked' }) {
  const startsAt = new Date(now().getTime() + o.startOffsetMin * 60_000);
  const endsAt = new Date(startsAt.getTime() + (o.lengthMin ?? 30) * 60_000);
  const [w] = await db
    .insert(slotWindows)
    .values({ serviceId, startsAt, endsAt, capacity: o.capacity ?? 5, status: o.status ?? 'open' })
    .returning();
  return w!;
}
