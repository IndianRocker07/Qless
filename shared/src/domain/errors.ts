import type { ErrorCode } from '../errors';

/** Thrown for business-rule violations; the API maps `code` to an HTTP status. */
export class DomainError extends Error {
  code: ErrorCode;
  details?: Record<string, unknown>;
  constructor(code: ErrorCode, details?: Record<string, unknown>, message?: string) {
    super(message ?? code);
    this.name = 'DomainError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}
