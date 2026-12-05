import { presetFor } from '../config';
import type { BranchPublic, DisplayBoard, Heatmap, ServiceSummary, SlotWindowPublic, PublicSlots } from '../schemas/public';
import type { Me, StaffMe } from '../schemas/me';
import type { TicketView } from '../schemas/tickets';
import type { MinionConsole, NextResult, StaffTicket, StaffTicketAdmin } from '../schemas/staff';
import type {
  AdminLive,
  Announcement,
  BranchAdmin,
  CounterAdmin,
  Insights,
  MinionAdmin,
  ServiceAdmin,
  SlotWindowAdmin,
  Suggestion,
} from '../schemas/admin';
import type { DevInboxItem } from '../schemas/dev';
import { branchTopic, ticketTopic } from '../realtime';
import { ID } from './ids';

const preset = presetFor('public_service');
const clone = <T>(v: T): T => structuredClone(v);

export const BRANCH_NAME = 'Citizen Service Centre — Demo';
export const BRANCH_SLUG = 'csc-demo';
const T0 = '2026-12-05T10:15:00+05:30';

// ---------- Public ----------
export const serviceGeneralSummary: ServiceSummary = {
  id: ID.svcGeneral,
  name: 'General Enquiry',
  description: 'Questions, forms and general guidance',
  tokenPrefix: 'G',
  mode: 'walk_in',
  status: 'open',
  waitingCount: 7,
  etaMinutes: 28,
  nowServing: ['G-035'],
  requirements: { items: [], requireAcknowledgement: false },
  presence: { onJoin: true, onBooking: true, onCheckIn: true, radiusMeters: 500, onLocationUnavailable: 'block' },
  showHeatmap: true,
};

export const serviceDocsSummary: ServiceSummary = {
  id: ID.svcDocs,
  name: 'Document Submission',
  description: 'Submit and verify application documents',
  tokenPrefix: 'D',
  mode: 'hybrid',
  status: 'open',
  waitingCount: 4,
  etaMinutes: 22,
  nowServing: ['D-012'],
  requirements: { items: ['Aadhaar card (original)', 'Address proof', 'Two passport photos'], requireAcknowledgement: true },
  presence: { onJoin: true, onBooking: false, onCheckIn: true, radiusMeters: 500, onLocationUnavailable: 'allow_flagged' },
  showHeatmap: true,
};

export const branchPublic: BranchPublic = {
  id: ID.branch,
  slug: BRANCH_SLUG,
  name: BRANCH_NAME,
  type: 'public_service',
  address: 'BMS College of Engineering, Bull Temple Road, Basavanagudi, Bengaluru, Karnataka 560019',
  lat: 12.9410,
  lng: 77.5655,
  timezone: 'Asia/Kolkata',
  isOpenNow: true,
  todayHours: [{ start: '09:00', end: '17:00' }],
  announcement: { message: 'Counter 2 closes for lunch from 1:00 to 1:30 PM.', createdAt: '2026-12-05T09:30:00+05:30' },
  services: [serviceGeneralSummary, serviceDocsSummary],
};

export const slotWindowsPublic: SlotWindowPublic[] = [
  { id: ID.slot1, startsAt: '2026-12-05T11:00:00+05:30', endsAt: '2026-12-05T11:30:00+05:30', capacity: 6, remaining: 2, status: 'open' },
  { id: ID.slot2, startsAt: '2026-12-05T11:30:00+05:30', endsAt: '2026-12-05T12:00:00+05:30', capacity: 6, remaining: 0, status: 'full' },
  { id: ID.slot3, startsAt: '2026-12-05T09:00:00+05:30', endsAt: '2026-12-05T09:30:00+05:30', capacity: 6, remaining: 0, status: 'past' },
];

export const publicSlots: PublicSlots = { date: '2026-12-05', windows: slotWindowsPublic };

function heatMatrix(base: number): (number | null)[][] {
  return Array.from({ length: 7 }, (_d, d) =>
    Array.from({ length: 24 }, (_h, h) => {
      if (h < 9 || h >= 17) return null;
      const peak = h >= 10 && h <= 12 ? 2 : 1;
      return Math.round((base * peak * (d >= 5 ? 0.5 : 1) + (h % 3)) * 10) / 10;
    }),
  );
}

