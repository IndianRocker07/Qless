import type { TicketEventType } from '@qless/shared';
import type { JobData, JobName, SendOptions } from '../jobs/names';

export type EffectItem =
  | { kind: 'publish'; topic: string; event: string; payload: unknown }
  | { kind: 'job'; name: JobName; data: unknown; options?: SendOptions };

/** Collector for post-commit side effects. Nothing happens until runEffects(fx). */
export class Effects {
  readonly items: EffectItem[] = [];
  readonly queueUpdates = new Map<string, Set<string>>(); // branchId -> serviceIds
  readonly ticketUpdates: Array<{ ticketId: string; event: TicketEventType }> = [];
  readonly counterUpdates = new Set<string>();

  /** Signal that queues changed; versions/nowServing/waitingCounts are read after commit. Deduped per branch. */
  queueUpdated(branchId: string, serviceIds: string[]): this {
    let s = this.queueUpdates.get(branchId);
    if (!s) this.queueUpdates.set(branchId, (s = new Set()));
    for (const id of serviceIds) s.add(id);
    return this;
  }
  ticketUpdated(ticketId: string, event: TicketEventType): this {
    this.ticketUpdates.push({ ticketId, event });
    return this;
  }
  counterUpdated(counterId: string): this {
    this.counterUpdates.add(counterId);
    return this;
  }
  publish(topic: string, event: string, payload: unknown): this {
    this.items.push({ kind: 'publish', topic, event, payload });
    return this;
  }
  job<N extends JobName>(name: N, data: JobData<N>, options?: SendOptions): this {
    this.items.push({ kind: 'job', name, data, ...(options ? { options } : {}) });
    return this;
  }
  serviceStatus(branchId: string, serviceId: string, status: string): this {
    return this.publish(`branch:${branchId}`, 'service.status', { serviceId, status });
  }
  announcement(branchId: string, message: string | null): this {
    return this.publish(`branch:${branchId}`, 'announcement', { message });
  }
  get isEmpty(): boolean {
    return !this.items.length && !this.queueUpdates.size && !this.ticketUpdates.length && !this.counterUpdates.size;
  }
}
