import { CROWD_NAMES, createSeed } from "@/lib/mock/seed";
import { ApiError } from "@/lib/errors";
import type {
  BranchView,
  ConsoleView,
  CounterView,
  DB,
  Minion,
  MinionOverview,
  NowServing,
  Service,
  ServiceView,
  SlotView,
  Ticket,
  TicketView,
} from "@/lib/types";

const STORAGE_KEY = "qless.demo.db.v1";
const CHANNEL_NAME = "qless.demo.v1";
const MINUTE = 60_000;

let memory: DB | null = null;
let initialised = false;
let channel: BroadcastChannel | null = null;
const listeners = new Set<() => void>();

function now() {
  return Date.now();
}

function emit() {
  listeners.forEach((listener) => listener());
}

function readStored(): DB | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DB;
    if (parsed.version !== 1) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeStored(db: DB, broadcast = true) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Storage full or blocked — the in-memory copy still works.
  }
  if (broadcast) channel?.postMessage({ type: "sync" });
  emit();
}

function ensureInit() {
  if (initialised) return;
  initialised = true;
  if (typeof window === "undefined") return;

  if (typeof BroadcastChannel !== "undefined") {
    channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = () => {
      memory = readStored();
      emit();
    };
  }

  window.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEY) {
      memory = readStored();
      emit();
    }
  });
}

