import { z } from 'zod';
import { CounterStatus, DisplayNameFormat, ServiceMode, ServiceStatus } from '../enums';
import { TimeRange } from '../config';
import { IsoDateTime, LocalDate, Uuid } from './common';

export const AnnouncementPublic = z.object({ message: z.string(), createdAt: IsoDateTime });

export const ServiceSummary = z.object({
  id: Uuid,
  name: z.string(),
  description: z.string().nullable(),
  tokenPrefix: z.string(),
  mode: ServiceMode,
  status: ServiceStatus,
  /** null if publicDisplay.showWaitingCount=false */
  waitingCount: z.number().int().nullable(),
  /** for a new walk-in joiner; null if hidden/unknown */
  etaMinutes: z.number().nullable(),
  nowServing: z.array(z.string()),
  requirements: z.object({ items: z.array(z.string()), requireAcknowledgement: z.boolean() }),
  presence: z.object({
    onJoin: z.boolean(),
    onBooking: z.boolean(),
    onCheckIn: z.boolean(),
    radiusMeters: z.number().int(),
    onLocationUnavailable: z.enum(['block', 'allow_flagged']),
  }),
  showHeatmap: z.boolean(),
});
export type ServiceSummary = z.infer<typeof ServiceSummary>;

export const BranchPublic = z.object({
  id: Uuid,
  slug: z.string(),
  name: z.string(),
  type: z.string(),
  address: z.string().nullable(),
  lat: z.number(),
  lng: z.number(),
  timezone: z.string(),
  isOpenNow: z.boolean(),
  todayHours: z.array(TimeRange),
  announcement: AnnouncementPublic.nullable(),
  services: z.array(ServiceSummary),
});
export type BranchPublic = z.infer<typeof BranchPublic>;

export const SlotWindowPublic = z.object({
  id: Uuid,
  startsAt: IsoDateTime,
  endsAt: IsoDateTime,
  capacity: z.number().int(),
  remaining: z.number().int(),
  status: z.enum(['open', 'full', 'blocked', 'past', 'closed']),
});
export type SlotWindowPublic = z.infer<typeof SlotWindowPublic>;

export const PublicSlots = z.object({ date: LocalDate, windows: z.array(SlotWindowPublic) });
export type PublicSlots = z.infer<typeof PublicSlots>;

const HeatRow = z.array(z.number().nullable()).length(24);
export const Heatmap = z.object({
  weeks: z.number().int(),
  /** [7][24] average arrivals; row 0 = Monday */
  matrix: z.array(HeatRow).length(7),
  /** [7][24] average wait minutes */
  waitMatrix: z.array(HeatRow).length(7),
  /** today's 24 hourly values */
  today: HeatRow,
});
export type Heatmap = z.infer<typeof Heatmap>;

export const DisplayBoard = z.object({
  branch: z.object({ id: Uuid, name: z.string(), slug: z.string() }),
  joinUrl: z.string(),
  voiceAnnouncements: z.boolean(),
  nameFormat: DisplayNameFormat,
  counters: z.array(
    z.object({
      id: Uuid,
      name: z.string(),
      status: CounterStatus,
      nowServing: z
        .object({
          tokenLabel: z.string(),
          displayName: z.string(),
          serviceName: z.string(),
          calledAt: IsoDateTime,
        })
        .nullable(),
    }),
  ),
  upNext: z.array(
    z.object({
      serviceId: Uuid,
      serviceName: z.string(),
      tokens: z.array(z.object({ tokenLabel: z.string(), displayName: z.string() })),
    }),
  ),
  announcement: z.object({ message: z.string() }).nullable(),
  realtime: z.object({ branchTopic: z.string() }),
});
export type DisplayBoard = z.infer<typeof DisplayBoard>;

export const Health = z.object({ ok: z.boolean(), db: z.boolean(), worker: z.boolean() });
export type Health = z.infer<typeof Health>;

export const PublicBranchParams = z.object({ slug: z.string().min(1) });
export const PublicServiceParams = z.object({ serviceId: Uuid });
export const PublicSlotsQuery = z.object({ date: LocalDate });
export const DisplayQuery = z.object({ services: z.string().optional() });
export type AnnouncementPublic = z.infer<typeof AnnouncementPublic>;
