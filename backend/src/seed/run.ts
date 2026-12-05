import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import {
  ADMIN_PERMISSIONS,
  DEFAULT_MINION_PERMISSIONS,
  localDate,
  materializeBranchSettings,
  materializeServiceConfig,
  type BranchSettings,
  type WeeklySchedule,
} from '@qless/shared';
import { db } from '../db/client';
import {
  branches,
  counterServices,
  counters,
  dailyUserCounts,
  services,
  staff,
  staffCounters,
  ticketEvents,
  tickets,
  tokenSequences,
  users,
} from '../db/schema';
import { logger } from '../lib/logger';
import { now } from '../lib/time';
import { generateSlots } from '../usecases/slots';
import { rollupAllStats } from '../usecases/stats';
import { generateHistory } from './history';

export interface SeedOptions {
  /** wipe the demo branch(es) first */
  reset?: boolean;
  withRestaurant?: boolean;
  /** number of synthetic history days (default 28) */
  historyDays?: number;
}

export interface SeedResult {
  skipped: boolean;
  branchId?: string;
  tickets?: number;
  events?: number;
}

export const DEMO_SLUG = 'csc-demo';
export const BISTRO_SLUG = 'demo-bistro';
export const SEED_OWNER_PHONE = '+919000000000';
export const ADMIN_PHONE = '+919000000001';
export const MINION_PHONES = { suresh: '+919000000002', kiran: '+919000000003' } as const;
export const TEST_USER_PHONES = Array.from({ length: 10 }, (_, i) => `+9190000010${String(i + 1).padStart(2, '0')}`);

const chunk = <T>(arr: T[], n: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
};

function latLng(): { lat: number; lng: number } {
  const lat = Number(process.env.SEED_LAT);
  const lng = Number(process.env.SEED_LNG);
  return {
    lat: process.env.SEED_LAT && Number.isFinite(lat) ? lat : 12.9410,
    lng: process.env.SEED_LNG && Number.isFinite(lng) ? lng : 77.5655,
  };
}

const monSat = (start: string, end: string): WeeklySchedule => {
  const day = [{ start, end }];
  return { mon: day, tue: day, wed: day, thu: day, fri: day, sat: day, sun: [] };
};

async function wipeBranches(slugs: string[]): Promise<void> {
  const rows = await db.select({ id: branches.id }).from(branches).where(inArray(branches.slug, slugs));
  const ids = rows.map((r) => r.id);
  if (!ids.length) return;
  await db.transaction(async (tx) => {
    await tx.update(counters).set({ currentTicketId: null }).where(inArray(counters.branchId, ids));
    // notifications + ticket_events cascade from tickets
    await tx.delete(tickets).where(inArray(tickets.branchId, ids));
    await tx.delete(dailyUserCounts).where(inArray(dailyUserCounts.branchId, ids));
    // staff, services, counters, slots, runtime, stats cascade from branches
    await tx.delete(branches).where(inArray(branches.id, ids));
  });
}

async function ensureOwner(): Promise<string> {
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.phone, SEED_OWNER_PHONE));
  if (existing) return existing.id;
  const id = randomUUID();
  await db.insert(users).values({ id, phone: SEED_OWNER_PHONE, name: 'Qless Seed' });
  return id;
}

