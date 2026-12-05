import { expireGrace } from '../../usecases/queue';
import type { JobData } from '../names';

/** skipped -> no_show once the grace period has passed (logic lives in the queue use-cases). */
export async function skipGraceExpire(data: JobData<'skip.graceExpire'>): Promise<void> {
  await expireGrace(data.ticketId);
}
