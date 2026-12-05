import { randomUUID } from 'node:crypto';
import { addDays, weekdayOf, zonedToUtc, type WeekdayKey } from '@qless/shared';
import type { NewTicketRow } from '../db/schema';
import { ticketEvents } from '../db/schema';
import { formatTokenLabel } from '../repo/queue';

export type NewEvent = typeof ticketEvents.$inferInsert;

export interface HistoryService {
  id: string;
  prefix: string;
  /** daily tickets on a normal weekday */
  dailyBase: number;
  /** share of tickets that are bookings (checked in at the window) */
  bookingShare: number;
  /** actual service duration (minutes), normal distribution */
  serviceMeanMin: number;
  serviceSdMin: number;
  /** wait multiplier */
  waitFactor: number;
  counters: Array<{ id: string; staffId: string }>;
}

export interface HistoryInput {
  branchId: string;
  tz: string;
  /** last local date to generate is today - 1 */
  today: string;
  days: number;
  services: HistoryService[];
  seed?: number;
}

export interface HistoryOutput {
  tickets: NewTicketRow[];
  events: NewEvent[];
  sequences: Array<{ serviceId: string; localDate: string; lastNumber: number }>;
}

/** Hour-of-day demand curve (morning peak 10-12, post-lunch peak 14-15). */
const HOUR_WEIGHT: Record<number, number> = { 9: 0.5, 10: 1.4, 11: 1.5, 12: 0.9, 13: 0.5, 14: 1.3, 15: 1.2, 16: 0.8, 17: 0.3 };
const WEEKDAY_FACTOR: Record<WeekdayKey, number> = { mon: 1.4, tue: 1, wed: 1, thu: 1, fri: 1.1, sat: 0.6, sun: 0 };

const FIRST = ['Aarav', 'Diya', 'Vivaan', 'Ananya', 'Rohan', 'Ishita', 'Karthik', 'Meera', 'Arjun', 'Priya', 'Sanjay', 'Lakshmi', 'Rahul', 'Divya', 'Manoj', 'Neha', 'Kavya', 'Imran', 'Farah', 'Joseph'];
const LAST = ['Sharma', 'Iyer', 'Reddy', 'Nair', 'Gowda', 'Patel', 'Rao', 'Menon', 'Das', 'Kumar', 'Singh', 'Shetty', 'Khan', 'D\'Souza'];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateHistory(input: HistoryInput): HistoryOutput {
  const rng = mulberry32(input.seed ?? 20240601);
  const normal = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
  const pick = <T>(arr: T[]): T => arr[Math.floor(rng() * arr.length)]!;
  const hours = Object.keys(HOUR_WEIGHT).map(Number);
  const totalW = hours.reduce((s, h) => s + HOUR_WEIGHT[h]!, 0);
  const pickHour = (): number => {
    let r = rng() * totalW;
    for (const h of hours) {
      r -= HOUR_WEIGHT[h]!;
      if (r <= 0) return h;
    }
    return 11;
  };

  const out: HistoryOutput = { tickets: [], events: [], sequences: [] };

  for (let back = input.days; back >= 1; back--) {
    const date = addDays(input.today, -back);
    const mult = WEEKDAY_FACTOR[weekdayOf(date)];
    if (mult === 0) continue;
    const dayStart = zonedToUtc(date, '00:00', input.tz).getTime();

    for (const svc of input.services) {
      const n = Math.round(svc.dailyBase * mult * (0.85 + rng() * 0.3));
      type Draft = { entry: number; hour: number; booking: boolean };
      const drafts: Draft[] = [];
      for (let i = 0; i < n; i++) {
        const hour = pickHour();
        const minute = hour === 9 ? 30 + Math.floor(rng() * 30) : hour === 17 ? Math.floor(rng() * 30) : Math.floor(rng() * 60);
        drafts.push({ entry: dayStart + ((hour * 60 + minute) * 60 + Math.floor(rng() * 60)) * 1000, hour, booking: rng() < svc.bookingShare });
      }
      drafts.sort((a, b) => a.entry - b.entry);

      drafts.forEach((d, idx) => {
        const num = idx + 1;
        const id = randomUUID();
        const r = rng();
        const outcome: 'served' | 'no_show' | 'cancelled' = r < 0.88 ? 'served' : r < 0.95 ? 'no_show' : 'cancelled';
        const load = (HOUR_WEIGHT[d.hour] ?? 0.5) / 1.5;
        const waitMin = Math.max(1, (3 + 14 * load) * (0.6 + rng() * 0.8) * svc.waitFactor * (d.booking ? 0.7 : 1));
        const entry = new Date(d.entry);
        const joinedAt = d.booking ? new Date(d.entry - (2 + rng() * 46) * 3_600_000) : entry;
        const counter = pick(svc.counters);
        let calledAt: Date | null = null;
        let completedAt: Date;
        if (outcome === 'cancelled') {
          completedAt = new Date(d.entry + (3 + rng() * 17) * 60_000);
        } else {
          calledAt = new Date(d.entry + waitMin * 60_000);
          const dur = outcome === 'served' ? Math.max(1, svc.serviceMeanMin + svc.serviceSdMin * normal()) : 10;
          completedAt = new Date(calledAt.getTime() + dur * 60_000);
        }
        const name = `${pick(FIRST)} ${pick(LAST)}`;
        out.tickets.push({
          id,
          branchId: input.branchId,
          serviceId: svc.id,
          originalServiceId: svc.id,
          userId: null,
          name,
          phone: null,
          tokenNumber: num,
          tokenLabel: formatTokenLabel(svc.prefix, num),
          localDate: date,
          source: d.booking ? 'booking' : 'walk_in',
          lane: d.booking ? 'booked' : 'walk_in',
          status: outcome,
          positionKey: null,
          counterId: calledAt ? counter.id : null,
          servedBy: outcome === 'served' ? counter.staffId : null,
          skipCount: outcome === 'no_show' ? 1 : 0,
          joinedAt,
          checkedInAt: d.booking ? entry : null,
          calledAt,
          completedAt,
          version: 1,
          createdAt: joinedAt,
          updatedAt: completedAt,
        });

        const ev = (type: NewEvent['type'], at: Date, actor: 'user' | 'minion' | 'system', data: Record<string, unknown> = {}): void => {
          out.events.push({
            ticketId: id,
            branchId: input.branchId,
            serviceId: svc.id,
            type,
            actorType: actor,
            counterId: actor === 'minion' ? counter.id : null,
            data,
            createdAt: at,
          });
        };
        if (d.booking) {
          ev('booked', joinedAt, 'user');
          ev('checked_in', entry, 'user');
        } else {
          ev('created', joinedAt, 'user');
        }
        if (calledAt) ev('called', calledAt, 'minion');
        if (outcome === 'served') ev('served', completedAt, 'minion');
        else if (outcome === 'no_show') ev('no_show', completedAt, 'system');
        else ev('cancelled', completedAt, 'user');
      });

      out.sequences.push({ serviceId: svc.id, localDate: date, lastNumber: n });
    }
  }
  return out;
}
