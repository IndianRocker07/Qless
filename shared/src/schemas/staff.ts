import { z } from 'zod';
import { CounterStatus, Lane, ServiceStatus, TicketSource, TicketStatus } from '../enums';
import { MinionPermissions } from '../config';
import { IsoDateTime, Uuid } from './common';

export const StaffTicket = z.object({
  id: Uuid,
  version: z.number().int(),
  tokenLabel: z.string(),
  name: z.string(),
  phoneLast4: z.string().nullable(),
  serviceId: Uuid,
  serviceName: z.string(),
  lane: Lane.nullable(),
  source: TicketSource,
  status: TicketStatus,
  queueEnteredAt: IsoDateTime.nullable(),
  calledAt: IsoDateTime.nullable(),
  counterId: Uuid.nullable(),
  skipCount: z.number().int(),
  deferCount: z.number().int(),
  geoVerified: z.boolean().nullable(),
  docsAcknowledged: z.boolean(),
  slotWindow: z.object({ startsAt: IsoDateTime, endsAt: IsoDateTime }).nullable(),
});
export type StaffTicket = z.infer<typeof StaffTicket>;

/** Admin variant adds the full E.164 phone. */
export const StaffTicketAdmin = StaffTicket.extend({ phone: z.string().nullable() });
export type StaffTicketAdmin = z.infer<typeof StaffTicketAdmin>;

export const MinionConsole = z.object({
  counter: z.object({ id: Uuid, name: z.string(), status: CounterStatus }),
  services: z.array(
    z.object({
      id: Uuid,
      name: z.string(),
      tokenPrefix: z.string(),
      status: ServiceStatus,
      waitingCount: z.number().int(),
      bookedWaitingCount: z.number().int(),
      walkInWaitingCount: z.number().int(),
    }),
  ),
  current: StaffTicket.nullable(),
  /** projected order across the counter's services, max 10 */
  upNext: z.array(StaffTicket).max(10),
  permissions: MinionPermissions,
  stats: z.object({ servedToday: z.number().int(), avgServiceSecToday: z.number().nullable() }),
});
export type MinionConsole = z.infer<typeof MinionConsole>;

export const OpenCounterBody = z.object({ force: z.boolean().optional() }).optional();
export type OpenCounterBody = z.infer<typeof OpenCounterBody>;

export const NextBody = z.object({
  serviceId: Uuid.optional(),
  expectedCurrentTicketId: Uuid.nullable(),
});
export type NextBody = z.infer<typeof NextBody>;

export const CallSpecificBody = z.object({ expectedCurrentTicketId: Uuid.nullable() });
export type CallSpecificBody = z.infer<typeof CallSpecificBody>;

export const NextResult = z.object({
  outcome: z.enum(['called', 'empty', 'stale']),
  completed: StaffTicket.optional(),
  called: StaffTicket.optional(),
  console: MinionConsole,
});
export type NextResult = z.infer<typeof NextResult>;

export const ConsoleResult = z.object({ console: MinionConsole });
export type ConsoleResult = z.infer<typeof ConsoleResult>;

export const TicketActionResult = z.object({ ticket: StaffTicket, console: MinionConsole });
export type TicketActionResult = z.infer<typeof TicketActionResult>;

export const TransferBody = z.object({ toServiceId: Uuid });
export type TransferBody = z.infer<typeof TransferBody>;

export const SearchTicketsQuery = z.object({ q: z.string().trim().min(1).max(40) });
export type SearchTicketsQuery = z.infer<typeof SearchTicketsQuery>;

export const SearchTicketsResult = z.object({ items: z.array(StaffTicket) });
export type SearchTicketsResult = z.infer<typeof SearchTicketsResult>;

export const StaffCheckInResult = z.object({ ticket: StaffTicket });
export type StaffCheckInResult = z.infer<typeof StaffCheckInResult>;

export const CounterIdParams = z.object({ counterId: Uuid });
export const CallSpecificParams = z.object({ counterId: Uuid, ticketId: Uuid });
