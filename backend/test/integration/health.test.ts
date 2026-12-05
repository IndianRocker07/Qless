import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { closeDb, sqlClient } from '../../src/db/client';
import { ALL_TABLES } from '../../src/db/schema';
import { implementedKeys } from '../../src/routes/_define';
import { resetDb } from '../helpers/pg';

describe('foundation smoke', () => {
  beforeAll(async () => {
    await resetDb();
  });
  afterAll(async () => {
    await closeDb();
  });

  it('migrations created every table with RLS enabled', async () => {
    const rows = await sqlClient`select relname, relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r'`;
    for (const t of ALL_TABLES) {
      const r = rows.find((x) => x.relname === t);
      expect(r, t).toBeTruthy();
      expect(r!.relrowsecurity, `${t} rls`).toBe(true);
    }
  });

  it('GET /v1/health returns ok', async () => {
    const app = createApp();
    const res = await app.request('/v1/health');
    expect(res.status).toBe(200);
    expect(res.headers.get('x-request-id')).toBeTruthy();
    const body = (await res.json()) as { ok: boolean; db: boolean };
    expect(body.db).toBe(true);
    expect(body.ok).toBe(true);
    expect(implementedKeys.has('health')).toBe(true);
  });

  it('unknown route returns the error envelope', async () => {
    const res = await createApp().request('/v1/nope');
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('NOT_FOUND');
  });
});
