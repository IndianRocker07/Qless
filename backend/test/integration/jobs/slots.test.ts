import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { localParts, type WeeklySchedule } from '@qless/shared';
import { closeDb, db } from '../../../src/db/client';
import { services, slotWindows, tickets } from '../../../src/db/schema';
import { now } from '../../../src/lib/time';
import { generateSlots, sweepMissed } from '../../../src/usecases/slots';
import { insertBranch, insertService } from '../../helpers/factories';
import { resetDb } from '../../helpers/pg';
import { insertTicket } from './_helpers';

const day = (s: string, e: string) => [{ start: s, end: e }];
const sched = (s: string, e: string): WeeklySchedule => ({ mon: day(s, e), tue: day(s, e), wed: day(s, e), thu: day(s, e), fri: day(s, e), sat: day(s, e), sun: day(s, e) });

describe('slot generation', () => {
  beforeEach(resetDb);
  afterAll(closeDb);

  async function setup(extra: object = {}) {
    const branch = await insertBranch();
    const svc = await insertService(branch, {
      config: { mode: 'slots', slots: { windowMinutes: 60, capacityPerWindow: 4, bookingHorizonDays: 2, schedule: sched('09:00', '12:00') }, ...extra } as never,
    });
    return { branch, svc };
  }
  const count = async (serviceId: string) => (await db.select().from(slotWindows).where(eq(slotWindows.serviceId, serviceId))).length;

  it('creates windows for horizon+1 days and is idempotent', async () => {
    const { svc } = await setup();
    const r1 = await generateSlots(svc.id);
    expect(r1.created).toBe(9);
    expect(await count(svc.id)).toBe(9);
    const r2 = await generateSlots(svc.id);
    expect(r2).toMatchObject({ created: 0, updated: 0, deleted: 0 });
    expect(await count(svc.id)).toBe(9);
  });

  it('skips walk_in services and generates for all when no id is given', async () => {
    const { branch, svc } = await setup();
    const walk = await insertService(branch, { config: { mode: 'walk_in' } as never });
    const r = await generateSlots();
    expect(r.services).toBe(1);
    expect(await count(walk.id)).toBe(0);
    expect(await count(svc.id)).toBe(9);
  });

  it('uses branch operating hours when the service schedule is null', async () => {
    const branch = await insertBranch({ settings: { operatingHours: sched('10:00', '11:00') } as never });
    const svc = await insertService(branch, { config: { mode: 'slots', slots: { windowMinutes: 30, bookingHorizonDays: 0, schedule: null } } as never });
    await generateSlots(svc.id);
    expect(await count(svc.id)).toBe(2);
  });

  it('preserves override / booked windows and regenerates on schedule change', async () => {
    const { svc } = await setup();
    await generateSlots(svc.id);
    const t = now();
    const future = (await db.select().from(slotWindows).where(eq(slotWindows.serviceId, svc.id))).filter((w) => w.startsAt > t).sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
    const at11 = future.filter((w) => localParts(w.startsAt, 'Asia/Kolkata').minutes === 11 * 60);
    expect(at11.length).toBeGreaterThanOrEqual(2);
    await db.update(slotWindows).set({ bookedCount: 1 }).where(eq(slotWindows.id, at11[0]!.id));
    await db.update(slotWindows).set({ isOverride: true, capacity: 99 }).where(eq(slotWindows.id, at11[1]!.id));

    // shrink schedule to 09:00-11:00 (11:00 window disappears)
    const [row] = await db.select().from(services).where(eq(services.id, svc.id));
    await db.update(services).set({ config: { ...row!.config, slots: { ...row!.config.slots, schedule: sched('09:00', '11:00'), capacityPerWindow: 5 } } }).where(eq(services.id, svc.id));
    const r = await generateSlots(svc.id);
    expect(r.keptStale).toBeGreaterThanOrEqual(2);

    const after = await db.select().from(slotWindows).where(eq(slotWindows.serviceId, svc.id));
    const byId = new Map(after.map((w) => [w.id, w]));
    expect(byId.get(at11[0]!.id)?.bookedCount).toBe(1);
    expect(byId.get(at11[1]!.id)?.capacity).toBe(99);
    // any other future 11:00 window is gone; future 09:00/10:00 windows got the new capacity
    for (const w of after.filter((w) => w.startsAt > t && !w.isOverride && w.bookedCount === 0)) {
      expect(localParts(w.startsAt, 'Asia/Kolkata').minutes).toBeLessThan(11 * 60);
      expect(w.capacity).toBe(5);
    }
  });

  it('sweepMissed expires booked tickets past ends_at + lateGrace (expire policy only)', async () => {
    const { branch, svc } = await setup({ slots: { windowMinutes: 60, capacityPerWindow: 4, bookingHorizonDays: 2, schedule: sched('09:00', '12:00'), onMissedWindow: 'expire', lateGraceMinutes: 15 } });
    const convert = await insertService(branch, { config: { mode: 'slots', slots: { onMissedWindow: 'convert_to_walk_in', lateGraceMinutes: 15 } } as never });
    const t = now();
    const mk = async (serviceId: string, endsAgoMin: number) => {
      const [w] = await db
        .insert(slotWindows)
        .values({ serviceId, startsAt: new Date(t.getTime() - (endsAgoMin + 60) * 60_000), endsAt: new Date(t.getTime() - endsAgoMin * 60_000), capacity: 4, bookedCount: 1 })
        .returning();
      return w!;
    };
    const wOld = await mk(svc.id, 30); // 30 min past end > 15 grace
    const wRecent = await mk(svc.id, 5); // inside grace
    const wConv = await mk(convert.id, 30);
    const a = await insertTicket(branch, svc, { status: 'booked', lane: null, positionKey: null, source: 'booking', slotWindowId: wOld.id });
    const b = await insertTicket(branch, svc, { status: 'booked', lane: null, positionKey: null, source: 'booking', slotWindowId: wRecent.id });
    const c = await insertTicket(branch, convert, { status: 'booked', lane: null, positionKey: null, source: 'booking', slotWindowId: wConv.id });
    expect(await sweepMissed()).toBe(1);
    const st = async (id: string) => (await db.select().from(tickets).where(eq(tickets.id, id)))[0]!;
    expect((await st(a.id)).status).toBe('expired');
    expect((await st(a.id)).completedAt).not.toBeNull();
    expect((await st(b.id)).status).toBe('booked');
    expect((await st(c.id)).status).toBe('booked');
    expect(await sweepMissed()).toBe(0);
  });
});
