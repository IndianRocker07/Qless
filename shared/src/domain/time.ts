import type { TimeRange, WeeklySchedule } from '../config/schedule';

export type WeekdayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
const WEEKDAY_BY_UTC_DAY: WeekdayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

const dtfCache = new Map<string, Intl.DateTimeFormat>();
function dtf(tz: string): Intl.DateTimeFormat {
  let f = dtfCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    dtfCache.set(tz, f);
  }
  return f;
}

function rawParts(at: Date, tz: string) {
  const o: Record<string, number> = {};
  for (const p of dtf(tz).formatToParts(at)) {
    if (p.type !== 'literal') o[p.type] = Number(p.value);
  }
  return {
    year: o.year!,
    month: o.month!,
    day: o.day!,
    hour: (o.hour ?? 0) % 24,
    minute: o.minute!,
    second: o.second!,
  };
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

function parseDate(localDate: string): { y: number; m: number; d: number } {
  const [y, m, d] = localDate.split('-').map(Number);
  return { y: y!, m: m!, d: d! };
}

export function weekdayOf(localDate: string): WeekdayKey {
  const { y, m, d } = parseDate(localDate);
  return WEEKDAY_BY_UTC_DAY[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]!;
}

export function addDays(localDate: string, n: number): string {
  const { y, m, d } = parseDate(localDate);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return `${pad(dt.getUTCFullYear(), 4)}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function localDate(at: Date, tz: string): string {
  const p = rawParts(at, tz);
  return `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}`;
}

export function localParts(
  at: Date,
  tz: string,
): { date: string; weekday: WeekdayKey; minutes: number; hour: number } {
  const p = rawParts(at, tz);
  const date = `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}`;
  return { date, weekday: weekdayOf(date), minutes: p.hour * 60 + p.minute, hour: p.hour };
}

export function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h! * 60 + m!;
}

export function minutesToHhmm(min: number): string {
  return `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
}

/** Convert a wall-clock time in `tz` to the UTC instant. */
export function zonedToUtc(localDateStr: string, hhmm: string, tz: string): Date {
  const { y, m, d } = parseDate(localDateStr);
  const mins = hhmmToMinutes(hhmm);
  const wall = Date.UTC(y, m - 1, d, 0, mins);
  let guess = wall;
  for (let i = 0; i < 2; i++) {
    const p = rawParts(new Date(guess), tz);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    guess += wall - asUtc;
  }
  return new Date(guess);
}

function sortedRanges(ranges: TimeRange[]): TimeRange[] {
  return [...ranges].sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
}

export function todayRanges(at: Date, schedule: WeeklySchedule, tz: string): TimeRange[] {
  return sortedRanges(schedule[localParts(at, tz).weekday]);
}

export function isWithinSchedule(at: Date, schedule: WeeklySchedule, tz: string): boolean {
  const { weekday, minutes } = localParts(at, tz);
  return schedule[weekday].some((r) => minutes >= hhmmToMinutes(r.start) && minutes < hhmmToMinutes(r.end));
}

export function dayEnd(localDateStr: string, schedule: WeeklySchedule, tz: string): Date {
  const ranges = schedule[weekdayOf(localDateStr)];
  if (ranges.length === 0) return zonedToUtc(localDateStr, '23:59', tz);
  const latest = ranges.reduce((a, r) => (r.end > a ? r.end : a), '00:00');
  return zonedToUtc(localDateStr, latest, tz);
}

/** `at` itself if currently open, else the next range start within 8 days, else null. */
export function nextOpenAt(at: Date, schedule: WeeklySchedule, tz: string): Date | null {
  if (isWithinSchedule(at, schedule, tz)) return at;
  const today = localDate(at, tz);
  for (let i = 0; i <= 8; i++) {
    const date = addDays(today, i);
    for (const r of sortedRanges(schedule[weekdayOf(date)])) {
      const start = zonedToUtc(date, r.start, tz);
      if (start.getTime() > at.getTime()) return start;
    }
  }
  return null;
}
