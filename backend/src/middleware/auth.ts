import { createRemoteJWKSet, decodeProtectedHeader, jwtVerify, type JWTPayload } from 'jose';
import type { Context, MiddlewareHandler } from 'hono';
import { db } from '../db/client';
import { users } from '../db/schema';
import { env } from '../env';
import { AppError } from '../lib/errors';
import { logger } from '../lib/logger';
import type { AppEnv, AuthUser } from '../types';

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;
function getJwks() {
  if (!jwks && env.SUPABASE_JWKS_URL) jwks = createRemoteJWKSet(new URL(env.SUPABASE_JWKS_URL), { cooldownDuration: 30_000 });
  return jwks;
}

const issuer = () => (env.SUPABASE_URL ? `${env.SUPABASE_URL.replace(/\/$/, '')}/auth/v1` : undefined);

export function normalizeClaimPhone(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const digits = raw.replace(/[^\d]/g, '');
  if (digits.length < 8) return null;
  return `+${digits}`;
}

async function verify(token: string): Promise<JWTPayload> {
  const opts = { audience: 'authenticated', ...(issuer() ? { issuer: issuer()! } : {}) };
  let alg = '';
  try {
    alg = decodeProtectedHeader(token).alg ?? '';
  } catch {
    throw new AppError('AUTH_REQUIRED');
  }
  if (alg === 'HS256') {
    if (!env.SUPABASE_JWT_SECRET) throw new AppError('AUTH_REQUIRED');
    return (await jwtVerify(token, new TextEncoder().encode(env.SUPABASE_JWT_SECRET), { ...opts, algorithms: ['HS256'] })).payload;
  }
  const set = getJwks();
  if (!set) throw new AppError('AUTH_REQUIRED');
  return (await jwtVerify(token, set, opts)).payload;
}

interface CacheEntry extends AuthUser {
  at: number;
}
const userCache = new Map<string, CacheEntry>();
const TTL = 5 * 60_000;

export function invalidateUserCache(userId?: string): void {
  if (userId) userCache.delete(userId);
  else userCache.clear();
}

/** Verify the bearer token and provision the user row. Throws AUTH_REQUIRED. Sets c.var.user. */
export async function authenticate(c: Context<AppEnv>): Promise<AuthUser> {
  const existing = c.get('user');
  if (existing) return existing;
  const header = c.req.header('authorization') ?? '';
  const m = /^Bearer\s+(.+)$/i.exec(header);
  if (!m) throw new AppError('AUTH_REQUIRED');
  let payload: JWTPayload;
  try {
    payload = await verify(m[1]!);
  } catch (err) {
    if (err instanceof AppError) throw err;
    logger.debug({ err: (err as Error).message }, 'jwt verify failed');
    throw new AppError('AUTH_REQUIRED');
  }
  const id = payload.sub;
  const phone = normalizeClaimPhone((payload as { phone?: unknown }).phone);
  if (!id || !phone) throw new AppError('AUTH_REQUIRED');

  const cached = userCache.get(id);
  let user: AuthUser;
  if (cached && cached.phone === phone && Date.now() - cached.at < TTL) {
    user = { id: cached.id, phone: cached.phone, name: cached.name };
  } else {
    const [row] = await db
      .insert(users)
      .values({ id, phone })
      .onConflictDoUpdate({ target: users.id, set: { phone } })
      .returning({ id: users.id, phone: users.phone, name: users.name });
    if (!row) throw new AppError('INTERNAL');
    user = { id: row.id, phone: row.phone, name: row.name };
    userCache.set(id, { ...user, at: Date.now() });
  }
  c.set('user', user);
  return user;
}

/** Middleware form of `authenticate`. */
export const requireUser = (): MiddlewareHandler<AppEnv> => async (c, next) => {
  await authenticate(c);
  await next();
};