export function subscribeStore(listener: () => void) {
  ensureInit();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getDb(): DB {
  ensureInit();
  if (!memory) {
    memory = readStored() ?? createSeed();
    if (typeof window !== "undefined" && !readStored()) {
      writeStored(memory, false);
    }
  }
  return memory;
}

function mutate<T>(fn: (db: DB) => T): T {
  const db = structuredClone(getDb());
  const result = fn(db);
  memory = db;
  writeStored(db);
  return result;
}

export function resetDemo() {
  memory = createSeed();
  writeStored(memory);
}

/* ---------------------------------- reads --------------------------------- */

function mustBranch(db: DB) {
  return db.branch;
}

function mustService(db: DB, serviceId: string): Service {
  const service = db.services.find((s) => s.id === serviceId);
  if (!service) throw new ApiError("NOT_FOUND", "That service no longer exists.");
  return service;
}

function byOrder(a: Ticket, b: Ticket) {
  return a.orderAt.localeCompare(b.orderAt);
}

export function orderedQueue(db: DB, service: Service): Ticket[] {
  const waiting = db.tickets
    .filter((t) => t.serviceId === service.id && t.status === "waiting")
    .sort(byOrder);

  if (service.mode === "walk_in") {
    return waiting.filter((t) => t.lane === "walk_in");
  }
  if (service.mode === "slots") {
    return waiting.filter((t) => t.lane === "booked");
  }

  const booked = waiting.filter((t) => t.lane === "booked");
  const walkIns = waiting.filter((t) => t.lane === "walk_in");
  const ratioBooked = Math.max(0, service.ratioBooked);
  const ratioWalkIn = Math.max(0, service.ratioWalkIn);

  if (ratioBooked === 0 && ratioWalkIn === 0) {
    return [...booked, ...walkIns].sort(byOrder);
  }

  const merged: Ticket[] = [];
  let b = 0;
  let w = 0;

  while (b < booked.length || w < walkIns.length) {
    for (let i = 0; i < ratioBooked && b < booked.length; i++) merged.push(booked[b++]);
    for (let i = 0; i < ratioWalkIn && w < walkIns.length; i++) merged.push(walkIns[w++]);
    if (ratioBooked === 0 && ratioWalkIn === 0) break;
    if (ratioBooked === 0) {
      while (w < walkIns.length) merged.push(walkIns[w++]);
    }
    if (ratioWalkIn === 0) {
      while (b < booked.length) merged.push(booked[b++]);
    }
  }
  return merged;
}

function mergedQueue(db: DB, serviceIds: string[]): Ticket[] {
  const queues = serviceIds.map((id) => {
    const service = db.services.find((s) => s.id === id);
    return service ? orderedQueue(db, service) : [];
  });
  const indexes = new Array(queues.length).fill(0);
  const merged: Ticket[] = [];

  while (true) {
    let best = -1;
    for (let i = 0; i < queues.length; i++) {
      if (indexes[i] >= queues[i].length) continue;
      if (best === -1 || queues[i][indexes[i]].orderAt < queues[best][indexes[best]].orderAt) {
        best = i;
      }
    }
    if (best === -1) break;
    merged.push(queues[best][indexes[best]++]);
  }
  return merged;
}

function nowServingFor(db: DB, serviceId: string): NowServing | null {
  const ticket = db.tickets.find((t) => t.serviceId === serviceId && t.status === "called");
  if (!ticket) return null;
  const counter = db.counters.find((c) => c.id === ticket.counterId);
  if (!counter) return null;
  return { token: ticket.token, counterName: counter.name, counterId: counter.id };
}

function slotView(db: DB, slotId?: string): SlotView | null {
  if (!slotId) return null;
  const slot = db.slots.find((s) => s.id === slotId);
  if (!slot) return null;
  const t = now();
  return {
    ...slot,
    remaining: Math.max(0, slot.capacity - slot.booked),
    checkInOpen: t >= new Date(slot.start).getTime() - 30 * MINUTE && t <= new Date(slot.end).getTime() + 15 * MINUTE,
    past: new Date(slot.end).getTime() + 15 * MINUTE < t,
    dayKey: slot.start.slice(0, 10),
  };
}

export function ticketView(db: DB, ticket: Ticket): TicketView {
  const service = mustService(db, ticket.serviceId);
  const queue = orderedQueue(db, service);
  const index = queue.findIndex((t) => t.id === ticket.id);
  const position = ticket.status === "waiting" && index >= 0 ? index + 1 : null;
  const peopleAhead = position !== null ? position - 1 : null;
  const etaMinutes =
    ticket.status === "called"
      ? 0
      : position !== null
        ? Math.max(service.avgMinutes, position * service.avgMinutes)
        : null;
  const slot = slotView(db, ticket.slotId);
  const calledCounter = ticket.counterId
    ? db.counters.find((c) => c.id === ticket.counterId)
    : null;

  let canCheckIn = false;
  if (ticket.status === "booked" && slot) {
    const t = now();
    canCheckIn = t >= new Date(slot.start).getTime() - 30 * MINUTE && t <= new Date(slot.end).getTime() + 15 * MINUTE;
  }

  const graceSecondsLeft =
    ticket.status === "skipped" && ticket.graceEndsAt
      ? Math.max(0, Math.floor((new Date(ticket.graceEndsAt).getTime() - now()) / 1000))
      : null;

  return {
    ticket,
    service,
    branch: db.branch,
    position,
    peopleAhead,
    etaMinutes,
    nowServing: nowServingFor(db, service.id),
    counterName: calledCounter?.name ?? null,
    checkInOpensAt: slot ? new Date(new Date(slot.start).getTime() - 30 * MINUTE).toISOString() : null,
    checkInClosesAt: slot ? new Date(new Date(slot.end).getTime() + 15 * MINUTE).toISOString() : null,
    canCheckIn,
    graceSecondsLeft,
    slot,
    approaching: position !== null && position <= 3,
  };
}

export function getBranchView(slug: string): BranchView {
  const db = getDb();
  const branch = mustBranch(db);
  if (branch.slug !== slug) throw new ApiError("NOT_FOUND", "We couldn't find that branch.");

  return {
    branch,
    services: db.services
      .filter((s) => s.active)
      .map((service) => {
        const waiting = orderedQueue(db, service).length;
        return {
          service,
          waiting,
          etaMinutes: Math.max(service.avgMinutes, waiting * service.avgMinutes),
        };
      }),
  };
}

export function getServiceView(slug: string, serviceId: string): ServiceView {
  const db = getDb();
  const branch = mustBranch(db);
  if (branch.slug !== slug) throw new ApiError("NOT_FOUND", "We couldn't find that branch.");
  const service = mustService(db, serviceId);
  const queue = orderedQueue(db, service);
  const t = now();

  return {
    branch,
    service,
    waiting: queue.length,
    etaMinutes: Math.max(service.avgMinutes, queue.length * service.avgMinutes),
    nowServing: nowServingFor(db, service.id),
    slots: db.slots
      .filter((s) => s.serviceId === service.id && new Date(s.end).getTime() + 15 * MINUTE >= t)
      .map((s) => slotView(db, s.id)!)
      .sort((a, b) => a.start.localeCompare(b.start)),
    heatmap: db.heatmap,
  };
}

export function getTicketById(id: string): TicketView {
  const db = getDb();
  const ticket = db.tickets.find((t) => t.id === id);
  if (!ticket) throw new ApiError("NOT_FOUND", "That ticket doesn't exist.");
  return ticketView(db, ticket);
}

export function getMyTickets(phone: string): TicketView[] {
  const db = getDb();
  const active = new Set(["booked", "waiting", "called", "skipped"]);
  return db.tickets
    .filter((t) => t.userId === phone)
    .sort((a, b) => {
      const aActive = active.has(a.status) ? 0 : 1;
      const bActive = active.has(b.status) ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;
      return b.createdAt.localeCompare(a.createdAt);
    })
    .map((t) => ticketView(db, t));
}

export function getActiveTicketId(phone: string): string | null {
  const db = getDb();
  const ticket = db.tickets.find(
    (t) => t.userId === phone && ["booked", "waiting", "called", "skipped"].includes(t.status)
  );
  return ticket?.id ?? null;
}

export function getMinionByPhone(phone: string): Minion | null {
  return getDb().minions.find((m) => m.phone === phone) ?? null;
}

export function getMinionOverview(phone: string): MinionOverview {
  const db = getDb();
  const minion = db.minions.find((m) => m.phone === phone);
  if (!minion) {
    throw new ApiError("NOT_STAFF", "This number isn't registered with any branch.");
  }

  const counters: CounterView[] = db.counters
    .filter((c) => minion.counterIds.includes(c.id))
    .map((counter) => {
      const current = db.tickets.find((t) => t.id === counter.currentTicketId);
      const waiting = mergedQueue(db, counter.serviceIds).length;
      const avg =
        counter.serviceIds.length > 0
          ? Math.round(
              counter.serviceIds.reduce((sum, id) => {
                const s = db.services.find((x) => x.id === id);
                return sum + (s?.avgMinutes ?? 0);
              }, 0) / counter.serviceIds.length
            )
          : 0;
      return {
        counter,
        branch: db.branch,
        minionName: counter.minionId
          ? db.minions.find((m) => m.id === counter.minionId)?.name ?? null
          : null,
        currentToken: current?.status === "called" ? current.token : null,
        waiting,
        etaMinutes: waiting * avg,
      };
    });

  return { branch: db.branch, minion, counters };
}

export function getConsoleView(counterId: string, phone: string): ConsoleView {
  const db = getDb();
  const minion = db.minions.find((m) => m.phone === phone);
  if (!minion) {
    throw new ApiError("NOT_STAFF", "This number isn't registered with any branch.");
  }
  const counter = db.counters.find((c) => c.id === counterId);
  if (!counter) throw new ApiError("NOT_FOUND", "That counter doesn't exist.");
  if (!minion.counterIds.includes(counter.id)) {
    throw new ApiError("FORBIDDEN", "You aren't assigned to this counter.");
  }

  const currentTicket = db.tickets.find((t) => t.id === counter.currentTicketId);
  const current =
    currentTicket && currentTicket.status === "called" ? ticketView(db, currentTicket) : null;
  const upNext = mergedQueue(db, counter.serviceIds).slice(0, 10).map((t) => ticketView(db, t));

  return {
    branch: db.branch,
    counter,
    minion,
    current,
    upNext,
    services: counter.serviceIds
      .map((id) => {
        const service = db.services.find((s) => s.id === id);
        return service ? { service, waiting: orderedQueue(db, service).length } : null;
      })
      .filter((s): s is { service: Service; waiting: number } => s !== null),
    permissions: minion.permissions,
  };
}

/* --------------------------------- actions -------------------------------- */

function activeTicketError(db: DB, phone: string) {
  const active = db.tickets.find(
    (t) => t.userId === phone && ["booked", "waiting", "called", "skipped"].includes(t.status)
  );
  if (active) {
    throw new ApiError(
      "ACTIVE_TICKET_EXISTS",
      "You already have a ticket at this branch.",
      { ticketId: active.id }
    );
  }
}

function nextToken(db: DB, service: Service) {
  const next = (db.seq[service.id] ?? 0) + 1;
  db.seq[service.id] = next;
  return `${service.prefix}-${String(next).padStart(3, "0")}`;
}

export function joinQueue(phone: string, name: string, serviceId: string): string {
  return mutate((db) => {
    const service = mustService(db, serviceId);
    if (!service.active) throw new ApiError("SERVICE_CLOSED", "This service is closed right now.");
    activeTicketError(db, phone);

    const id = crypto.randomUUID();
    const createdAt = new Date(now()).toISOString();
    const ticket: Ticket = {
      id,
      branchId: db.branch.id,
      serviceId,
      token: nextToken(db, service),
      userId: phone,
      userName: name,
      userPhone: phone,
      type: "walk_in",
      lane: "walk_in",
      status: "waiting",
      createdAt,
      orderAt: createdAt,
      deferCount: 0,
      skipCount: 0,
    };
    db.tickets.push(ticket);
    return id;
  });
}

export function bookSlot(phone: string, name: string, serviceId: string, slotId: string): string {
  return mutate((db) => {
    const service = mustService(db, serviceId);
    if (!service.active) throw new ApiError("SERVICE_CLOSED", "This service is closed right now.");
    activeTicketError(db, phone);

    const slot = db.slots.find((s) => s.id === slotId && s.serviceId === serviceId);
    if (!slot) throw new ApiError("NOT_FOUND", "That slot is no longer available.");
    if (new Date(slot.end).getTime() + 15 * MINUTE < now()) {
      throw new ApiError("SLOT_PAST", "That slot has already passed. Pick a later window.");
    }
    if (slot.booked >= slot.capacity) {
      throw new ApiError("SLOT_FULL", "That window just filled up. Try another one.");
    }

    slot.booked += 1;
    const id = crypto.randomUUID();
    const createdAt = new Date(now()).toISOString();
    const ticket: Ticket = {
      id,
      branchId: db.branch.id,
      serviceId,
      token: nextToken(db, service),
      userId: phone,
      userName: name,
      userPhone: phone,
      type: "booking",
      lane: "booked",
      status: "booked",
      createdAt,
      orderAt: createdAt,
      slotId,
      deferCount: 0,
      skipCount: 0,
    };
    db.tickets.push(ticket);
    return id;
  });
}

export function checkInTicket(ticketId: string, phone: string): string {
  return mutate((db) => {
    const ticket = db.tickets.find((t) => t.id === ticketId);
    if (!ticket) throw new ApiError("NOT_FOUND", "That ticket doesn't exist.");
    if (ticket.userId !== phone) throw new ApiError("FORBIDDEN", "This isn't your ticket.");
    if (ticket.status !== "booked") {
      throw new ApiError("INVALID_STATE", "This booking can't be checked in right now.");
    }
    const slot = ticket.slotId ? db.slots.find((s) => s.id === ticket.slotId) : null;
    if (!slot) throw new ApiError("INVALID_STATE", "This booking has no slot window.");
    const t = now();
    if (t < new Date(slot.start).getTime() - 30 * MINUTE) {
      throw new ApiError("CHECK_IN_EARLY", "Check-in isn't open yet for this window.");
    }
    if (t > new Date(slot.end).getTime() + 15 * MINUTE) {
      throw new ApiError("CHECK_IN_LATE", "This window's check-in time has passed.");
    }

    ticket.status = "waiting";
    ticket.checkedInAt = new Date().toISOString();
    ticket.orderAt = new Date().toISOString();
    return ticket.id;
  });
}

export function deferTicket(ticketId: string, phone: string): TicketView {
  return mutate((db) => {
    const ticket = db.tickets.find((t) => t.id === ticketId);
    if (!ticket) throw new ApiError("NOT_FOUND", "That ticket doesn't exist.");
    if (ticket.userId !== phone) throw new ApiError("FORBIDDEN", "This isn't your ticket.");
    if (ticket.status !== "waiting") {
      throw new ApiError("INVALID_STATE", "Only a waiting ticket can be pushed back.");
    }
    const service = mustService(db, ticket.serviceId);
    if (ticket.deferCount >= service.maxDefers) {
      throw new ApiError("DEFER_LIMIT", "You've used all your pushes for this ticket.");
    }

    const newest = db.tickets
      .filter((t) => t.serviceId === service.id && t.status === "waiting")
      .reduce((latest, t) => Math.max(latest, new Date(t.orderAt).getTime()), now());

    ticket.deferCount += 1;
    ticket.orderAt = new Date(
      Math.max(now(), newest) + service.deferPlaces * service.avgMinutes * MINUTE
    ).toISOString();
    return ticketView(db, ticket);
  });
}

export function cancelTicket(ticketId: string, phone: string) {
  mutate((db) => {
    const ticket = db.tickets.find((t) => t.id === ticketId);
    if (!ticket) throw new ApiError("NOT_FOUND", "That ticket doesn't exist.");
    if (ticket.userId !== phone) throw new ApiError("FORBIDDEN", "This isn't your ticket.");
    if (!["booked", "waiting", "called", "skipped"].includes(ticket.status)) {
      throw new ApiError("INVALID_STATE", "This ticket has already ended.");
    }
    if (ticket.status === "booked" && ticket.slotId) {
      const slot = db.slots.find((s) => s.id === ticket.slotId);
      if (slot && slot.booked > 0) slot.booked -= 1;
    }
    ticket.status = "cancelled";
    ticket.cancelledAt = new Date().toISOString();
    const counter = db.counters.find((c) => c.currentTicketId === ticket.id);
    if (counter) counter.currentTicketId = null;
  });
}

export function rejoinTicket(ticketId: string, phone: string): string {
  return mutate((db) => {
    const ticket = db.tickets.find((t) => t.id === ticketId);
    if (!ticket) throw new ApiError("NOT_FOUND", "That ticket doesn't exist.");
    if (ticket.userId !== phone) throw new ApiError("FORBIDDEN", "This isn't your ticket.");
    if (ticket.status !== "skipped" || !ticket.graceEndsAt) {
      throw new ApiError("INVALID_STATE", "This ticket can't rejoin.");
    }
    if (new Date(ticket.graceEndsAt).getTime() < now()) {
      throw new ApiError("GRACE_EXPIRED", "The grace period has ended.");
    }
    const service = mustService(db, ticket.serviceId);
    ticket.status = "waiting";
    ticket.orderAt = new Date(now() + 3 * service.avgMinutes * MINUTE).toISOString();
    ticket.graceEndsAt = undefined;
    return ticket.id;
  });
}

export function callNext(
  counterId: string,
  minionPhone: string,
  expectedCurrentTicketId: string | null,
  serviceId?: string | null
): string | null {
  return mutate((db) => {
    const minion = db.minions.find((m) => m.phone === minionPhone);
    if (!minion) throw new ApiError("NOT_STAFF", "You aren't registered as staff.");
    const counter = db.counters.find((c) => c.id === counterId);
    if (!counter) throw new ApiError("NOT_FOUND", "That counter doesn't exist.");
    if (counter.status !== "open") {
      throw new ApiError("COUNTER_CLOSED", "Open the counter before calling the next person.");
    }
    if (counter.currentTicketId !== expectedCurrentTicketId) {
      throw new ApiError("STALE", "The queue moved. Refreshing the console.");
    }

    const current = db.tickets.find((t) => t.id === counter.currentTicketId);
    if (current && current.status === "called") {
      current.status = "served";
      current.servedAt = new Date().toISOString();
    }

    const serviceIds =
      serviceId && counter.serviceIds.includes(serviceId)
        ? [serviceId]
        : counter.serviceIds;
    const next = mergedQueue(db, serviceIds)[0] ?? null;

    if (!next) {
      counter.currentTicketId = null;
      return null;
    }

    next.status = "called";
    next.calledAt = new Date().toISOString();
    next.counterId = counter.id;
    counter.currentTicketId = next.id;
    return next.id;
  });
}

export function skipCurrent(counterId: string, minionPhone: string) {
  mutate((db) => {
    const minion = db.minions.find((m) => m.phone === minionPhone);
    if (!minion) throw new ApiError("NOT_STAFF", "You aren't registered as staff.");
    const counter = db.counters.find((c) => c.id === counterId);
    if (!counter?.currentTicketId) {
      throw new ApiError("INVALID_STATE", "There's no one to skip.");
    }
    const ticket = db.tickets.find((t) => t.id === counter.currentTicketId);
    if (!ticket || ticket.status !== "called") {
      throw new ApiError("INVALID_STATE", "There's no one to skip.");
    }
    const service = mustService(db, ticket.serviceId);
    const t = now();

    ticket.skipCount += 1;
    ticket.skippedAt = new Date(t).toISOString();

    if (service.noShowPolicy === "grace") {
      ticket.status = "skipped";
      ticket.graceEndsAt = new Date(t + service.graceMinutes * MINUTE).toISOString();
    } else if (service.noShowPolicy === "push_back" && ticket.skipCount <= 2) {
      ticket.status = "waiting";
      ticket.orderAt = new Date(t + 3 * service.avgMinutes * MINUTE).toISOString();
    } else {
      ticket.status = "no_show";
    }

    counter.currentTicketId = null;
  });
}

export function recallCurrent(counterId: string, minionPhone: string) {
  mutate((db) => {
    const minion = db.minions.find((m) => m.phone === minionPhone);
    if (!minion) throw new ApiError("NOT_STAFF", "You aren't registered as staff.");
    const counter = db.counters.find((c) => c.id === counterId);
    const ticket = db.tickets.find((t) => t.id === counter?.currentTicketId);
    if (!ticket || ticket.status !== "called") {
      throw new ApiError("INVALID_STATE", "There's no one to recall.");
    }
    ticket.calledAt = new Date().toISOString();
  });
}

export function transferCurrent(
  counterId: string,
  minionPhone: string,
  targetServiceId: string
): string {
  return mutate((db) => {
    const minion = db.minions.find((m) => m.phone === minionPhone);
    if (!minion) throw new ApiError("NOT_STAFF", "You aren't registered as staff.");
    const counter = db.counters.find((c) => c.id === counterId);
    const ticket = db.tickets.find((t) => t.id === counter?.currentTicketId);
    if (!ticket || ticket.status !== "called") {
      throw new ApiError("INVALID_STATE", "There's no current ticket to transfer.");
    }
    const target = mustService(db, targetServiceId);
    if (target.id === ticket.serviceId) {
      throw new ApiError("INVALID_STATE", "That ticket is already in this service.");
    }

    ticket.serviceId = target.id;
    ticket.status = "waiting";
    ticket.calledAt = undefined;
    ticket.counterId = undefined;
    if (counter) counter.currentTicketId = null;
    return target.name;
  });
}

export function checkInBooking(search: string): string {
  return mutate((db) => {
    const needle = search.trim().toLowerCase();
    if (!needle) throw new ApiError("INVALID_STATE", "Enter a token or the last 4 digits.");
    const ticket = db.tickets.find(
      (t) =>
        t.status === "booked" &&
        (t.token.toLowerCase() === needle || t.userPhone.endsWith(needle.replace(/\D/g, "")))
    );
    if (!ticket) {
      throw new ApiError("NOT_FOUND", "No booked ticket matches that token or number.");
    }
    ticket.status = "waiting";
    ticket.checkedInAt = new Date().toISOString();
    ticket.orderAt = new Date().toISOString();
    return ticket.id;
  });
}

export function openCounter(counterId: string, minionPhone: string) {
  mutate((db) => {
    const minion = db.minions.find((m) => m.phone === minionPhone);
    if (!minion) throw new ApiError("NOT_STAFF", "You aren't registered as staff.");
    const counter = db.counters.find((c) => c.id === counterId);
    if (!counter) throw new ApiError("NOT_FOUND", "That counter doesn't exist.");
    if (!minion.counterIds.includes(counter.id)) {
      throw new ApiError("FORBIDDEN", "You aren't assigned to this counter.");
    }
    if (counter.status === "open" && counter.minionId && counter.minionId !== minion.id) {
      throw new ApiError("IN_USE", "This counter is already open for someone else.");
    }
    counter.status = "open";
    counter.minionId = minion.id;
  });
}

export function setCounterStatus(
  counterId: string,
  minionPhone: string,
  status: "open" | "paused" | "closed"
) {
  mutate((db) => {
    const minion = db.minions.find((m) => m.phone === minionPhone);
    if (!minion) throw new ApiError("NOT_STAFF", "You aren't registered as staff.");
    const counter = db.counters.find((c) => c.id === counterId);
    if (!counter) throw new ApiError("NOT_FOUND", "That counter doesn't exist.");
    if (!minion.counterIds.includes(counter.id)) {
      throw new ApiError("FORBIDDEN", "You aren't assigned to this counter.");
    }
    counter.status = status;
    if (status === "closed") {
      const current = db.tickets.find((t) => t.id === counter.currentTicketId);
      if (current && current.status === "called") {
        current.status = "waiting";
        current.counterId = undefined;
        current.calledAt = undefined;
      }
      counter.currentTicketId = null;
    }
  });
}

export function simulateCrowd(): number {
  return mutate((db) => {
    const service = db.services.find((s) => s.id === "svc-aadhaar-update");
    if (!service) return 0;
    const base = now();
    for (let i = 0; i < 6; i++) {
      const createdAt = new Date(base + i * 500).toISOString();
      db.tickets.push({
        id: crypto.randomUUID(),
        branchId: db.branch.id,
        serviceId: service.id,
        token: nextToken(db, service),
        userId: `demo-crowd-${base}-${i}`,
        userName: CROWD_NAMES[(base + i) % CROWD_NAMES.length],
        userPhone: `90000010${String(i).padStart(2, "0")}`,
        type: "walk_in",
        lane: "walk_in",
        status: "waiting",
        createdAt,
        orderAt: createdAt,
        deferCount: 0,
        skipCount: 0,
      });
    }
    return 6;
  });
}
