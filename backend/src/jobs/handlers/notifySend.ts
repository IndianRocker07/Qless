import { dispatchNotification, MAX_SEND_ATTEMPTS } from '../../notifications/dispatcher';
import type { JobData } from '../names';

/** Throws on a failed send (so pg-boss retries) until the attempt budget is used up. */
export async function notifySend(data: JobData<'notify.send'>): Promise<void> {
  const r = await dispatchNotification(data.notificationId);
  if (r?.status === 'failed' && r.attempts < MAX_SEND_ATTEMPTS) {
    throw new Error(`notification ${data.notificationId} failed (attempt ${r.attempts})`);
  }
}
