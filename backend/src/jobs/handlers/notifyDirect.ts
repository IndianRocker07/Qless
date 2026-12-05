import { notifyDirect as run } from '../../notifications/dispatcher';
import type { JobData } from '../names';

export async function notifyDirect(data: JobData<'notify.direct'>): Promise<void> {
  await run(data.ticketId, data.trigger);
}
