import { env } from '../env';
import { logger } from '../lib/logger';

export interface PublishedMessage {
  topic: string;
  event: string;
  payload: unknown;
}
/** In NODE_ENV=test every publish is recorded here for assertions. */
export const publishedLog: PublishedMessage[] = [];
export function clearPublishedLog(): void {
  publishedLog.length = 0;
}

export async function publish(topic: string, event: string, payload: unknown): Promise<void> {
  if (env.NODE_ENV === 'test') {
    publishedLog.push({ topic, event, payload });
    return;
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) {
    logger.debug({ topic, event }, 'realtime not configured; publish skipped');
    return;
  }
  const res = await fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/realtime/v1/api/broadcast`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      apikey: env.SUPABASE_SECRET_KEY,
      authorization: `Bearer ${env.SUPABASE_SECRET_KEY}`,
    },
    body: JSON.stringify({ messages: [{ topic, event, payload, private: false }] }),
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) {
    throw new Error(`realtime broadcast failed: ${res.status} ${await res.text().catch(() => '')}`);
  }
  logger.debug({ topic, event, status: res.status }, 'realtime published');
}
