import type { Context, MiddlewareHandler } from 'hono';
import { AppError } from '../lib/errors';
import type { AppEnv } from '../types';

interface Bucket {
  tokens: number;
  updatedAt: number;
}
const buckets = new Map<string, Bucket>();

/** Token bucket: `limit` tokens per `windowMs`, refilled continuously. */
export function consumeRateLimit(key: string, limit: number, windowMs: number): { ok: boolean; retryAfterMs: number } {
  const t = Date.now();
  const b = buckets.get(key) ?? { tokens: limit, updatedAt: t };
  b.tokens = Math.min(limit, b.tokens + ((t - b.updatedAt) / windowMs) * limit);
  b.updatedAt = t;
  if (b.tokens >= 1) {
    b.tokens -= 1;
    buckets.set(key, b);
    return { ok: true, retryAfterMs: 0 };
  }
  buckets.set(key, b);
  return { ok: false, retryAfterMs: Math.ceil(((1 - b.tokens) / limit) * windowMs) };
}

/** For handlers: throws RATE_LIMITED (429) when the bucket is empty. */
export function checkRateLimit(key: string, limit: number, windowMs: number): void {
  const r = consumeRateLimit(key, limit, windowMs);
  if (!r.ok) throw new AppError('RATE_LIMITED', { retryAfterSec: Math.ceil(r.retryAfterMs / 1000) });
}

export function rateLimit(opts: { key: (c: Context<AppEnv>) => string; limit: number; windowMs: number }): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    checkRateLimit(opts.key(c), opts.limit, opts.windowMs);
    await next();
  };
}

export function clientIp(c: Context<AppEnv>): string {
  const xff = c.req.header('fly-client-ip') ?? c.req.header('x-forwarded-for');
  return xff?.split(',')[0]?.trim() || 'unknown';
}

export function resetRateLimits(): void {
  buckets.clear();
}

setInterval(() => {
  const cutoff = Date.now() - 10 * 60_000;
  for (const [k, b] of buckets) if (b.updatedAt < cutoff) buckets.delete(k);
}, 60_000).unref();
