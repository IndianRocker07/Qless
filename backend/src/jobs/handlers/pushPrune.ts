import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { pushSubscriptions } from '../../db/schema';
import type { JobData } from '../names';

export async function pushPrune(data: JobData<'push.prune'>): Promise<void> {
  await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, data.subscriptionId));
}
