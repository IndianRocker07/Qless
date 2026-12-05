import { randomUUID } from 'node:crypto';
import { createApp } from '../../../src/app';
import { bearer, mintToken } from '../../helpers/auth';
import { insertUser } from '../../helpers/factories';

export const app = createApp();

export interface Actor {
  id: string;
  phone: string;
  headers: Record<string, string>;
}

export async function actor(phone?: string): Promise<Actor> {
  const user = await insertUser(phone ? { phone } : {});
  const token = await mintToken({ sub: user.id, phone: user.phone });
  return { id: user.id, phone: user.phone, headers: bearer(token) };
}

export async function call<T = any>(
  who: Actor,
  method: string,
  path: string,
  body?: unknown,
  extraHeaders: Record<string, string> = {},
): Promise<{ status: number; json: T }> {
  const res = await app.request(path, {
    method,
    headers: { ...who.headers, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...extraHeaders },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  return { status: res.status, json: (text ? JSON.parse(text) : null) as T };
}

export const newBranchBody = (over: Record<string, unknown> = {}) => ({
  name: `Test Branch ${randomUUID().slice(0, 4)}`,
  type: 'public_service',
  address: '1 Main Road',
  lat: 12.9,
  lng: 77.6,
  geofenceRadiusMeters: 750,
  ...over,
});

/** Create a branch through the API as a fresh user; returns the actor + created branch/services. */
export async function setupBranch(over: Record<string, unknown> = {}) {
  const admin = await actor();
  const created = await call(admin, 'POST', '/v1/admin/branches', newBranchBody(over));
  if (created.status !== 201) throw new Error(`createBranch failed: ${JSON.stringify(created.json)}`);
  const services = (await call(admin, 'GET', '/v1/admin/services')).json.items as any[];
  return { admin, branch: created.json.branch as any, staff: created.json.staff as any, services };
}
