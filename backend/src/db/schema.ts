// NOTE: only `import type` from @qless/shared here so drizzle-kit can load this file without bundling shared.
import { sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import type {
  ActorType,
  BranchSettings,
  BranchType,
  CounterStatus,
  Lane,
  MinionPermissions,
  NotifChannel,
  NotifStatus,
  NotifTrigger,
  ServiceConfig,
  ServiceStatus,
  SlotWindowStatus,
  StaffRole,
  StaffStatus,
  TicketEventType,
  TicketSource,
  TicketStatus,
} from '@qless/shared';

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const createdAt = () => ts('created_at').notNull().defaultNow();
const updatedAt = () => ts('updated_at').notNull().defaultNow();

export const users = pgTable('users', {
  id: uuid('id').primaryKey(),
  phone: text('phone').notNull().unique(),
  name: text('name'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const branches = pgTable('branches', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  type: text('type').$type<BranchType>().notNull(),
  address: text('address'),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  timezone: text('timezone').notNull().default('Asia/Kolkata'),
  settings: jsonb('settings').$type<BranchSettings>().notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdBy: uuid('created_by')
    .notNull()
    .references(() => users.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const staff = pgTable(
  'staff',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id),
    phone: text('phone').notNull(),
    name: text('name').notNull(),
    role: text('role').$type<StaffRole>().notNull(),
    status: text('status').$type<StaffStatus>().notNull().default('invited'),
    permissions: jsonb('permissions').$type<MinionPermissions>().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [unique('staff_branch_phone_uq').on(t.branchId, t.phone), index('staff_phone_idx').on(t.phone), index('staff_user_idx').on(t.userId)],
);

export const services = pgTable(
  'services',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description'),
    tokenPrefix: text('token_prefix').notNull(),
    status: text('status').$type<ServiceStatus>().notNull().default('open'),
    sortOrder: integer('sort_order').notNull().default(0),
    config: jsonb('config').$type<ServiceConfig>().notNull(),
    isDeleted: boolean('is_deleted').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [unique('services_branch_prefix_uq').on(t.branchId, t.tokenPrefix)],
);

export const counters = pgTable('counters', {
  id: uuid('id').primaryKey().defaultRandom(),
  branchId: uuid('branch_id')
    .notNull()
    .references(() => branches.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  status: text('status').$type<CounterStatus>().notNull().default('closed'),
  currentStaffId: uuid('current_staff_id').references(() => staff.id),
  // FK to tickets added lazily (circular) via reference function
  currentTicketId: uuid('current_ticket_id').references((): AnyPgColumn => tickets.id),
  sortOrder: integer('sort_order').notNull().default(0),
  isDeleted: boolean('is_deleted').notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const counterServices = pgTable(
  'counter_services',
  {
    counterId: uuid('counter_id')
      .notNull()
      .references(() => counters.id, { onDelete: 'cascade' }),
    serviceId: uuid('service_id')
      .notNull()
      .references(() => services.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.counterId, t.serviceId] })],
);

export const staffCounters = pgTable(
  'staff_counters',
  {
    staffId: uuid('staff_id')
      .notNull()
      .references(() => staff.id, { onDelete: 'cascade' }),
    counterId: uuid('counter_id')
      .notNull()
      .references(() => counters.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.staffId, t.counterId] })],
);

export const counterSessions = pgTable('counter_sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  counterId: uuid('counter_id')
    .notNull()
    .references(() => counters.id),
  staffId: uuid('staff_id')
    .notNull()
    .references(() => staff.id),
  openedAt: ts('opened_at').notNull().defaultNow(),
  closedAt: ts('closed_at'),
});

export const slotWindows = pgTable(
  'slot_windows',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    serviceId: uuid('service_id')
      .notNull()
      .references(() => services.id, { onDelete: 'cascade' }),
    startsAt: ts('starts_at').notNull(),
    endsAt: ts('ends_at').notNull(),
    capacity: integer('capacity').notNull(),
    bookedCount: integer('booked_count').notNull().default(0),
    status: text('status').$type<SlotWindowStatus>().notNull().default('open'),
    isOverride: boolean('is_override').notNull().default(false),
  },
  (t) => [
    unique('slot_windows_service_starts_uq').on(t.serviceId, t.startsAt),
    index('slot_windows_service_starts_idx').on(t.serviceId, t.startsAt),
    check('slot_windows_capacity_ck', sql`${t.capacity} >= 0`),
    check('slot_windows_booked_ck', sql`${t.bookedCount} >= 0`),
  ],
);

export const tokenSequences = pgTable(
  'token_sequences',
  {
    serviceId: uuid('service_id')
      .notNull()
      .references(() => services.id, { onDelete: 'cascade' }),
    localDate: date('local_date', { mode: 'string' }).notNull(),
    lastNumber: integer('last_number').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.serviceId, t.localDate] })],
);

