import { eq, inArray } from 'drizzle-orm';
import { formatDisplayName } from '@qless/shared';
import { db } from '../db/client';
import { branches, counters, serviceRuntime, tickets } from '../db/schema';
import { sendJob } from '../jobs/boss';
import { logger } from '../lib/logger';
import { publish } from '../realtime/publisher';
import { nowServingByService, waitingCountsByService } from '../repo/queue';
import type { Effects } from './effects';

export { Effects } from './effects';

const safe = async (label: string, fn: () => Promise<unknown>) => {
  try {
    await fn();
  } catch (err) {
    logger.error({ err, effect: label }, 'effect failed');
  }
};

/** Run collected effects after commit. Errors are logged, never thrown. */
export async function runEffects(fx: Effects): Promise<void> {
  const tasks: Array<Promise<unknown>> = [];

  for (const [branchId, set] of fx.queueUpdates) {
    const serviceIds = [...set];
    tasks.push(
      safe('queue.updated', async () => {
        const [rt, nowServing, waiting] = await Promise.all([
          db.select({ serviceId: serviceRuntime.serviceId, version: serviceRuntime.version }).from(serviceRuntime).where(inArray(serviceRuntime.serviceId, serviceIds)),
          nowServingByService(db, serviceIds),
          waitingCountsByService(db, serviceIds),
        ]);
        const versions: Record<string, number> = {};
        for (const id of serviceIds) versions[id] = 0;
        for (const r of rt) versions[r.serviceId] = Number(r.version);
        await publish(`branch:${branchId}`, 'queue.updated', { serviceIds, versions, nowServing, waitingCounts: waiting });
      }),
    );
  }

  const seenTickets = new Set<string>();
  for (const { ticketId, event } of fx.ticketUpdates) {
    const key = `${ticketId}:${event}`;
    if (seenTickets.has(key)) continue;
    seenTickets.add(key);
    tasks.push(
      safe('ticket.updated', async () => {
        const [t] = await db.select({ id: tickets.id, version: tickets.version, status: tickets.status }).from(tickets).where(eq(tickets.id, ticketId));
        if (!t) return;
        await publish(`ticket:${ticketId}`, 'ticket.updated', { ticketId, version: t.version, status: t.status, event });
      }),
    );
  }

  for (const counterId of fx.counterUpdates) {
    tasks.push(
      safe('counter.updated', async () => {
        const [c] = await db.select().from(counters).where(eq(counters.id, counterId));
        if (!c) return;
        const [b] = await db.select({ settings: branches.settings }).from(branches).where(eq(branches.id, c.branchId));
        let nowServing: { tokenLabel: string; displayName: string } | null = null;
        let calledAt: string | undefined;
        if (c.currentTicketId) {
          const [t] = await db.select({ tokenLabel: tickets.tokenLabel, name: tickets.name, calledAt: tickets.calledAt }).from(tickets).where(eq(tickets.id, c.currentTicketId));
          if (t) {
            const fmt = b?.settings.display.nameFormat ?? 'first_name_initial';
            nowServing = { tokenLabel: t.tokenLabel, displayName: formatDisplayName(t.name, fmt) };
            if (t.calledAt) calledAt = t.calledAt.toISOString();
          }
        }
        await publish(`branch:${c.branchId}`, 'counter.updated', { counterId, status: c.status, nowServing, ...(calledAt ? { calledAt } : {}) });
      }),
    );
  }

  for (const item of fx.items) {
    if (item.kind === 'publish') tasks.push(safe(`publish:${item.event}`, () => publish(item.topic, item.event, item.payload)));
    else tasks.push(safe(`job:${item.name}`, () => sendJob(item.name, item.data as never, item.options)));
  }

  await Promise.all(tasks);
}

/** Alias for non-transactional code that builds its own Effects. */
export const runEffectsNow = runEffects;
