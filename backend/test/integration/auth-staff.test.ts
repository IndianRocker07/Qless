import { Hono } from 'hono';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeDb } from '../../src/db/client';
import { AppError } from '../../src/lib/errors';
import { corsMiddleware } from '../../src/middleware/cors';
import { onError } from '../../src/middleware/errorHandler';
import { requestId } from '../../src/middleware/requestId';
import { route } from '../../src/routes/_define';
import type { AppEnv } from '../../src/types';
import { bearer, mintToken } from '../helpers/auth';
import { insertBranch, insertStaff, insertUser } from '../helpers/factories';
import { resetDb } from '../helpers/pg';

function app() {
  const a = new Hono<AppEnv>();
  a.use('*', requestId());
  a.use('*', corsMiddleware());
  a.onError(onError);
  route(a, 'getMe', async ({ user }) => {
    throw new AppError('CONFLICT', { id: user.id, phone: user.phone });
  });
  route(a, 'listServices', async ({ staff, branchId }) => {
    throw new AppError('CONFLICT', { staffId: staff.id, branchId });
  });
  return a;
}

describe('auth + staff resolution', () => {
  beforeAll(resetDb);
  afterAll(closeDb);

  it('rejects missing token', async () => {
    const res = await app().request('/v1/me');
    expect(res.status).toBe(401);
    expect(((await res.json()) as any).error.code).toBe('AUTH_REQUIRED');
  });

  it('accepts HS256 token, provisions user, normalises phone', async () => {
    const sub = crypto.randomUUID();
    const token = await mintToken({ sub, phone: '919876543210' });
    const res = await app().request('/v1/me', { headers: bearer(token) });
    expect(res.status).toBe(409);
    expect(((await res.json()) as any).error.details).toEqual({ id: sub, phone: '+919876543210' });
  });

  it('non-staff gets NOT_STAFF; invited staff is linked on first login', async () => {
    const sub = crypto.randomUUID();
    const phone = '+919811111111';
    const token = await mintToken({ sub, phone });
    let res = await app().request('/v1/admin/services', { headers: bearer(token) });
    expect(((await res.json()) as any).error.code).toBe('NOT_STAFF');

    const branch = await insertBranch();
    await insertStaff(branch.id, { role: 'admin', phone, status: 'invited' });
    res = await app().request('/v1/admin/services', { headers: bearer(token) });
    expect(((await res.json()) as any).error.details.branchId).toBe(branch.id);
  });

  it('minion is FORBIDDEN on admin endpoints', async () => {
    const phone = '+919822222222';
    const sub = crypto.randomUUID();
    const branch = await insertBranch();
    await insertUser({ id: sub, phone });
    await insertStaff(branch.id, { role: 'minion', phone, userId: sub });
    const res = await app().request('/v1/admin/services', { headers: bearer(await mintToken({ sub, phone })) });
    expect(res.status).toBe(403);
    expect(((await res.json()) as any).error.code).toBe('FORBIDDEN');
  });
});
