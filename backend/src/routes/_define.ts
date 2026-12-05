import type { Context, Hono } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import {
  contract,
  type EndpointBody,
  type EndpointDef,
  type EndpointKey,
  type EndpointParams,
  type EndpointQuery,
  type EndpointRes,
} from '@qless/shared';
import { env } from '../env';
import { AppError } from '../lib/errors';
import { logger } from '../lib/logger';
import { authenticate } from '../middleware/auth';
import { resolveStaff } from '../middleware/staff';
import type { AppEnv, AuthUser, StaffCtx } from '../types';

export type App = Hono<AppEnv>;

export type P<K extends EndpointKey> = EndpointParams<K>;
export type Q<K extends EndpointKey> = EndpointQuery<K>;
export type B<K extends EndpointKey> = EndpointBody<K>;
export type R<K extends EndpointKey> = EndpointRes<K>;

export interface HandlerCtx<K extends EndpointKey> {
  c: Context<AppEnv>;
  params: P<K>;
  query: Q<K>;
  body: B<K>;
  /** Non-null unless the endpoint's auth is 'public'. */
  user: AuthUser;
  /** Non-null for auth = staff | minion | admin. */
  staff: StaffCtx;
  /** staff.branchId for staff/minion/admin endpoints. */
  branchId: string;
}

/** Keys that have a handler registered (for the contract-coverage test). Includes dev keys even when dev routes are disabled. */
export const implementedKeys = new Set<EndpointKey>();

const issues = (e: import('zod').ZodError) => ({ issues: e.issues });

export function route<K extends EndpointKey>(app: App, key: K, handler: (ctx: HandlerCtx<K>) => Promise<R<K>>): void {
  const def = contract[key] as EndpointDef;
  implementedKeys.add(key);
  if (def.dev && !env.DEV_ROUTES_ENABLED) return;

  app.on(def.method, def.path, async (c) => {
    // 1. auth
    let user: AuthUser | undefined;
    let staff: StaffCtx | undefined;
    switch (def.auth) {
      case 'public':
        break;
      case 'user':
        user = await authenticate(c);
        break;
      case 'staff':
        staff = await resolveStaff(c, def.permission ? { permission: def.permission } : {});
        break;
      case 'minion':
        staff = await resolveStaff(c, { role: 'minion', ...(def.permission ? { permission: def.permission } : {}) });
        break;
      case 'admin':
        staff = await resolveStaff(c, { role: 'admin', ...(def.permission ? { permission: def.permission } : {}) });
        break;
    }
    user ??= c.get('user');

    // 2. validate input
    let params: unknown;
    let query: unknown;
    let body: unknown;
    if (def.params) {
      const r = def.params.safeParse(c.req.param());
      if (!r.success) throw new AppError('VALIDATION_FAILED', issues(r.error));
      params = r.data;
    }
    if (def.query) {
      const raw = c.req.queries();
      const flat: Record<string, string | string[]> = {};
      for (const [k, v] of Object.entries(raw)) flat[k] = v.length === 1 ? v[0]! : v;
      const r = def.query.safeParse(flat);
      if (!r.success) throw new AppError('VALIDATION_FAILED', issues(r.error));
      query = r.data;
    }
    if (def.body) {
      let json: unknown = {};
      const text = await c.req.text();
      if (text.trim().length) {
        try {
          json = JSON.parse(text);
        } catch {
          throw new AppError('VALIDATION_FAILED', { issues: [{ code: 'custom', path: [], message: 'Invalid JSON body' }] });
        }
      }
      const r = def.body.safeParse(json);
      if (!r.success) throw new AppError('VALIDATION_FAILED', issues(r.error));
      body = r.data;
    }

    // 3. run
    const result = await handler({
      c,
      params: params as P<K>,
      query: query as Q<K>,
      body: body as B<K>,
      user: user as AuthUser,
      staff: staff as StaffCtx,
      branchId: (staff?.branchId ?? c.get('branchId')) as string,
    });

    // 4. respond
    if (def.res === null) return c.body(null, 204);
    if (env.NODE_ENV !== 'production') {
      const v = def.res.safeParse(result);
      if (!v.success) {
        const detail = { key, issues: v.error.issues.slice(0, 10) };
        if (env.NODE_ENV === 'test') {
          logger.error(detail, 'response does not match contract');
          throw new AppError('INTERNAL', detail, `Response for ${key} does not match contract`);
        }
        logger.warn(detail, 'response does not match contract');
      }
    }
    return c.json(result as object, (def.status ?? 200) as ContentfulStatusCode);
  });
}