export const heatmap: Heatmap = {
  weeks: 4,
  matrix: heatMatrix(6),
  waitMatrix: heatMatrix(9),
  today: Array.from({ length: 24 }, (_h, h) => (h >= 9 && h < 17 ? (h < 11 ? 8 : null) : null)),
};

export const displayBoard: DisplayBoard = {
  branch: { id: ID.branch, name: BRANCH_NAME, slug: BRANCH_SLUG },
  joinUrl: `https://qless.example.in/b/${BRANCH_SLUG}`,
  voiceAnnouncements: true,
  nameFormat: 'first_name_initial',
  counters: [
    {
      id: ID.counter1,
      name: 'Counter 1',
      status: 'open',
      nowServing: { tokenLabel: 'G-035', displayName: 'Ravi K.', serviceName: 'General Enquiry', calledAt: T0 },
    },
    { id: ID.counter2, name: 'Counter 2', status: 'paused', nowServing: null },
  ],
  upNext: [
    {
      serviceId: ID.svcGeneral,
      serviceName: 'General Enquiry',
      tokens: [
        { tokenLabel: 'G-036', displayName: 'Anita S.' },
        { tokenLabel: 'G-037', displayName: 'Mohammed F.' },
      ],
    },
  ],
  announcement: { message: 'Counter 2 closes for lunch from 1:00 to 1:30 PM.' },
  realtime: { branchTopic: branchTopic(ID.branch) },
};

// ---------- User ----------
export const me: Me = {
  id: ID.user,
  phone: '+919876543210',
  name: 'Ravi Kumar',
  staffMemberships: [{ branchId: ID.branch, branchName: BRANCH_NAME, role: 'admin' }],
};

export const ticketView: TicketView = {
  id: ID.ticketMine,
  version: 3,
  tokenLabel: 'U-042',
  name: 'Ravi Kumar',
  status: 'waiting',
  lane: 'walk_in',
  source: 'walk_in',
  service: { id: ID.svcGeneral, name: 'General Enquiry' },
  branch: {
    id: ID.branch,
    slug: BRANCH_SLUG,
    name: BRANCH_NAME,
    address: 'BMS College of Engineering, Bull Temple Road, Basavanagudi, Bengaluru, Karnataka 560019',
    lat: 12.9410,
    lng: 77.5655,
  },
  position: 4,
  peopleAhead: 3,
  etaMinutes: 15,
  nowServing: ['U-038'],
  slotWindow: null,
  counter: null,
  calledAt: null,
  joinedAt: '2026-12-05T10:02:00+05:30',
  checkedInAt: null,
  skip: null,
  defer: { enabled: true, positions: 5, remaining: 1 },
  requirements: [],
  geoVerified: true,
  allowedActions: ['cancel', 'defer'],
  announcement: null,
  realtime: { ticketTopic: ticketTopic(ID.ticketMine), branchTopic: branchTopic(ID.branch) },
};

export const bookedTicketView: TicketView = {
  ...ticketView,
  id: ID.ticketNext,
  tokenLabel: 'D-018',
  status: 'booked',
  lane: null,
  source: 'booking',
  service: { id: ID.svcDocs, name: 'Document Submission' },
  position: null,
  peopleAhead: null,
  etaMinutes: null,
  slotWindow: {
    startsAt: '2026-12-05T11:00:00+05:30',
    endsAt: '2026-12-05T11:30:00+05:30',
    checkInOpensAt: '2026-12-05T10:45:00+05:30',
    checkInClosesAt: '2026-12-05T11:15:00+05:30',
  },
  geoVerified: null,
  allowedActions: ['cancel', 'check_in'],
  requirements: ['Aadhaar card (original)', 'Address proof', 'Two passport photos'],
};

export const staffMe: StaffMe = {
  memberships: [
    {
      staffId: ID.staffAdmin,
      branch: { id: ID.branch, name: BRANCH_NAME, slug: BRANCH_SLUG },
      role: 'admin',
      permissions: { canChooseService: true, canCallOutOfOrder: true, canTransfer: true, canCheckIn: true, canPauseCounter: true },
      counters: [
        { id: ID.counter1, name: 'Counter 1', status: 'open' },
        { id: ID.counter2, name: 'Counter 2', status: 'closed' },
      ],
    },
  ],
};