export const serviceRuntime = pgTable('service_runtime', {
  serviceId: uuid('service_id')
    .primaryKey()
    .references(() => services.id, { onDelete: 'cascade' }),
  localDate: date('local_date', { mode: 'string' }).notNull(),
  bookedInCycle: integer('booked_in_cycle').notNull().default(0),
  walkInInCycle: integer('walk_in_in_cycle').notNull().default(0),
  version: bigint('version', { mode: 'number' }).notNull().default(0),
});

export const tickets = pgTable(
  'tickets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id),
    serviceId: uuid('service_id')
      .notNull()
      .references(() => services.id),
    originalServiceId: uuid('original_service_id')
      .notNull()
      .references(() => services.id),
    userId: uuid('user_id').references(() => users.id),
    name: text('name').notNull(),
    phone: text('phone'),
    tokenNumber: integer('token_number').notNull(),
    tokenLabel: text('token_label').notNull(),
    localDate: date('local_date', { mode: 'string' }).notNull(),
    source: text('source').$type<TicketSource>().notNull(),
    lane: text('lane').$type<Lane>(),
    status: text('status').$type<TicketStatus>().notNull(),
    /** Epoch-ms based key; numeric(20,6) mapped to JS number (precision fine for ms epoch + 6 decimals within 2^53). */
    positionKey: numeric('position_key', { precision: 20, scale: 6, mode: 'number' }),
    slotWindowId: uuid('slot_window_id').references(() => slotWindows.id),
    counterId: uuid('counter_id').references(() => counters.id),
    servedBy: uuid('served_by').references(() => staff.id),
    skipCount: integer('skip_count').notNull().default(0),
    deferCount: integer('defer_count').notNull().default(0),
    skipGraceEndsAt: ts('skip_grace_ends_at'),
    approachingNotifiedAt: ts('approaching_notified_at'),
    geoVerified: boolean('geo_verified'),
    geoDistanceM: integer('geo_distance_m'),
    docsAcknowledged: boolean('docs_acknowledged').notNull().default(false),
    partySize: integer('party_size'),
    priorityClass: text('priority_class'),
    joinedAt: ts('joined_at').notNull().defaultNow(),
    checkedInAt: ts('checked_in_at'),
    calledAt: ts('called_at'),
    completedAt: ts('completed_at'),
    version: integer('version').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('tickets_queue_idx').on(t.serviceId, t.lane, t.positionKey).where(sql`${t.status} = 'waiting'`),
    index('tickets_user_active').on(t.userId, t.branchId).where(sql`${t.status} in ('booked','waiting','called','skipped')`),
    index('tickets_branch_day').on(t.branchId, t.localDate),
    index('tickets_slot').on(t.slotWindowId).where(sql`${t.status} = 'booked'`),
  ],
);

export const ticketEvents = pgTable(
  'ticket_events',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    ticketId: uuid('ticket_id')
      .notNull()
      .references(() => tickets.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id').notNull(),
    serviceId: uuid('service_id').notNull(),
    type: text('type').$type<TicketEventType>().notNull(),
    actorType: text('actor_type').$type<ActorType>().notNull(),
    actorId: uuid('actor_id'),
    counterId: uuid('counter_id'),
    data: jsonb('data').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [index('ticket_events_service_created_idx').on(t.serviceId, t.createdAt), index('ticket_events_ticket_idx').on(t.ticketId)],
);

export interface NotificationPayload {
  title: string;
  body: string;
  url?: string;
  vars?: Record<string, unknown>;
}

export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ticketId: uuid('ticket_id')
      .notNull()
      .references(() => tickets.id, { onDelete: 'cascade' }),
    userId: uuid('user_id'),
    channel: text('channel').$type<NotifChannel>().notNull(),
    trigger: text('trigger').$type<NotifTrigger>().notNull(),
    status: text('status').$type<NotifStatus>().notNull().default('pending'),
    payload: jsonb('payload').$type<NotificationPayload>().notNull(),
    provider: text('provider'),
    providerRef: text('provider_ref'),
    attempts: integer('attempts').notNull().default(0),
    response: jsonb('response').$type<Record<string, unknown>>(),
    error: text('error'),
    scheduledAt: ts('scheduled_at').notNull().defaultNow(),
    sentAt: ts('sent_at'),
    createdAt: createdAt(),
  },
  (t) => [index('notifications_ticket_idx').on(t.ticketId), index('notifications_created_idx').on(t.createdAt.desc())],
);

