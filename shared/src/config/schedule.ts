import { z } from 'zod';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export const TimeRange = z
  .object({
    start: z.string().regex(HHMM, 'Expected HH:mm'),
    end: z.string().regex(HHMM, 'Expected HH:mm'),
  })
  .refine((r) => r.start < r.end, { message: 'start must be before end' });
export type TimeRange = z.infer<typeof TimeRange>;

const DayRanges = z.array(TimeRange).superRefine((ranges, ctx) => {
  const sorted = [...ranges].sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i]!.start < sorted[i - 1]!.end) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Time ranges must not overlap' });
      return;
    }
  }
});

export const WeeklySchedule = z.object({
  mon: DayRanges,
  tue: DayRanges,
  wed: DayRanges,
  thu: DayRanges,
  fri: DayRanges,
  sat: DayRanges,
  sun: DayRanges,
});
export type WeeklySchedule = z.infer<typeof WeeklySchedule>;

export type Weekday = keyof WeeklySchedule;
export const WEEKDAYS: readonly Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
