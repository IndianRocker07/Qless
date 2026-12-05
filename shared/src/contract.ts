import { z } from 'zod';
import type { MinionPermissions } from './config';
import { IdParams, listOf } from './schemas/common';
import {
  BranchPublic,
  DisplayBoard,
  DisplayQuery,
  Health,
  Heatmap,
  PublicBranchParams,
  PublicServiceParams,
  PublicSlots,
  PublicSlotsQuery,
} from './schemas/public';
import { DeletePushSubscriptionBody, Me, PushSubscriptionBody, StaffMe, UpdateMeBody } from './schemas/me';
import { CheckInBody, CreateTicketBody, ListTicketsQuery, TicketList, TicketView } from './schemas/tickets';
import { ExpectedVersionBody } from './schemas/common';
import {
  CallSpecificBody,
  CallSpecificParams,
  ConsoleResult,
  CounterIdParams,
  MinionConsole,
  NextBody,
  NextResult,
  OpenCounterBody,
  SearchTicketsQuery,
  SearchTicketsResult,
  StaffCheckInResult,
  TicketActionResult,
  TransferBody,
} from './schemas/staff';
import {
  AdminLive,
  Announcement,
  ApplySuggestionBody,
  BranchAdmin,
  CounterAdmin,
  CreateAnnouncementBody,
  CreateBranchBody,
  CreateBranchResult,
  CreateCounterBody,
  CreateMinionBody,
  CreateServiceBody,
  DeleteServiceQuery,
  Insights,
  InsightsQuery,
  ListSlotWindowsQuery,
  MinionAdmin,
  RemoveTicketBody,
  ServiceAdmin,
  ServiceQueueQuery,
  SetServiceStatusBody,
  SlotWindowAdmin,
  Suggestion,
  UpdateBranchBody,
  UpdateCounterBody,
  UpdateMinionBody,
  UpdateServiceBody,
  UpdateSlotWindowBody,
} from './schemas/admin';
import {
  DevInbox,
  DevInboxQuery,
  DevSimulateBody,
  DevSimulateResult,
  DevTimeTravelBody,
  DevTimeTravelResult,
} from './schemas/dev';
import { StaffTicketAdmin } from './schemas/staff';

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';
export type AuthLevel = 'public' | 'user' | 'staff' | 'minion' | 'admin';

export interface EndpointDef {
  method: HttpMethod;
  /** full path incl. '/v1', Hono-style params: '/v1/tickets/:id' */
  path: string;
  auth: AuthLevel;
  /** minion permission required (admin bypasses) */
  permission?: keyof MinionPermissions;
  params?: z.ZodTypeAny;
  query?: z.ZodTypeAny;
  body?: z.ZodTypeAny;
  /** null => 204 No Content */
  res: z.ZodTypeAny | null;
  /** default 200 (204 when res is null) */
  status?: 200 | 201 | 204;
  /** only registered when DEV_ROUTES_ENABLED */
  dev?: true;
}

const ItemsOf = listOf;
const TicketParams = IdParams;

