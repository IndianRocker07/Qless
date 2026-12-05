import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { AppError, toHttpError } from '../lib/errors';
import { logger } from '../lib/logger';
import type { AppEnv } from '../types';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

export function onError(err: Error, c: Context<AppEnv>): Response {
  let mapped = toHttpError(err);
  if (err instanceof HTTPException && !(err instanceof AppError)) {
    mapped = toHttpError(new AppError(err.status === 401 ? 'AUTH_REQUIRED' : err.status === 404 ? 'NOT_FOUND' : err.status === 400 ? 'VALIDATION_FAILED' : 'INTERNAL'));
  }
  if (mapped.status >= 500) {
    (c.var.log ?? logger).error({ err, requestId: c.var.requestId, path: c.req.path }, 'unhandled error');
  }
  const rid = c.var.requestId;
  if (rid) c.header('X-Request-Id', rid);
  return c.json(mapped.body, mapped.status as ContentfulStatusCode);
}

export function onNotFound(c: Context<AppEnv>): Response {
  return onError(new AppError('NOT_FOUND'), c);
}
