import { z } from 'zod';
import { BranchType, CounterStatus, ServiceStatus, SlotWindowStatus, StaffRole, StaffStatus } from '../enums';
import {
  BranchSettings,
  MinionPermissions,
  ServiceConfig,
  WeeklySchedule,
  type DeepPartial,
} from '../config';
import { IsoDateTime, LocalDate, Uuid } from './common';
import { Heatmap } from './public';
import { StaffTicket } from './staff';

/** Permissive schema typed as DeepPartial<T>; the API validates after merging with defaults. */
const deepPartial = <T>() => z.custom<DeepPartial<T>>((v) => typeof v === 'object' && v !== null && !Array.isArray(v), 'Expected an object');

// ---- Branch ----
export const BranchAdmin = z.object({
  id: Uuid,
  slug: z.string(),
  name: z.string(),
  type: BranchType,
  address: z.string().nullable(),
  lat: z.number(),
  lng: z.number(),
  timezone: z.string(),
  settings: BranchSettings,
  isActive: z.boolean(),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type BranchAdmin = z.infer<typeof BranchAdmin>;

export const CreateBranchBody = z.object({
  name: z.string().trim().min(1).max(120),
  type: BranchType,
  address: z.string().trim().min(1).max(300),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  geofenceRadiusMeters: z.number().int().min(50).max(50_000),
  operatingHours: WeeklySchedule.optional(),
});
export type CreateBranchBody = z.infer<typeof CreateBranchBody>;

export const UpdateBranchBody = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  address: z.string().trim().min(1).max(300).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  settings: deepPartial<BranchSettings>().optional(),
  applyRadiusToAllServices: z.boolean().optional(),
});
export type UpdateBranchBody = z.infer<typeof UpdateBranchBody>;

// ---- Service ----
export const ServiceAdmin = z.object({
  id: Uuid,
  branchId: Uuid,
  name: z.string(),
  description: z.string().nullable(),
  tokenPrefix: z.string(),
  status: ServiceStatus,
  sortOrder: z.number().int(),
  config: ServiceConfig,
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type ServiceAdmin = z.infer<typeof ServiceAdmin>;

const tokenPrefix = z.string().regex(/^[A-Z]{1,3}$/, '1-3 uppercase letters');

export const CreateServiceBody = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().max(500).nullable().optional(),
  tokenPrefix,
  config: deepPartial<ServiceConfig>().optional(),
});
export type CreateServiceBody = z.infer<typeof CreateServiceBody>;

export const UpdateServiceBody = CreateServiceBody.partial();
export type UpdateServiceBody = z.infer<typeof UpdateServiceBody>;

export const SetServiceStatusBody = z.object({ status: ServiceStatus });
export type SetServiceStatusBody = z.infer<typeof SetServiceStatusBody>;

export const DeleteServiceQuery = z.object({ force: z.enum(['true', 'false']).optional() });
export type DeleteServiceQuery = z.infer<typeof DeleteServiceQuery>;

// ---- Slot windows ----
export const SlotWindowAdmin = z.object({
  id: Uuid,
  serviceId: Uuid,
  startsAt: IsoDateTime,
  endsAt: IsoDateTime,
  capacity: z.number().int(),
  bookedCount: z.number().int(),
  status: SlotWindowStatus,
  isOverride: z.boolean(),
});
export type SlotWindowAdmin = z.infer<typeof SlotWindowAdmin>;

export const ListSlotWindowsQuery = z.object({ from: LocalDate.optional(), to: LocalDate.optional() });
export type ListSlotWindowsQuery = z.infer<typeof ListSlotWindowsQuery>;

export const UpdateSlotWindowBody = z.object({
  capacity: z.number().int().min(0).optional(),
  status: SlotWindowStatus.optional(),
});
export type UpdateSlotWindowBody = z.infer<typeof UpdateSlotWindowBody>;

// ---- Counters ----
export const CounterAdmin = z.object({
  id: Uuid,
  branchId: Uuid,
  name: z.string(),
  status: CounterStatus,
  serviceIds: z.array(Uuid),
  currentStaffId: Uuid.nullable(),
  sortOrder: z.number().int(),
  createdAt: IsoDateTime,
});
export type CounterAdmin = z.infer<typeof CounterAdmin>;

export const CreateCounterBody = z.object({
  name: z.string().trim().min(1).max(60),
  serviceIds: z.array(Uuid),
});
export type CreateCounterBody = z.infer<typeof CreateCounterBody>;

export const UpdateCounterBody = CreateCounterBody.partial();
export type UpdateCounterBody = z.infer<typeof UpdateCounterBody>;

// ---- Minions / staff ----
export const MinionAdmin = z.object({
  id: Uuid,
  branchId: Uuid,
  userId: Uuid.nullable(),
  name: z.string(),
  phone: z.string(),
  role: StaffRole,
  status: StaffStatus,
  permissions: MinionPermissions,
  counterIds: z.array(Uuid),
  createdAt: IsoDateTime,
});
export type MinionAdmin = z.infer<typeof MinionAdmin>;