export const pushSubscriptions = pgTable('push_subscriptions', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  endpoint: text('endpoint').notNull().unique(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  userAgent: text('user_agent'),
  createdAt: createdAt(),
  lastUsedAt: ts('last_used_at'),
});

export const announcements = pgTable(
  'announcements',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    serviceIds: uuid('service_ids').array(),
    message: text('message').notNull(),
    expiresAt: ts('expires_at'),
    createdBy: uuid('created_by').references(() => staff.id),
    createdAt: createdAt(),
  },
  (t) => [check('announcements_message_len_ck', sql`length(${t.message}) <= 280`)],
);

export const serviceStatsHourly = pgTable(
  'service_stats_hourly',
  {
    serviceId: uuid('service_id')
      .notNull()
      .references(() => services.id, { onDelete: 'cascade' }),
    localDate: date('local_date', { mode: 'string' }).notNull(),
    hour: smallint('hour').notNull(),
    joined: integer('joined').notNull().default(0),
    booked: integer('booked').notNull().default(0),
    served: integer('served').notNull().default(0),
    noShow: integer('no_show').notNull().default(0),
    cancelled: integer('cancelled').notNull().default(0),
    waitSecSum: bigint('wait_sec_sum', { mode: 'number' }).notNull().default(0),
    waitCount: integer('wait_count').notNull().default(0),
    serviceSecSum: bigint('service_sec_sum', { mode: 'number' }).notNull().default(0),
    serviceCount: integer('service_count').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.serviceId, t.localDate, t.hour] })],
);

export const dailyUserCounts = pgTable(
  'daily_user_counts',
  {
    userId: uuid('user_id').notNull(),
    branchId: uuid('branch_id').notNull(),
    localDate: date('local_date', { mode: 'string' }).notNull(),
    count: integer('count').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.branchId, t.localDate] })],
);

export type UserRow = typeof users.$inferSelect;
export type BranchRow = typeof branches.$inferSelect;
export type StaffRow = typeof staff.$inferSelect;
export type ServiceRow = typeof services.$inferSelect;
export type CounterRow = typeof counters.$inferSelect;
export type CounterServiceRow = typeof counterServices.$inferSelect;
export type StaffCounterRow = typeof staffCounters.$inferSelect;
export type CounterSessionRow = typeof counterSessions.$inferSelect;
export type SlotWindowRow = typeof slotWindows.$inferSelect;
export type TokenSequenceRow = typeof tokenSequences.$inferSelect;
export type ServiceRuntimeRow = typeof serviceRuntime.$inferSelect;
export type TicketRow = typeof tickets.$inferSelect;
export type NewTicketRow = typeof tickets.$inferInsert;
export type TicketEventRow = typeof ticketEvents.$inferSelect;
export type NotificationRow = typeof notifications.$inferSelect;
export type PushSubscriptionRow = typeof pushSubscriptions.$inferSelect;
export type AnnouncementRow = typeof announcements.$inferSelect;
export type ServiceStatsHourlyRow = typeof serviceStatsHourly.$inferSelect;
export type DailyUserCountRow = typeof dailyUserCounts.$inferSelect;

export const ALL_TABLES = [
  'users', 'branches', 'staff', 'services', 'counters', 'counter_services', 'staff_counters', 'counter_sessions',
  'slot_windows', 'token_sequences', 'service_runtime', 'tickets', 'ticket_events', 'notifications',
  'push_subscriptions', 'announcements', 'service_stats_hourly', 'daily_user_counts',
] as const;