export async function runSeed(opts: SeedOptions = {}): Promise<SeedResult> {
  if (opts.reset) await wipeBranches([DEMO_SLUG, BISTRO_SLUG]);

  const [existing] = await db.select({ id: branches.id }).from(branches).where(eq(branches.slug, DEMO_SLUG));
  if (existing) {
    logger.info('csc-demo already exists; use --reset to recreate');
    if (opts.withRestaurant) await seedRestaurant(await ensureOwner());
    return { skipped: true, branchId: existing.id };
  }

  const ownerId = await ensureOwner();
  const { lat, lng } = latLng();
  const settings: BranchSettings = materializeBranchSettings('public_service', {
    operatingHours: monSat('09:30', '17:30'),
    defaultGeofenceRadiusMeters: 500,
  });

  const [branch] = await db
    .insert(branches)
    .values({
      slug: DEMO_SLUG,
      name: 'Citizen Service Centre — Demo',
      type: 'public_service',
      address: 'BMS College of Engineering, Bull Temple Road, Basavanagudi, Bengaluru, Karnataka 560019',
      lat,
      lng,
      timezone: 'Asia/Kolkata',
      settings,
      createdBy: ownerId,
    })
    .returning();
  const branchId = branch!.id;

  // ---- staff
  const [meena, suresh, kiran] = await db
    .insert(staff)
    .values([
      { branchId, phone: ADMIN_PHONE, name: 'Meena', role: 'admin', status: 'active', permissions: ADMIN_PERMISSIONS },
      { branchId, phone: MINION_PHONES.suresh, name: 'Suresh', role: 'minion', status: 'active', permissions: { ...DEFAULT_MINION_PERMISSIONS } },
      { branchId, phone: MINION_PHONES.kiran, name: 'Kiran', role: 'minion', status: 'active', permissions: { ...DEFAULT_MINION_PERMISSIONS } },
    ])
    .returning();
  void meena;

  // ---- services
  const cfg = (patch: Parameters<typeof materializeServiceConfig>[2]) => materializeServiceConfig('public_service', settings, patch);
  const [svcA, svcU, svcG] = await db
    .insert(services)
    .values([
      {
        branchId,
        name: 'Aadhaar – New Enrolment',
        tokenPrefix: 'A',
        sortOrder: 1,
        config: cfg({ mode: 'slots', avgServiceMinutes: 15, slots: { windowMinutes: 30, capacityPerWindow: 6, bookingCutoffMinutes: 0 } }),
      },
      {
        branchId,
        name: 'Aadhaar – Update (Name/Address/DOB)',
        tokenPrefix: 'U',
        sortOrder: 2,
        config: cfg({
          mode: 'hybrid',
          avgServiceMinutes: 8,
          queue: { bookedToWalkInRatio: [2, 1] },
          slots: { windowMinutes: 60, capacityPerWindow: 12, bookingCutoffMinutes: 0 },
          noShow: { policy: 'grace', graceMinutes: 10 },
        }),
      },
      {
        branchId,
        name: 'General Enquiry',
        tokenPrefix: 'G',
        sortOrder: 3,
        config: cfg({ mode: 'walk_in', avgServiceMinutes: 4, noShow: { policy: 'push_back' } }),
      },
    ])
    .returning();
  const [A, U, G] = [svcA!, svcU!, svcG!];

  // ---- counters
  const cs = await db
    .insert(counters)
    .values([1, 2, 3, 4].map((i) => ({ branchId, name: `Counter ${i}`, sortOrder: i })))
    .returning();
  const [c1, c2, c3, c4] = cs.sort((a, b) => a.sortOrder - b.sortOrder) as [(typeof cs)[0], (typeof cs)[0], (typeof cs)[0], (typeof cs)[0]];
  await db.insert(counterServices).values([
    { counterId: c1.id, serviceId: A.id },
    { counterId: c1.id, serviceId: U.id },
    { counterId: c2.id, serviceId: A.id },
    { counterId: c2.id, serviceId: U.id },
    { counterId: c3.id, serviceId: U.id },
    { counterId: c3.id, serviceId: G.id },
    { counterId: c4.id, serviceId: G.id },
  ]);
  await db.insert(staffCounters).values([
    { staffId: suresh!.id, counterId: c1.id },
    { staffId: suresh!.id, counterId: c2.id },
    { staffId: kiran!.id, counterId: c3.id },
    { staffId: kiran!.id, counterId: c4.id },
  ]);

  // ---- history
  const sureshC = (c: { id: string }) => ({ id: c.id, staffId: suresh!.id });
  const kiranC = (c: { id: string }) => ({ id: c.id, staffId: kiran!.id });
  const hist = generateHistory({
    branchId,
    tz: branch!.timezone,
    today: localDate(now(), branch!.timezone),
    days: opts.historyDays ?? 28,
    services: [
      { id: A.id, prefix: 'A', dailyBase: 34, bookingShare: 1, serviceMeanMin: 16, serviceSdMin: 4, waitFactor: 1, counters: [sureshC(c1), sureshC(c2)] },
      { id: U.id, prefix: 'U', dailyBase: 80, bookingShare: 0.55, serviceMeanMin: 11, serviceSdMin: 3, waitFactor: 1, counters: [sureshC(c1), sureshC(c2), kiranC(c3)] },
      { id: G.id, prefix: 'G', dailyBase: 60, bookingShare: 0, serviceMeanMin: 4.2, serviceSdMin: 1.3, waitFactor: 0.7, counters: [kiranC(c3), kiranC(c4)] },
    ],
  });
  for (const b of chunk(hist.tickets, 500)) await db.insert(tickets).values(b);
  for (const b of chunk(hist.events, 2000)) await db.insert(ticketEvents).values(b);
  for (const b of chunk(hist.sequences, 1000)) await db.insert(tokenSequences).values(b);

  await rollupAllStats();
  const slots = await generateSlots();

  if (opts.withRestaurant) await seedRestaurant(ownerId);

  logger.info({ tickets: hist.tickets.length, events: hist.events.length, windows: slots.created }, 'seed complete');
  return { skipped: false, branchId, tickets: hist.tickets.length, events: hist.events.length };
}

async function seedRestaurant(ownerId: string): Promise<void> {
  const [exists] = await db.select({ id: branches.id }).from(branches).where(eq(branches.slug, BISTRO_SLUG));
  if (exists) return;
  const { lat, lng } = latLng();
  const settings = materializeBranchSettings('restaurant');
  const [b] = await db
    .insert(branches)
    .values({ slug: BISTRO_SLUG, name: 'Demo Bistro', type: 'restaurant', address: 'Demo Road, Bengaluru', lat, lng, timezone: 'Asia/Kolkata', settings, createdBy: ownerId })
    .returning();
  await db.insert(staff).values({ branchId: b!.id, phone: ADMIN_PHONE, name: 'Meena', role: 'admin', status: 'active', permissions: ADMIN_PERMISSIONS });
  const [s] = await db
    .insert(services)
    .values({ branchId: b!.id, name: 'Table Waitlist', tokenPrefix: 'T', sortOrder: 1, config: materializeServiceConfig('restaurant', settings) })
    .returning();
  const [c] = await db.insert(counters).values({ branchId: b!.id, name: 'Host Stand', sortOrder: 1 }).returning();
  await db.insert(counterServices).values({ counterId: c!.id, serviceId: s!.id });
}
