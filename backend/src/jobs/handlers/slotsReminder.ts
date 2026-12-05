import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { tickets } from '../../db/schema';
import { notifyDirect } from '../../notifications/dispatcher';
import type { JobData } from '../names';

/** If the ticket is still `booked`, send the slot reminder. */
export async function slotsReminder(data: JobData<'slots.reminder'>): Promise<void> {
  const [t] = await db.select({ status: tickets.status }).from(tickets).where(eq(tickets.id, data.ticketId));
  if (t?.status !== 'booked') return;
  await notifyDirect(data.ticketId, 'slot_reminder');
}