// ---------- Staff ----------
export const staffTicketCurrent: StaffTicket = {
  id: ID.ticketCurrent,
  version: 5,
  tokenLabel: 'G-035',
  name: 'Ravi Kumar',
  phoneLast4: '3210',
  serviceId: ID.svcGeneral,
  serviceName: 'General Enquiry',
  lane: 'walk_in',
  source: 'walk_in',
  status: 'called',
  queueEnteredAt: '2026-12-05T09:48:00+05:30',
  calledAt: T0,
  counterId: ID.counter1,
  skipCount: 0,
  deferCount: 0,
  geoVerified: true,
  docsAcknowledged: false,
  slotWindow: null,
};

export const staffTicketNext: StaffTicket = {
  id: ID.ticketNext,
  version: 2,
  tokenLabel: 'G-036',
  name: 'Anita Sharma',
  phoneLast4: '4471',
  serviceId: ID.svcGeneral,
  serviceName: 'General Enquiry',
  lane: 'walk_in',
  source: 'walk_in',
  status: 'waiting',
  queueEnteredAt: '2026-12-05T09:55:00+05:30',
  calledAt: null,
  counterId: null,
  skipCount: 0,
  deferCount: 1,
  geoVerified: null,
  docsAcknowledged: false,
  slotWindow: null,
};

export const staffTicketAdmin: StaffTicketAdmin = { ...staffTicketNext, phone: '+919845044471' };

export const minionConsole: MinionConsole = {
  counter: { id: ID.counter1, name: 'Counter 1', status: 'open' },
  services: [
    { id: ID.svcGeneral, name: 'General Enquiry', tokenPrefix: 'G', status: 'open', waitingCount: 7, bookedWaitingCount: 0, walkInWaitingCount: 7 },
    { id: ID.svcDocs, name: 'Document Submission', tokenPrefix: 'D', status: 'open', waitingCount: 4, bookedWaitingCount: 2, walkInWaitingCount: 2 },
  ],
  current: staffTicketCurrent,
  upNext: [staffTicketNext],
  permissions: { canChooseService: true, canCallOutOfOrder: false, canTransfer: true, canCheckIn: true, canPauseCounter: true },
  stats: { servedToday: 18, avgServiceSecToday: 312 },
};

export const nextResult: NextResult = {
  outcome: 'called',
  completed: { ...staffTicketCurrent, status: 'served', version: 6 },
  called: { ...staffTicketNext, status: 'called', calledAt: T0, counterId: ID.counter1, version: 3 },
  console: minionConsole,
};

// ---------- Admin ----------
export const branchAdmin: BranchAdmin = {
  id: ID.branch,
  slug: BRANCH_SLUG,
  name: BRANCH_NAME,
  type: 'public_service',
  address: 'BMS College of Engineering, Bull Temple Road, Basavanagudi, Bengaluru, Karnataka 560019',
  lat: 12.9410,
  lng: 77.5655,
  timezone: 'Asia/Kolkata',
  settings: clone(preset.branchSettings),
  isActive: true,
  createdAt: '2026-11-20T09:00:00+05:30',
  updatedAt: '2026-12-01T18:30:00+05:30',
};

export const serviceAdmin: ServiceAdmin = {
  id: ID.svcGeneral,
  branchId: ID.branch,
  name: 'General Enquiry',
  description: 'Questions, forms and general guidance',
  tokenPrefix: 'G',
  status: 'open',
  sortOrder: 0,
  config: { ...clone(preset.serviceConfig), mode: 'walk_in' },
  createdAt: '2026-11-20T09:00:00+05:30',
  updatedAt: '2026-12-01T18:30:00+05:30',
};

export const slotWindowAdmin: SlotWindowAdmin = {
  id: ID.slot1,
  serviceId: ID.svcDocs,
  startsAt: '2026-12-05T11:00:00+05:30',
  endsAt: '2026-12-05T11:30:00+05:30',
  capacity: 6,
  bookedCount: 4,
  status: 'open',
  isOverride: false,
};

export const counterAdmin: CounterAdmin = {
  id: ID.counter1,
  branchId: ID.branch,
  name: 'Counter 1',
  status: 'open',
  serviceIds: [ID.svcGeneral, ID.svcDocs],
  currentStaffId: ID.staffMinion,
  sortOrder: 0,
  createdAt: '2026-11-20T09:00:00+05:30',
};

