import type { NotifTrigger } from '@qless/shared';
import type PgBoss from 'pg-boss';

export const JOB_NAMES = [
  'notify.evaluate',
  'notify.send',
  'notify.direct',
  'slots.reminder',
  'skip.graceExpire',
  'slots.generate',
  'slots.sweepMissed',
  'day.close',
  'stats.rollup',
  'push.prune',
] as const;
export type JobName = (typeof JOB_NAMES)[number];

export interface JobPayloads {
  'notify.evaluate': { serviceId: string };
  'notify.send': { notificationId: string };
  'notify.direct': { ticketId: string; trigger: NotifTrigger };
  'slots.reminder': { ticketId: string };
  'skip.graceExpire': { ticketId: string };
  'slots.generate': { serviceId?: string };
  'slots.sweepMissed': Record<string, never>;
  'day.close': Record<string, never>;
  'stats.rollup': Record<string, never>;
  'push.prune': { subscriptionId: string };
}
export type JobData<N extends JobName> = JobPayloads[N];
export type SendOptions = PgBoss.SendOptions;

/** Cron schedules (§10). pg-boss crons run in UTC unless tz is given; handlers check branch-local time. */
export const JOB_CRONS: Partial<Record<JobName, { cron: string; tz?: string }>> = {
  'slots.generate': { cron: '5 0 * * *', tz: 'Asia/Kolkata' },
  'slots.sweepMissed': { cron: '*/5 * * * *' },
  'day.close': { cron: '*/15 * * * *' },
  'stats.rollup': { cron: '7 * * * *' },
};

/** Queue-level defaults (retry/backoff) per §10. */
export const QUEUE_OPTIONS: Record<JobName, PgBoss.Queue> = {
  'notify.evaluate': { name: 'notify.evaluate', retryLimit: 3, retryDelay: 2, retryBackoff: true },
  'notify.send': { name: 'notify.send', retryLimit: 3, retryDelay: 5, retryBackoff: true },
  'notify.direct': { name: 'notify.direct', retryLimit: 3, retryDelay: 5, retryBackoff: true },
  'slots.reminder': { name: 'slots.reminder', retryLimit: 2, retryDelay: 10 },
  'skip.graceExpire': { name: 'skip.graceExpire', retryLimit: 3, retryDelay: 5, retryBackoff: true },
  'slots.generate': { name: 'slots.generate', retryLimit: 3, retryDelay: 30, retryBackoff: true },
  'slots.sweepMissed': { name: 'slots.sweepMissed', retryLimit: 0 },
  'day.close': { name: 'day.close', retryLimit: 0 },
  'stats.rollup': { name: 'stats.rollup', retryLimit: 0 },
  'push.prune': { name: 'push.prune', retryLimit: 0 },
};

/** Per-send defaults (singleton/throttle). Caller options override. */
export function defaultSendOptions<N extends JobName>(name: N, data: JobData<N>): SendOptions {
  switch (name) {
    case 'notify.evaluate':
      // singletonKey = serviceId, throttle 2 s
      return { singletonKey: (data as JobPayloads['notify.evaluate']).serviceId, singletonSeconds: 2 };
    case 'slots.generate': {
      const id = (data as JobPayloads['slots.generate']).serviceId;
      return id ? { singletonKey: id, singletonSeconds: 5 } : {};
    }
    default:
      return {};
  }
}
