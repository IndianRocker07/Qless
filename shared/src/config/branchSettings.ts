import { z } from 'zod';
import { DisplayNameFormat } from '../enums';
import { MinionPermissions } from './permissions';
import { WeeklySchedule } from './schedule';

export const BranchSettings = z.object({
  operatingHours: WeeklySchedule,
  defaultGeofenceRadiusMeters: z.number().int().min(50).max(50_000),
  activeTicketLimit: z.object({
    max: z.number().int().min(1).max(10),
    scope: z.enum(['branch', 'service']),
  }),
  dailyTicketLimitPerUser: z.number().int().min(1).max(50),
  display: z.object({
    nameFormat: DisplayNameFormat,
    voiceAnnouncements: z.boolean(),
    upNextCount: z.number().int().min(0).max(10),
  }),
  defaultMinionPermissions: MinionPermissions,
});
export type BranchSettings = z.infer<typeof BranchSettings>;
