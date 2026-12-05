import { db, type Tx } from './client';
import { Effects } from '../effects/effects';
import { runEffects } from '../effects/runEffects';

export { Effects } from '../effects/effects';
export { runEffects, runEffectsNow } from '../effects/runEffects';

const RETRYABLE = new Set(['40001', '40P01']);
function isRetryable(err: unknown): boolean {
  const code = (err as { code?: string; cause?: { code?: string } } | null)?.code ?? (err as { cause?: { code?: string } } | null)?.cause?.code;
  return !!code && RETRYABLE.has(code);
}

/**
 * Run `fn` in a READ COMMITTED transaction (use explicit row locks inside).
 * Retries once on serialization failure / deadlock. Effects run after commit; failures are logged only.
 * Lock order: counter -> service_runtime (service id asc) -> tickets.
 */
export async function withTx<T>(fn: (tx: Tx, fx: Effects) => Promise<T>): Promise<T> {
  let attempt = 0;
  for (;;) {
    const fx = new Effects();
    try {
      const result = await db.transaction((tx) => fn(tx, fx), { isolationLevel: 'read committed' });
      await runEffects(fx);
      return result;
    } catch (err) {
      if (attempt === 0 && isRetryable(err)) {
        attempt++;
        continue;
      }
      throw err;
    }
  }
}