export const CreateMinionBody = z.object({
  name: z.string().trim().min(1).max(80),
  phone: z.string().regex(/^\+[1-9]\d{6,14}$/, 'Expected E.164 phone'),
  counterIds: z.array(Uuid),
  permissions: MinionPermissions.partial().optional(),
});
export type CreateMinionBody = z.infer<typeof CreateMinionBody>;

export const UpdateMinionBody = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  counterIds: z.array(Uuid).optional(),
  permissions: MinionPermissions.partial().optional(),
  status: z.enum(['active', 'disabled']).optional(),
});
export type UpdateMinionBody = z.infer<typeof UpdateMinionBody>;

export const CreateBranchResult = z.object({ branch: BranchAdmin, staff: MinionAdmin });
export type CreateBranchResult = z.infer<typeof CreateBranchResult>;

// ---- Live ----
export const AdminLive = z.object({
  services: z.array(
    z.object({
      id: Uuid,
      name: z.string(),
      status: ServiceStatus,
      waiting: z.number().int(),
      bookedNotArrived: z.number().int(),
      calledNow: z.number().int(),
      avgWaitTodayMin: z.number().nullable(),
      longestWaitMin: z.number().nullable(),
      etaNewJoinerMin: z.number().nullable(),
    }),
  ),
  counters: z.array(
    z.object({
      id: Uuid,
      name: z.string(),
      status: CounterStatus,
      minion: z.object({ id: Uuid, name: z.string() }).nullable(),
      current: StaffTicket.nullable(),
      servedToday: z.number().int(),
    }),
  ),
  totals: z.object({
    joinedToday: z.number().int(),
    servedToday: z.number().int(),
    noShowToday: z.number().int(),
    cancelledToday: z.number().int(),
  }),
});
export type AdminLive = z.infer<typeof AdminLive>;

export const ServiceQueueQuery = z.object({ include: z.enum(['booked']).optional() });
export type ServiceQueueQuery = z.infer<typeof ServiceQueueQuery>;

export const RemoveTicketBody = z.object({ reason: z.string().max(200).optional() }).optional();
export type RemoveTicketBody = z.infer<typeof RemoveTicketBody>;

// ---- Announcements ----
export const Announcement = z.object({
  id: Uuid,
  message: z.string().max(280),
  /** null = whole branch */
  serviceIds: z.array(Uuid).nullable(),
  expiresAt: IsoDateTime.nullable(),
  createdBy: Uuid.nullable(),
  createdAt: IsoDateTime,
});
export type Announcement = z.infer<typeof Announcement>;

export const CreateAnnouncementBody = z.object({
  message: z.string().trim().min(1).max(280),
  serviceIds: z.array(Uuid).optional(),
  expiresInMinutes: z.number().int().min(1).max(10_080).optional(),
});
export type CreateAnnouncementBody = z.infer<typeof CreateAnnouncementBody>;

// ---- Insights ----
export const InsightTotals = z.object({
  joined: z.number().int(),
  booked: z.number().int(),
  served: z.number().int(),
  noShow: z.number().int(),
  cancelled: z.number().int(),
  noShowRate: z.number(),
  cancelRate: z.number(),
  avgWaitMin: z.number().nullable(),
  avgServiceMin: z.number().nullable(),
});
export type InsightTotals = z.infer<typeof InsightTotals>;

export const Insights = z.object({
  range: z.object({ from: LocalDate, to: LocalDate }),
  totals: InsightTotals,
  byService: z.array(
    InsightTotals.extend({ serviceId: Uuid, name: z.string(), configuredAvgServiceMin: z.number() }),
  ),
  byCounter: z.array(
    z.object({ counterId: Uuid, name: z.string(), served: z.number().int(), avgServiceMin: z.number().nullable() }),
  ),
  heatmap: Heatmap,
  daily: z.array(
    z.object({ date: LocalDate, joined: z.number().int(), served: z.number().int(), avgWaitMin: z.number().nullable() }),
  ),
});
export type Insights = z.infer<typeof Insights>;

export const InsightsQuery = z.object({
  from: LocalDate.optional(),
  to: LocalDate.optional(),
  serviceId: Uuid.optional(),
});
export type InsightsQuery = z.infer<typeof InsightsQuery>;

export const Suggestion = z.object({
  serviceId: Uuid,
  serviceName: z.string(),
  field: z.literal('avgServiceMinutes'),
  current: z.number(),
  suggested: z.number(),
  sampleSize: z.number().int(),
  message: z.string(),
});
export type Suggestion = z.infer<typeof Suggestion>;

export const ApplySuggestionBody = z.object({
  serviceId: Uuid,
  field: z.literal('avgServiceMinutes'),
  value: z.number().min(1).max(240),
});
export type ApplySuggestionBody = z.infer<typeof ApplySuggestionBody>;
