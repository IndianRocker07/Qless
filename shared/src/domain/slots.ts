import type { ServiceConfig } from '../config/serviceConfig';
import type { WeeklySchedule } from '../config/schedule';
import { addDays, hhmmToMinutes, minutesToHhmm, weekdayOf, zonedToUtc } from './time';

export type GeneratedWindow = { startsAt: Date; endsAt: Date; capacity: number; localDate: string };

export function generateWindows(
  schedule: WeeklySchedule,
  windowMinutes: number,
  capacity: number,
  fromDate: string,
  days: number,
  tz: string,
): GeneratedWindow[] {
  const out: GeneratedWindow[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(fromDate, i);
    const ranges = [...schedule[weekdayOf(date)]].sort((a, b) => (a.start < b.start ? -1 : 1));
    for (const r of ranges) {
      const s = hhmmToMinutes(r.start);
      const e = hhmmToMinutes(r.end);
      for (let t = s; t < e; t += windowMinutes) {
        const len = Math.min(windowMinutes, e - t);
        if (len < windowMinutes / 2) break;
        out.push({
          startsAt: zonedToUtc(date, minutesToHhmm(t), tz),
          endsAt: zonedToUtc(date, minutesToHhmm(t + len), tz),
          capacity,
          localDate: date,
        });
      }
    }
  }
  return out;
}

export function checkInBounds(
  window: { startsAt: Date; endsAt: Date },
  slots: ServiceConfig['slots'],
): { opensAt: Date; closesAt: Date } {
  return {
    opensAt: new Date(window.startsAt.getTime() - slots.earlyCheckInMinutes * 60_000),
    closesAt: new Date(window.endsAt.getTime() + slots.lateGraceMinutes * 60_000),
  };
}

/**
 * Time-based bookability of a slot window (ignores blocked/full).
 * - 'past'   : the window has ended (now >= endsAt).
 * - 'closed' : not ended, but booking has closed (inside the lead-time cutoff, or in progress when a cutoff is set).
 * - 'open'   : bookable. With bookingCutoffMinutes = 0 a window stays bookable until it ends (in-progress allowed).
 * Booking closes at startsAt - cutoff; with cutoff 0 it closes at endsAt.
 */
export function slotTimeStatus(
  window: { startsAt: Date; endsAt: Date },
  at: Date,
  bookingCutoffMinutes: number,
): 'past' | 'closed' | 'open' {
  const nowMs = at.getTime();
  if (nowMs >= window.endsAt.getTime()) return 'past';
  const closeMs = bookingCutoffMinutes > 0 ? window.startsAt.getTime() - bookingCutoffMinutes * 60_000 : window.endsAt.getTime();
  return nowMs >= closeMs ? 'closed' : 'open';
}