export const contract = {
  // ---------------- Public ----------------
  getPublicBranch: { method: 'GET', path: '/v1/public/branches/:slug', auth: 'public', params: PublicBranchParams, res: BranchPublic },
  getPublicSlots: {
    method: 'GET',
    path: '/v1/public/services/:serviceId/slots',
    auth: 'public',
    params: PublicServiceParams,
    query: PublicSlotsQuery,
    res: PublicSlots,
  },
  getPublicHeatmap: {
    method: 'GET',
    path: '/v1/public/services/:serviceId/heatmap',
    auth: 'public',
    params: PublicServiceParams,
    res: Heatmap,
  },
  getDisplayBoard: {
    method: 'GET',
    path: '/v1/public/branches/:slug/display',
    auth: 'public',
    params: PublicBranchParams,
    query: DisplayQuery,
    res: DisplayBoard,
  },
  health: { method: 'GET', path: '/v1/health', auth: 'public', res: Health },

  // ---------------- User ----------------
  getMe: { method: 'GET', path: '/v1/me', auth: 'user', res: Me },
  updateMe: { method: 'PATCH', path: '/v1/me', auth: 'user', body: UpdateMeBody, res: Me },
  createTicket: { method: 'POST', path: '/v1/tickets', auth: 'user', body: CreateTicketBody, res: TicketView, status: 201 },
  listTickets: { method: 'GET', path: '/v1/tickets', auth: 'user', query: ListTicketsQuery, res: TicketList },
  getTicket: { method: 'GET', path: '/v1/tickets/:id', auth: 'user', params: TicketParams, res: TicketView },
  cancelTicket: {
    method: 'POST',
    path: '/v1/tickets/:id/cancel',
    auth: 'user',
    params: TicketParams,
    body: ExpectedVersionBody,
    res: TicketView,
  },
  deferTicket: {
    method: 'POST',
    path: '/v1/tickets/:id/defer',
    auth: 'user',
    params: TicketParams,
    body: ExpectedVersionBody,
    res: TicketView,
  },
  checkInTicket: {
    method: 'POST',
    path: '/v1/tickets/:id/check-in',
    auth: 'user',
    params: TicketParams,
    body: CheckInBody,
    res: TicketView,
  },
  rejoinTicket: { method: 'POST', path: '/v1/tickets/:id/rejoin', auth: 'user', params: TicketParams, res: TicketView },
  createPushSubscription: {
    method: 'POST',
    path: '/v1/push-subscriptions',
    auth: 'user',
    body: PushSubscriptionBody,
    res: null,
    status: 204,
  },
  deletePushSubscription: {
    method: 'DELETE',
    path: '/v1/push-subscriptions',
    auth: 'user',
    body: DeletePushSubscriptionBody,
    res: null,
    status: 204,
  },

  // ---------------- Staff & minion ----------------
  getStaffMe: { method: 'GET', path: '/v1/staff/me', auth: 'user', res: StaffMe },
  openCounter: {
    method: 'POST',
    path: '/v1/minion/counters/:counterId/open',
    auth: 'minion',
    params: CounterIdParams,
    body: OpenCounterBody,
    res: MinionConsole,
  },
  closeCounter: {
    method: 'POST',
    path: '/v1/minion/counters/:counterId/close',
    auth: 'minion',
    params: CounterIdParams,
    res: null,
    status: 204,
  },
  pauseCounter: {
    method: 'POST',
    path: '/v1/minion/counters/:counterId/pause',
    auth: 'minion',
    permission: 'canPauseCounter',
    params: CounterIdParams,
    res: MinionConsole,
  },
  resumeCounter: {
    method: 'POST',
    path: '/v1/minion/counters/:counterId/resume',
    auth: 'minion',
    permission: 'canPauseCounter',
    params: CounterIdParams,
    res: MinionConsole,
  },
  getConsole: {
    method: 'GET',
    path: '/v1/minion/counters/:counterId/console',
    auth: 'minion',
    params: CounterIdParams,
    res: MinionConsole,
  },
  callNext: {
    method: 'POST',
    path: '/v1/minion/counters/:counterId/next',
    auth: 'minion',
    params: CounterIdParams,
    body: NextBody,
    res: NextResult,
  },
  completeTicket: {
    method: 'POST',
    path: '/v1/minion/tickets/:id/complete',
    auth: 'minion',
    params: IdParams,
    res: ConsoleResult,
  },
  skipTicket: { method: 'POST', path: '/v1/minion/tickets/:id/skip', auth: 'minion', params: IdParams, res: TicketActionResult },
  recallTicket: {
    method: 'POST',
    path: '/v1/minion/tickets/:id/recall',
    auth: 'minion',
    params: IdParams,
    res: TicketActionResult,
  },
  restoreTicket: {
    method: 'POST',
    path: '/v1/minion/tickets/:id/restore',
    auth: 'minion',
    params: IdParams,
    res: TicketActionResult,
  },
  transferTicket: {
    method: 'POST',
    path: '/v1/minion/tickets/:id/transfer',
    auth: 'minion',
    permission: 'canTransfer',
    params: IdParams,
    body: TransferBody,
    res: TicketActionResult,
  },
  callSpecific: {
    method: 'POST',
    path: '/v1/minion/counters/:counterId/call/:ticketId',
    auth: 'minion',
    permission: 'canCallOutOfOrder',
    params: CallSpecificParams,
    body: CallSpecificBody,
    res: NextResult,
  },
  searchTickets: {
    method: 'GET',
    path: '/v1/minion/tickets/search',
    auth: 'minion',
    permission: 'canCheckIn',
    query: SearchTicketsQuery,
    res: SearchTicketsResult,
  },
  staffCheckIn: {
    method: 'POST',
    path: '/v1/minion/tickets/:id/check-in',
    auth: 'minion',
    permission: 'canCheckIn',
    params: IdParams,
    res: StaffCheckInResult,
  },

  // ---------------- Admin ----------------
  createBranch: {
    method: 'POST',
    path: '/v1/admin/branches',
    auth: 'user',
    body: CreateBranchBody,
    res: CreateBranchResult,
    status: 201,
  },
  getAdminBranch: { method: 'GET', path: '/v1/admin/branch', auth: 'admin', res: BranchAdmin },
  updateAdminBranch: { method: 'PATCH', path: '/v1/admin/branch', auth: 'admin', body: UpdateBranchBody, res: BranchAdmin },
  listServices: { method: 'GET', path: '/v1/admin/services', auth: 'admin', res: ItemsOf(ServiceAdmin) },
  createService: {
    method: 'POST',
    path: '/v1/admin/services',
    auth: 'admin',
    body: CreateServiceBody,
    res: ServiceAdmin,
    status: 201,
  },
  getService: { method: 'GET', path: '/v1/admin/services/:id', auth: 'admin', params: IdParams, res: ServiceAdmin },
  updateService: {
    method: 'PATCH',
    path: '/v1/admin/services/:id',
    auth: 'admin',
    params: IdParams,
    body: UpdateServiceBody,
    res: ServiceAdmin,
  },
  deleteService: {
    method: 'DELETE',
    path: '/v1/admin/services/:id',
    auth: 'admin',
    params: IdParams,
    query: DeleteServiceQuery,
    res: null,
    status: 204,
  },
  setServiceStatus: {
    method: 'POST',
    path: '/v1/admin/services/:id/status',
    auth: 'admin',
    params: IdParams,
    body: SetServiceStatusBody,
    res: ServiceAdmin,
  },
  listSlotWindows: {
    method: 'GET',
    path: '/v1/admin/services/:id/slot-windows',
    auth: 'admin',
    params: IdParams,
    query: ListSlotWindowsQuery,
    res: ItemsOf(SlotWindowAdmin),
  },
  updateSlotWindow: {
    method: 'PATCH',
    path: '/v1/admin/slot-windows/:id',
    auth: 'admin',
    params: IdParams,
    body: UpdateSlotWindowBody,
    res: SlotWindowAdmin,
  },
  listCounters: { method: 'GET', path: '/v1/admin/counters', auth: 'admin', res: ItemsOf(CounterAdmin) },
  createCounter: {
    method: 'POST',
    path: '/v1/admin/counters',
    auth: 'admin',
    body: CreateCounterBody,
    res: CounterAdmin,
    status: 201,
  },
  updateCounter: {
    method: 'PATCH',
    path: '/v1/admin/counters/:id',
    auth: 'admin',
    params: IdParams,
    body: UpdateCounterBody,
    res: CounterAdmin,
  },
  deleteCounter: { method: 'DELETE', path: '/v1/admin/counters/:id', auth: 'admin', params: IdParams, res: null, status: 204 },
  listMinions: { method: 'GET', path: '/v1/admin/minions', auth: 'admin', res: ItemsOf(MinionAdmin) },
  createMinion: {
    method: 'POST',
    path: '/v1/admin/minions',
    auth: 'admin',
    body: CreateMinionBody,
    res: MinionAdmin,
    status: 201,
  },
  updateMinion: {
    method: 'PATCH',
    path: '/v1/admin/minions/:id',
    auth: 'admin',
    params: IdParams,
    body: UpdateMinionBody,
    res: MinionAdmin,
  },
  deleteMinion: { method: 'DELETE', path: '/v1/admin/minions/:id', auth: 'admin', params: IdParams, res: null, status: 204 },
  getAdminLive: { method: 'GET', path: '/v1/admin/live', auth: 'admin', res: AdminLive },
  getServiceQueue: {
    method: 'GET',
    path: '/v1/admin/services/:id/queue',
    auth: 'admin',
    params: IdParams,
    query: ServiceQueueQuery,
    res: ItemsOf(StaffTicketAdmin),
  },
  removeTicket: {
    method: 'DELETE',
    path: '/v1/admin/tickets/:id',
    auth: 'admin',
    params: IdParams,
    body: RemoveTicketBody,
    res: null,
    status: 204,
  },
  listAnnouncements: { method: 'GET', path: '/v1/admin/announcements', auth: 'admin', res: ItemsOf(Announcement) },
  createAnnouncement: {
    method: 'POST',
    path: '/v1/admin/announcements',
    auth: 'admin',
    body: CreateAnnouncementBody,
    res: Announcement,
    status: 201,
  },
  deleteAnnouncement: {
    method: 'DELETE',
    path: '/v1/admin/announcements/:id',
    auth: 'admin',
    params: IdParams,
    res: null,
    status: 204,
  },
  getInsights: { method: 'GET', path: '/v1/admin/insights', auth: 'admin', query: InsightsQuery, res: Insights },
  getSuggestions: {
    method: 'GET',
    path: '/v1/admin/insights/suggestions',
    auth: 'admin',
    res: ItemsOf(Suggestion),
  },
  applySuggestion: {
    method: 'POST',
    path: '/v1/admin/insights/suggestions/apply',
    auth: 'admin',
    body: ApplySuggestionBody,
    res: ServiceAdmin,
  },

  // ---------------- Dev-only ----------------
  devInbox: { method: 'GET', path: '/v1/dev/inbox', auth: 'public', query: DevInboxQuery, res: DevInbox, dev: true },
  devSimulate: {
    method: 'POST',
    path: '/v1/dev/simulate',
    auth: 'public',
    body: DevSimulateBody,
    res: DevSimulateResult,
    dev: true,
  },
  devTimeTravel: {
    method: 'POST',
    path: '/v1/dev/time-travel',
    auth: 'public',
    body: DevTimeTravelBody,
    res: DevTimeTravelResult,
    dev: true,
  },
} as const satisfies Record<string, EndpointDef>;

export type Contract = typeof contract;
export type EndpointKey = keyof Contract;

type InferOrUndefined<S> = S extends z.ZodTypeAny ? z.infer<S> : undefined;
type Field<K extends EndpointKey, F extends 'params' | 'query' | 'body' | 'res'> = Contract[K] extends Record<F, infer S>
  ? S
  : undefined;

export type EndpointParams<K extends EndpointKey> = InferOrUndefined<Field<K, 'params'>>;
export type EndpointQuery<K extends EndpointKey> = InferOrUndefined<Field<K, 'query'>>;
export type EndpointBody<K extends EndpointKey> = InferOrUndefined<Field<K, 'body'>>;
export type EndpointRes<K extends EndpointKey> = InferOrUndefined<Field<K, 'res'>>;
