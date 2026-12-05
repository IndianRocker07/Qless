import { cors } from 'hono/cors';
import { env } from '../env';

export function corsMiddleware() {
  const exact = new Set((env.WEB_ORIGIN ?? '').split(',').map((s) => s.trim()).filter(Boolean));
  if (env.NODE_ENV !== 'production') {
    exact.add('http://localhost:3000');
    exact.add('http://127.0.0.1:3000');
  }
  let pattern: RegExp | null = null;
  if (env.WEB_ORIGIN_PATTERN) {
    try {
      pattern = new RegExp(env.WEB_ORIGIN_PATTERN);
    } catch {
      pattern = null;
    }
  }
  // Any local port in dev (several web dev servers may run side by side).
  const devLocal = env.NODE_ENV !== 'production' ? /^http:\/\/(localhost|127\.0\.0\.1):\d+$/ : null;
  return cors({
    origin: (origin) =>
      exact.has(origin) || (pattern?.test(origin) ?? false) || (devLocal?.test(origin) ?? false) ? origin : null,
    allowHeaders: ['Authorization', 'Content-Type', 'X-Branch-Id', 'X-Request-Id'],
    allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    exposeHeaders: ['X-Request-Id'],
    maxAge: 600,
  });
}
