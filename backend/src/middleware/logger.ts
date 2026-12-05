import type { MiddlewareHandler } from 'hono';
import { logger } from '../lib/logger';
import type { AppEnv } from '../types';

export const requestLogger = (): MiddlewareHandler<AppEnv> => async (c, next) => {
  const start = performance.now();
  c.set('log', logger.child({ requestId: c.var.requestId }));
  await next();
  const ms = Math.round(performance.now() - start);
  const path = new URL(c.req.url).pathname;
  const status = c.res.status;
  const fields = { requestId: c.var.requestId, method: c.req.method, path, status, ms, userId: c.var.user?.id, branchId: c.var.branchId };
  if (status >= 500) logger.error(fields, 'request');
  else logger.info(fields, 'request');
};
