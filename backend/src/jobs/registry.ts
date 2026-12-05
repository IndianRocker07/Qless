import type PgBoss from 'pg-boss';
import { logger } from '../lib/logger';
import { dayClose } from './handlers/dayClose';
import { notifyDirect } from './handlers/notifyDirect';
import { notifyEvaluate } from './handlers/notifyEvaluate';
import { notifySend } from './handlers/notifySend';
import { pushPrune } from './handlers/pushPrune';
import { skipGraceExpire } from './handlers/skipGraceExpire';
import { slotsGenerate } from './handlers/slotsGenerate';
import { slotsReminder } from './handlers/slotsReminder';
import { slotsSweepMissed } from './handlers/slotsSweepMissed';
import { statsRollup } from './handlers/statsRollup';
import type { JobData, JobName } from './names';

type Handlers = { [N in JobName]: (data: JobData<N>) => Promise<void> };

export const handlers: Handlers = {
  'notify.evaluate': notifyEvaluate,
  'notify.send': notifySend,
  'notify.direct': notifyDirect,
  'slots.reminder': slotsReminder,
  'skip.graceExpire': skipGraceExpire,
  'slots.generate': slotsGenerate,
  'slots.sweepMissed': slotsSweepMissed,
  'day.close': dayClose,
  'stats.rollup': statsRollup,
  'push.prune': pushPrune,
};

/** Register a pg-boss worker for every job. Errors are logged and re-thrown so pg-boss applies its retry policy. */
export async function registerJobs(boss: PgBoss): Promise<void> {
  for (const [name, handler] of Object.entries(handlers) as Array<[JobName, (d: never) => Promise<void>]>) {
    await boss.work(name, async (jobs) => {
      for (const job of jobs) {
        try {
          await handler((job.data ?? {}) as never);
        } catch (err) {
          logger.error({ err, job: name, jobId: job.id }, 'job failed');
          throw err;
        }
      }
    });
  }
  logger.info('job handlers registered');
}
