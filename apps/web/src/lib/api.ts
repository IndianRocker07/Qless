import * as store from "@/lib/mock/store";
import type {
  BranchView,
  ConsoleView,
  Minion,
  MinionOverview,
  ServiceView,
  TicketView,
} from "@/lib/types";

const MIN_LATENCY = 120;
const MAX_LATENCY = 320;

function delay() {
  const ms = MIN_LATENCY + Math.random() * (MAX_LATENCY - MIN_LATENCY);
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function run<T>(fn: () => T): Promise<T> {
  await delay();
  return fn();
}

export const api = {
  getBranch: (slug: string) => run<BranchView>(() => store.getBranchView(slug)),
  getService: (slug: string, serviceId: string) =>
    run<ServiceView>(() => store.getServiceView(slug, serviceId)),
  getTicket: (id: string) => run<TicketView>(() => store.getTicketById(id)),
  getMyTickets: (phone: string) => run<TicketView[]>(() => store.getMyTickets(phone)),
  getActiveTicketId: (phone: string) =>
    run<string | null>(() => store.getActiveTicketId(phone)),
  getMinion: (phone: string) => run<Minion | null>(() => store.getMinionByPhone(phone)),
  getMinionOverview: (phone: string) =>
    run<MinionOverview>(() => store.getMinionOverview(phone)),
  getConsole: (counterId: string, phone: string) =>
    run<ConsoleView>(() => store.getConsoleView(counterId, phone)),

  joinQueue: (phone: string, name: string, serviceId: string) =>
    run<string>(() => store.joinQueue(phone, name, serviceId)),
  bookSlot: (phone: string, name: string, serviceId: string, slotId: string) =>
    run<string>(() => store.bookSlot(phone, name, serviceId, slotId)),
  checkIn: (ticketId: string, phone: string) =>
    run<string>(() => store.checkInTicket(ticketId, phone)),
  defer: (ticketId: string, phone: string) =>
    run<TicketView>(() => store.deferTicket(ticketId, phone)),
  cancel: (ticketId: string, phone: string) =>
    run<void>(() => store.cancelTicket(ticketId, phone)),
  rejoin: (ticketId: string, phone: string) =>
    run<string>(() => store.rejoinTicket(ticketId, phone)),

  callNext: (
    counterId: string,
    phone: string,
    expectedCurrentTicketId: string | null,
    serviceId?: string | null
  ) => run<string | null>(() => store.callNext(counterId, phone, expectedCurrentTicketId, serviceId)),
  skip: (counterId: string, phone: string) =>
    run<void>(() => store.skipCurrent(counterId, phone)),
  recall: (counterId: string, phone: string) =>
    run<void>(() => store.recallCurrent(counterId, phone)),
  transfer: (counterId: string, phone: string, targetServiceId: string) =>
    run<string>(() => store.transferCurrent(counterId, phone, targetServiceId)),
  checkInBooking: (search: string) =>
    run<string>(() => store.checkInBooking(search)),
  openCounter: (counterId: string, phone: string) =>
    run<void>(() => store.openCounter(counterId, phone)),
  setCounterStatus: (counterId: string, phone: string, status: "open" | "paused" | "closed") =>
    run<void>(() => store.setCounterStatus(counterId, phone, status)),

  simulateCrowd: () => run<number>(() => store.simulateCrowd()),
  resetDemo: () => run<void>(() => store.resetDemo()),
};
