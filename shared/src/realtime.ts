import { z } from 'zod';
import { CounterStatus, ServiceStatus, TicketEventType, TicketStatus } from './enums';
import { Uuid } from './schemas/common';

export const branchTopic = (branchId: string) => `branch:${branchId}`;
export const ticketTopic = (ticketId: string) => `ticket:${ticketId}`;

export const RT_EVENTS = {
  queueUpdated: 'queue.updated',
  announcement: 'announcement',
  serviceStatus: 'service.status',
  counterUpdated: 'counter.updated',
  ticketUpdated: 'ticket.updated',
} as const;
export type RtEventName = (typeof RT_EVENTS)[keyof typeof RT_EVENTS];

export const QueueUpdatedEvent = z.object({
  serviceIds: z.array(Uuid),
  versions: z.record(Uuid, z.number().int()),
  nowServing: z.record(Uuid, z.array(z.string())),
  waitingCounts: z.record(Uuid, z.number().int()),
});
export type QueueUpdatedEvent = z.infer<typeof QueueUpdatedEvent>;

export const CounterUpdatedEvent = z.object({
  counterId: Uuid,
  status: CounterStatus,
  nowServing: z.object({ tokenLabel: z.string(), displayName: z.string() }).nullable(),
  calledAt: z.string().datetime({ offset: true }).optional(),
});
export type CounterUpdatedEvent = z.infer<typeof CounterUpdatedEvent>;

/** message null = cleared */
export const AnnouncementEvent = z.object({ message: z.string().nullable() });
export type AnnouncementEvent = z.infer<typeof AnnouncementEvent>;

export const ServiceStatusEvent = z.object({ serviceId: Uuid, status: ServiceStatus });
export type ServiceStatusEvent = z.infer<typeof ServiceStatusEvent>;

export const TicketUpdatedEvent = z.object({
  ticketId: Uuid,
  version: z.number().int(),
  status: TicketStatus,
  event: TicketEventType,
});
export type TicketUpdatedEvent = z.infer<typeof TicketUpdatedEvent>;
