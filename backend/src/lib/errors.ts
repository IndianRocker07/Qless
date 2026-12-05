import { ZodError } from 'zod';
import { ERROR_HTTP_STATUS, ERROR_MESSAGES, ErrorCode } from '@qless/shared';

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly details?: Record<string, unknown>;
  constructor(code: ErrorCode, details?: Record<string, unknown>, message?: string) {
    super(message ?? ERROR_MESSAGES[code]);
    this.name = 'AppError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

export interface HttpError {
  status: number;
  body: { error: { code: ErrorCode; message: string; details?: Record<string, unknown> } };
}

export function toHttpError(err: unknown): HttpError {
  const mk = (code: ErrorCode, message?: string, details?: Record<string, unknown>): HttpError => ({
    status: ERROR_HTTP_STATUS[code],
    body: { error: { code, message: message ?? ERROR_MESSAGES[code], ...(details ? { details } : {}) } },
  });
  if (err instanceof AppError) return mk(err.code, err.message, err.details);
  if (err instanceof ZodError) return mk('VALIDATION_FAILED', undefined, { issues: err.issues });
  if (err && typeof err === 'object' && 'code' in err && ErrorCode.safeParse((err as { code: unknown }).code).success) {
    const e = err as { code: ErrorCode; message?: string; details?: Record<string, unknown> };
    return mk(e.code, e.message, e.details);
  }
  return mk('INTERNAL');
}
