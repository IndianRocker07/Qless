import { z } from 'zod';
import { NotifChannel, ServiceMode } from '../enums';
import { WeeklySchedule } from './schedule';

export const ServiceConfig = z
  .object({
    mode: ServiceMode,
    avgServiceMinutes: z.number().min(1).max(240),
    queue: z.object({
      maxWaiting: z.number().int().min(1).nullable(),
      bookedToWalkInRatio: z
        .tuple([z.number().int().min(0), z.number().int().min(0)])
        .refine(([b, w]) => b + w > 0, { message: 'Ratio must not be 0:0' }),
      multiServiceSelection: z.literal('oldest_first'),
    }),
    presence: z.object({
      onJoin: z.boolean(),
      onBooking: z.boolean(),
      onCheckIn: z.boolean(),
      radiusMeters: z.number().int().min(50).max(50_000),
      onLocationUnavailable: z.enum(['block', 'allow_flagged']),
      maxAccuracyMeters: z.number().int().min(50).max(5_000),
    }),
    slots: z.object({
      windowMinutes: z.number().int().min(10).max(480),
      capacityPerWindow: z.number().int().min(1).max(1000),
      schedule: WeeklySchedule.nullable(),
      bookingHorizonDays: z.number().int().min(0).max(60),
      bookingCutoffMinutes: z.number().int().min(0).max(1440),
      earlyCheckInMinutes: z.number().int().min(0).max(240),
      lateGraceMinutes: z.number().int().min(0).max(240),
      onMissedWindow: z.enum(['expire', 'convert_to_walk_in']),
    }),
    noShow: z.object({
      policy: z.enum(['grace', 'push_back', 'remove']),
      graceMinutes: z.number().int().min(1).max(120),
      pushBackPositions: z.number().int().min(1).max(50),
      maxSkips: z.number().int().min(1).max(5),
    }),
    userDefer: z.object({
      enabled: z.boolean(),
      positions: z.number().int().min(1).max(50),
      maxDefers: z.number().int().min(1).max(5),
    }),
    notifications: z.object({
      channels: z.object({
        webPush: z.boolean(),
        sms: z.boolean(),
        voice: z.boolean(),
        whatsapp: z.boolean(),
      }),
      approaching: z.object({
        enabled: z.boolean(),
        basis: z.enum(['people_ahead', 'minutes_ahead']),
        threshold: z.number().int().min(1).max(120),
        channels: z.array(NotifChannel),
      }),
      onCalled: z.boolean(),
      onSkipped: z.boolean(),
      slotReminderMinutes: z.number().int().min(5).max(1440).nullable(),
    }),
    requirements: z.object({
      items: z.array(z.string().min(1).max(120)).max(20),
      requireAcknowledgement: z.boolean(),
    }),
    publicDisplay: z.object({
      showHeatmap: z.boolean(),
      showWaitingCount: z.boolean(),
      showEta: z.boolean(),
    }),
    transfer: z.object({
      allowed: z.boolean(),
      placement: z.enum(['keep_original_time', 'front', 'back']),
    }),
    restaurant: z.object({ partySize: z.object({ enabled: z.literal(false) }) }),
  })
  .superRefine((cfg, ctx) => {
    // approaching.channels must be a subset of enabled channels ∪ in_app
    const c = cfg.notifications.channels;
    const enabled: Record<string, boolean> = {
      in_app: true,
      web_push: c.webPush,
      sms: c.sms,
      voice: c.voice,
      whatsapp: c.whatsapp,
    };
    cfg.notifications.approaching.channels.forEach((ch, i) => {
      if (!enabled[ch]) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['notifications', 'approaching', 'channels', i],
          message: `Channel "${ch}" is not enabled`,
        });
      }
    });
  });
export type ServiceConfig = z.infer<typeof ServiceConfig>;
