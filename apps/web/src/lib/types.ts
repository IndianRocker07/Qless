export type BranchType = "public_service" | "restaurant" | "other";
export type ServiceMode = "walk_in" | "slots" | "hybrid";
export type TicketStatus =
  | "booked"
  | "waiting"
  | "called"
  | "skipped"
  | "served"
  | "cancelled"
  | "expired"
  | "no_show";
export type Lane = "walk_in" | "booked";
export type CounterStatus = "open" | "paused" | "closed";
export type DeniedPolicy = "block" | "allow_flagged";
export type NoShowPolicy = "grace" | "push_back" | "remove";

export interface Branch {
  id: string;
  slug: string;
  name: string;
  type: BranchType;
  address: string;
  area: string;
  phone: string;
  timezone: string;
  hoursLabel: string;
  announcement: string | null;
  lat: number;
  lng: number;
  radiusMeters: number;
}

export interface Service {
  id: string;
  branchId: string;
  name: string;
  description: string;
  prefix: string;
  mode: ServiceMode;
  avgMinutes: number;
  requirements: string[];
  requireAck: boolean;
  geofenceOnJoin: boolean;
  geofenceOnBook: boolean;
  geofenceOnCheckIn: boolean;
  geofenceRadius: number;
  deniedPolicy: DeniedPolicy;
  ratioBooked: number;
  ratioWalkIn: number;
  deferPlaces: number;
  maxDefers: number;
  graceMinutes: number;
  noShowPolicy: NoShowPolicy;
  active: boolean;
}

export interface MinionPermissions {
  canChooseService: boolean;
  canCallOutOfOrder: boolean;
  canTransfer: boolean;
  canCheckIn: boolean;
  canPauseCounter: boolean;
}

export interface Counter {
  id: string;
  branchId: string;
  name: string;
  serviceIds: string[];
  status: CounterStatus;
  minionId: string | null;
  currentTicketId: string | null;
}

export interface Minion {
  id: string;
  branchId: string;
  name: string;
  phone: string;
  counterIds: string[];
  permissions: MinionPermissions;
}

export interface SlotWindow {
  id: string;
  serviceId: string;
  start: string;
  end: string;
  capacity: number;
  booked: number;
}

export interface Ticket {
  id: string;
  branchId: string;
  serviceId: string;
  token: string;
  userId: string;
  userName: string;
  userPhone: string;
  type: "walk_in" | "booking";
  lane: Lane;
  status: TicketStatus;
  createdAt: string;
  orderAt: string;
  calledAt?: string;
  servedAt?: string;
  skippedAt?: string;
  cancelledAt?: string;
  counterId?: string;
  slotId?: string;
  checkedInAt?: string;
  graceEndsAt?: string;
  deferCount: number;
  skipCount: number;
}

export interface Heatmap {
  days: string[];
  hours: number[];
  values: number[][];
}

export interface DB {
  version: number;
  branch: Branch;
  services: Service[];
  counters: Counter[];
  minions: Minion[];
  tickets: Ticket[];
  slots: SlotWindow[];
  seq: Record<string, number>;
  heatmap: Heatmap;
}

export interface Session {
  phone: string;
  name: string;
}

export interface ServiceSummary {
  service: Service;
  waiting: number;
  etaMinutes: number;
}

export interface BranchView {
  branch: Branch;
  services: ServiceSummary[];
}

export interface SlotView extends SlotWindow {
  remaining: number;
  checkInOpen: boolean;
  past: boolean;
  dayKey: string;
}

export interface ServiceView {
  branch: Branch;
  service: Service;
  waiting: number;
  etaMinutes: number;
  nowServing: { token: string; counterName: string } | null;
  slots: SlotView[];
  heatmap: Heatmap;
}

export interface NowServing {
  token: string;
  counterName: string;
  counterId: string;
}

export interface TicketView {
  ticket: Ticket;
  service: Service;
  branch: Branch;
  position: number | null;
  peopleAhead: number | null;
  etaMinutes: number | null;
  nowServing: NowServing | null;
  counterName: string | null;
  checkInOpensAt: string | null;
  checkInClosesAt: string | null;
  canCheckIn: boolean;
  graceSecondsLeft: number | null;
  slot: SlotWindow | null;
  approaching: boolean;
}

export interface CounterView {
  counter: Counter;
  branch: Branch;
  minionName: string | null;
  currentToken: string | null;
  waiting: number;
  etaMinutes: number;
}

export interface MinionOverview {
  branch: Branch;
  minion: Minion;
  counters: CounterView[];
}

export interface ConsoleView {
  branch: Branch;
  counter: Counter;
  minion: Minion;
  current: TicketView | null;
  upNext: TicketView[];
  services: { service: Service; waiting: number }[];
  permissions: MinionPermissions;
}
