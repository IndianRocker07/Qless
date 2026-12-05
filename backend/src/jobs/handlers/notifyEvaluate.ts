import { evaluateApproaching } from '../../notifications/dispatcher';
import type { JobData } from '../names';

export async function notifyEvaluate(data: JobData<'notify.evaluate'>): Promise<void> {
  await evaluateApproaching(data.serviceId);
}
