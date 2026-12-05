import PgBoss from 'pg-boss';
import { env, requireDirectUrl } from '../env';
import { logger } from '../lib/logger';
import { JOB_CRONS, JOB_NAMES, QUEUE_OPTIONS, defaultSendOptions, type JobData, type JobName, type SendOptions } from './names';

let boss: PgBoss | null = null;
let lastHeartbeat = 0;
let heartbeatTimer: NodeJS.Timeout | null = null;

/** In test mode (no boss) sends are recorded here for assertions. */
export const sentJobsLog: Array<{ name: JobName; data: unknown; options?: SendOptions }> = [];

export function getBoss(): PgBoss | null {
  return boss;
}

export async function startBoss(): Promise<PgBoss> {
  if (boss) return boss;
  const b = new PgBoss({ connectionString: requireDirectUrl(), max: 4, application_name: 'qless-boss', schema: 'pgboss' });
  b.on('error', (err) => logger.error({ err }, 'pg-boss error'));
  await b.start();
  for (const name of JOB_NAMES) {
    try {
      await b.createQueue(name, QUEUE_OPTIONS[name]);
    } catch (err) {
      // already exists (race between instances) is fine
      logger.debug({ err, name }, 'createQueue');
    }
  }
  for (const [name, c] of Object.entries(JOB_CRONS)) {
    await b.schedule(name, c.cron, {}, c.tz ? { tz: c.tz } : {});
  }
  boss = b;
  const beat = async () => {
    try {
      await b.getQueueSize('notify.send');
      lastHeartbeat = Date.now();
    } catch (err) {
      logger.warn({ err }, 'pg-boss heartbeat failed');
    }
  };
  await beat();
  heartbeatTimer = setInterval(beat, 15_000);
  heartbeatTimer.unref();
  logger.info('pg-boss started');
  return b;
}

export async function stopBoss(): Promise<void> {
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  heartbeatTimer = null;
  if (!boss) return;
  const b = boss;
  boss = null;
  await b.stop({ graceful: true, timeout: 10_000 });
}

export function bossHealthy(): boolean {
  return boss !== null && Date.now() - lastHeartbeat < 60_000;
}

/** Enqueue a job. No-op (debug log) when pg-boss is not running. Returns the job id or null. */
export async function sendJob<N extends JobName>(name: N, data: JobData<N>, options?: SendOptions): Promise<string | null> {
  const opts = { ...defaultSendOptions(name, data), ...options };
  if (!boss) {
    if (env.NODE_ENV === 'test') sentJobsLog.push({ name, data, ...(options ? { options } : {}) });
    logger.debug({ name }, 'pg-boss not started; job skipped');
    return null;
  }
  return boss.send(name, data as object, opts);
}
