import { z } from 'zod';
import { NotifChannel, NotifStatus, NotifTrigger } from '../enums';
import { IsoDateTime, Uuid } from './common';

export const DevInboxItem = z.object({
  id: Uuid,
  ticketId: Uuid,
  userId: Uuid.nullable(),
  channel: NotifChannel,
  trigger: NotifTrigger,
  status: NotifStatus,
  provider: z.string().nullable(),
  payload: z.object({ title: z.string(), body: z.string(), url: z.string().optional() }).passthrough(),
  createdAt: IsoDateTime,
});
export type DevInboxItem = z.infer<typeof DevInboxItem>;

export const DevInboxQuery = z.object({ limit: z.coerce.number().int().min(1).max(200).optional() });
export type DevInboxQuery = z.infer<typeof DevInboxQuery>;

export const DevInbox = z.object({ items: z.array(DevInboxItem) });
export type DevInbox = z.infer<typeof DevInbox>;

export const DevSimulateBody = z.object({
  serviceId: Uuid,
  count: z.number().int().min(1).max(200),
  spreadSeconds: z.number().int().min(0).max(3600).optional(),
});
export type DevSimulateBody = z.infer<typeof DevSimulateBody>;

export const DevSimulateResult = z.object({ created: z.number().int(), ticketIds: z.array(Uuid) });
export type DevSimulateResult = z.infer<typeof DevSimulateResult>;

export const DevTimeTravelBody = z.object({ offsetMinutes: z.number().int().min(-525_600).max(525_600) });
export type DevTimeTravelBody = z.infer<typeof DevTimeTravelBody>;

export const DevTimeTravelResult = z.object({ offsetMinutes: z.number().int(), now: IsoDateTime });
export type DevTimeTravelResult = z.infer<typeof DevTimeTravelResult>;
