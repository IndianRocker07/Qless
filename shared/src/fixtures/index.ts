import type { EndpointKey, EndpointRes } from '../contract';
import { ID } from './ids';
import * as d from './dtos';

export * from './dtos';
export { ID } from './ids';

type Fixtures = { [K in EndpointKey]: EndpointRes<K> };

/** One sample response per contract endpoint (undefined for 204 endpoints). */
export const fixtures: Fixtures = {
  getPublicBranch: d.branchPublic,
  getPublicSlots: d.publicSlots,
  getPublicHeatmap: d.heatmap,
  getDisplayBoard: d.displayBoard,
  health: { ok: true, db: true, worker: true },

  getMe: d.me,
  updateMe: d.me,
  createTicket: d.ticketView,
  listTickets: { items: [d.ticketView, d.bookedTicketView] },
  getTicket: d.ticketView,
  cancelTicket: { ...d.ticketView, status: 'cancelled', allowedActions: [], position: null, peopleAhead: null, etaMinutes: null, version: 4 },
  deferTicket: { ...d.ticketView, position: 9, peopleAhead: 8, etaMinutes: 40, version: 4, defer: { enabled: true, positions: 5, remaining: 0 }, allowedActions: ['cancel'] },
  checkInTicket: { ...d.bookedTicketView, status: 'waiting', lane: 'booked', checkedInAt: '2026-12-05T10:50:00+05:30', position: 2, peopleAhead: 1, etaMinutes: 6, geoVerified: true, allowedActions: ['cancel'], version: 2 },
  rejoinTicket: { ...d.ticketView, version: 7, skip: null },
  createPushSubscription: undefined,
  deletePushSubscription: undefined,

  getStaffMe: d.staffMe,
  openCounter: d.minionConsole,
  closeCounter: undefined,
  pauseCounter: { ...d.minionConsole, counter: { ...d.minionConsole.counter, status: 'paused' } },
  resumeCounter: d.minionConsole,
  getConsole: d.minionConsole,
  callNext: d.nextResult,
  completeTicket: { console: { ...d.minionConsole, current: null } },
  skipTicket: { ticket: { ...d.staffTicketCurrent, status: 'skipped', skipCount: 1, version: 6 }, console: { ...d.minionConsole, current: null } },
  recallTicket: { ticket: { ...d.staffTicketCurrent, version: 6 }, console: d.minionConsole },
  restoreTicket: { ticket: { ...d.staffTicketCurrent, status: 'waiting', calledAt: null, counterId: null, version: 7 }, console: d.minionConsole },
  transferTicket: { ticket: { ...d.staffTicketNext, serviceId: ID.svcDocs, serviceName: 'Document Submission', version: 3 }, console: d.minionConsole },
  callSpecific: d.nextResult,
  searchTickets: { items: [d.staffTicketNext] },
  staffCheckIn: { ticket: { ...d.staffTicketNext, status: 'waiting', geoVerified: null } },

  createBranch: { branch: d.branchAdmin, staff: d.adminStaff },
  getAdminBranch: d.branchAdmin,
  updateAdminBranch: d.branchAdmin,
  listServices: { items: [d.serviceAdmin] },
  createService: d.serviceAdmin,
  getService: d.serviceAdmin,
  updateService: d.serviceAdmin,
  deleteService: undefined,
  setServiceStatus: { ...d.serviceAdmin, status: 'paused' },
  listSlotWindows: { items: [d.slotWindowAdmin] },
  updateSlotWindow: { ...d.slotWindowAdmin, capacity: 8, isOverride: true },
  listCounters: { items: [d.counterAdmin] },
  createCounter: d.counterAdmin,
  updateCounter: d.counterAdmin,
  deleteCounter: undefined,
  listMinions: { items: [d.minionAdmin, d.adminStaff] },
  createMinion: { ...d.minionAdmin, userId: null, status: 'invited' },
  updateMinion: d.minionAdmin,
  deleteMinion: undefined,
  getAdminLive: d.adminLive,
  getServiceQueue: { items: [d.staffTicketAdmin] },
  removeTicket: undefined,
  listAnnouncements: { items: [d.announcement] },
  createAnnouncement: d.announcement,
  deleteAnnouncement: undefined,
  getInsights: d.insights,
  getSuggestions: { items: [d.suggestion] },
  applySuggestion: { ...d.serviceAdmin, config: { ...d.serviceAdmin.config, avgServiceMinutes: 4 } },

  devInbox: { items: [d.devInboxItem] },
  devSimulate: { created: 3, ticketIds: [ID.ticketMine, ID.ticketCurrent, ID.ticketNext] },
  devTimeTravel: { offsetMinutes: 60, now: '2026-12-05T11:15:00+05:30' },
};
