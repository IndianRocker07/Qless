import { z } from 'zod';
import { Lane, TicketSource, TicketStatus, UserTicketAction } from '../enums';
import { IsoDateTime, LocationInput, Uuid } from './common';

export const TicketView = z.object({
  id: Uuid,
  version: z.number().int(),
  tokenLabel: z.string(),
  name: z.string(),
  status: TicketStatus,
  /** null while booked */
  lane: Lane.nullable(),
  source: TicketSource,
  service: z.object({ id: Uuid, name: z.string() }),
  branch: z.object({
    id: Uuid,
    slug: z.string(),
    name: z.string(),
    address: z.string().nullable(),
    lat: z.number(),
    lng: z.number(),
  }),
  position: z.number().int().nullable(),
  peopleAhead: z.number().int().nullable(),
  etaMinutes: z.number().nullable(),
  nowServing: z.array(z.string()),
  slotWindow: z
    .object({
      startsAt: IsoDateTime,
      endsAt: IsoDateTime,
      checkInOpensAt: IsoDateTime,
      checkInClosesAt: IsoDateTime,
    })
    .nullable(),
  counter: z.object({ id: Uuid, name: z.string() }).nullable(),
  calledAt: IsoDateTime.nullable(),
  joinedAt: IsoDateTime,
  checkedInAt: IsoDateTime.nullable(),
  skip: z.object({ graceEndsAt: IsoDateTime.nullable() }).nullable(),
  defer: z.object({ enabled: z.boolean(), positions: z.number().int(), remaining: z.number().int() }),
  requirements: z.array(z.string()),
  geoVerified: z.boolean().nullable(),
  allowedActions: z.array(UserTicketAction),
  announcement: z.object({ message: z.string() }).nullable(),
  realtime: z.object({ ticketTopic: z.string(), branchTopic: z.string() }),
});
export type TicketView = z.infer<typeof TicketView>;

export const CreateTicketBody = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('walk_in'),
    serviceId: Uuid,
    location: LocationInput.optional(),
    docsAcknowledged: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('booking'),
    serviceId: Uuid,
    slotWindowId: Uuid,
    location: LocationInput.optional(),
    docsAcknowledged: z.boolean().optional(),
  }),
]);
export type CreateTicketBody = z.infer<typeof CreateTicketBody>;

export const ListTicketsQuery = z.object({ scope: z.enum(['active', 'recent']).default('active') });
export type ListTicketsQuery = z.infer<typeof ListTicketsQuery>;

export const TicketList = z.object({ items: z.array(TicketView) });
export type TicketList = z.infer<typeof TicketList>;

export const CheckInBody = z.object({ location: LocationInput });
export type CheckInBody = z.infer<typeof CheckInBody>;
