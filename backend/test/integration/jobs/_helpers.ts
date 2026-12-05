import { db } from '../../../src/db/client';
import { ticketEvents, tickets, type TicketRow } from '../../../src/db/schema';
import { localDate } from '@qless/shared';
import { now } from '../../../src/lib/time';

let n = 0;
export async function insertTicket(
  branch: { id: string; timezone: string },
  service: { id: string; tokenPrefix: string },
  o: Partial<typeof tickets.$inferInsert> & { events?: Array<{ type: (typeof ticketEvents.$inferInsert)['type']; at: Date; data?: Record<string, unknown> }> } = {},
): Promise<TicketRow> {
  const { events, ...rest } = o;
  n++;
  const [t] = await db
    .insert(tickets)
    .values({
      branchId: branch.id,
      serviceId: service.id,
      originalServiceId: service.id,
      name: `Tester ${n}`,
      tokenNumber: n,
      tokenLabel: `${service.tokenPrefix}-${String(n).padStart(3, '0')}`,
      localDate: localDate(now(), branch.timezone),
      source: 'walk_in',
      lane: 'walk_in',
      status: 'waiting',
      positionKey: Date.now() + n,
      ...rest,
    })
    .returning();
  if (events?.length) {
    await db.insert(ticketEvents).values(
      events.map((e) => ({ ticketId: t!.id, branchId: branch.id, serviceId: service.id, type: e.type, actorType: 'system' as const, data: e.data ?? {}, createdAt: e.at })),
    );
  }
  return t!;
}