export const minionAdmin: MinionAdmin = {
  id: ID.staffMinion,
  branchId: ID.branch,
  userId: ID.adminUser,
  name: 'Suresh Nair',
  phone: '+919845012345',
  role: 'minion',
  status: 'active',
  permissions: { canChooseService: true, canCallOutOfOrder: false, canTransfer: true, canCheckIn: true, canPauseCounter: true },
  counterIds: [ID.counter1],
  createdAt: '2026-11-21T10:00:00+05:30',
};

export const adminStaff: MinionAdmin = {
  ...minionAdmin,
  id: ID.staffAdmin,
  userId: ID.user,
  name: 'Ravi Kumar',
  phone: '+919876543210',
  role: 'admin',
  counterIds: [],
};

export const adminLive: AdminLive = {
  services: [
    { id: ID.svcGeneral, name: 'General Enquiry', status: 'open', waiting: 7, bookedNotArrived: 0, calledNow: 1, avgWaitTodayMin: 14.5, longestWaitMin: 31, etaNewJoinerMin: 28 },
    { id: ID.svcDocs, name: 'Document Submission', status: 'open', waiting: 4, bookedNotArrived: 2, calledNow: 0, avgWaitTodayMin: 9, longestWaitMin: 17, etaNewJoinerMin: 22 },
  ],
  counters: [
    { id: ID.counter1, name: 'Counter 1', status: 'open', minion: { id: ID.staffMinion, name: 'Suresh Nair' }, current: staffTicketCurrent, servedToday: 18 },
    { id: ID.counter2, name: 'Counter 2', status: 'closed', minion: null, current: null, servedToday: 0 },
  ],
  totals: { joinedToday: 41, servedToday: 18, noShowToday: 2, cancelledToday: 3 },
};

export const announcement: Announcement = {
  id: ID.announcement,
  message: 'Counter 2 closes for lunch from 1:00 to 1:30 PM.',
  serviceIds: null,
  expiresAt: '2026-12-05T13:30:00+05:30',
  createdBy: ID.staffAdmin,
  createdAt: '2026-12-05T09:30:00+05:30',
};

export const insights: Insights = {
  range: { from: '2026-11-28', to: '2026-12-04' },
  totals: { joined: 212, booked: 64, served: 189, noShow: 9, cancelled: 14, noShowRate: 0.042, cancelRate: 0.066, avgWaitMin: 13.2, avgServiceMin: 5.4 },
  byService: [
    {
      serviceId: ID.svcGeneral,
      name: 'General Enquiry',
      joined: 140,
      booked: 0,
      served: 128,
      noShow: 5,
      cancelled: 7,
      noShowRate: 0.036,
      cancelRate: 0.05,
      avgWaitMin: 12,
      avgServiceMin: 4.1,
      configuredAvgServiceMin: 5,
    },
  ],
  byCounter: [
    { counterId: ID.counter1, name: 'Counter 1', served: 120, avgServiceMin: 5.1 },
    { counterId: ID.counter2, name: 'Counter 2', served: 69, avgServiceMin: 5.9 },
  ],
  heatmap,
  daily: [
    { date: '2026-12-03', joined: 33, served: 30, avgWaitMin: 12.5 },
    { date: '2026-12-04', joined: 38, served: 35, avgWaitMin: 14.1 },
  ],
};

export const suggestion: Suggestion = {
  serviceId: ID.svcGeneral,
  serviceName: 'General Enquiry',
  field: 'avgServiceMinutes',
  current: 5,
  suggested: 4,
  sampleSize: 128,
  message: 'General Enquiry takes 4.1 min on average; ETAs would be more accurate with 4.',
};

// ---------- Dev ----------
export const devInboxItem: DevInboxItem = {
  id: ID.notification,
  ticketId: ID.ticketMine,
  userId: ID.user,
  channel: 'sms',
  trigger: 'approaching',
  status: 'simulated',
  provider: 'mock',
  payload: { title: 'Almost your turn', body: 'U-042: 2 people ahead of you at Citizen Service Centre — Demo.', url: `/t/${ID.ticketMine}` },
  createdAt: '2026-12-05T10:20:00+05:30',
};
