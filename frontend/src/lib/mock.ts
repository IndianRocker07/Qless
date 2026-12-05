import type { ApiClient } from '@qless/shared/client';
import type {
  BranchPublic,
  BranchType,
  Me,
  MinionConsole,
  PublicSlots,
  ServiceAdmin,
  StaffTicket,
  TicketView,
} from '@qless/shared';
import { fixtures, ID } from '@qless/shared/fixtures';

/**
 * Tiny stateful mock API used when there is no Supabase project / backend.
 * It is intentionally forgiving: any unknown ticket id resolves to a demo
 * ticket, so direct links keep working while you explore the UI.
 */

const clone = <T>(v: T): T => structuredClone(v);
const nowIso = () => new Date().toISOString();
const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `00000000-0000-4000-8000-${String(Date.now()).padStart(12, '0')}`;

type AnyInput = { params?: Record<string, string>; query?: Record<string, unknown>; body?: unknown } | undefined;

const initialMe = clone(fixtures.getMe);

const state = {
  me: initialMe as Me,
  branch: clone(fixtures.getPublicBranch) as BranchPublic,
  tickets: new Map<string, TicketView>(),
  console: clone(fixtures.getConsole) as MinionConsole,
  display: clone(fixtures.getDisplayBoard),
  services: [clone(fixtures.getService)] as ServiceAdmin[],
};

state.tickets.set(fixtures.getTicket.id, clone(fixtures.getTicket));
state.tickets.set(fixtures.listTickets.items[1]!.id, clone(fixtures.listTickets.items[1]!));

function serviceSummary(serviceId: string) {
  return state.branch.services.find((s) => s.id === serviceId) ?? state.branch.services[0]!;
}

function makeTicket(kind: 'walk_in' | 'booking', serviceId: string, slotWindowId?: string): TicketView {
  const template = clone(fixtures.getTicket);
  const svc = serviceSummary(serviceId);
  const id = uid();
  const waiting = state.branch.services.reduce((n, s) => n + (s.waitingCount ?? 0), 0);
  const isBooking = kind === 'booking';
  const slot = isBooking ? fixtures.getPublicSlots.windows.find((w) => w.id === slotWindowId) ?? fixtures.getPublicSlots.windows[0]! : null;
  const ticket: TicketView = {
    ...template,
    id,
    version: 1,
    tokenLabel: `${svc.tokenPrefix}-${String(100 + state.tickets.size + 1).slice(1)}`,
    name: state.me.name ?? 'Guest',
    status: isBooking ? 'booked' : 'waiting',
    lane: isBooking ? null : 'walk_in',
    source: isBooking ? 'booking' : 'walk_in',
    service: { id: svc.id, name: svc.name },
    position: isBooking ? null : waiting + 2,
    peopleAhead: isBooking ? null : waiting + 1,
    etaMinutes: isBooking ? null : (waiting + 1) * 8,
    nowServing: svc.nowServing,
    slotWindow:
      isBooking && slot
        ? {
            startsAt: slot.startsAt,
            endsAt: slot.endsAt,
            checkInOpensAt: new Date(new Date(slot.startsAt).getTime() - 15 * 60_000).toISOString(),
            checkInClosesAt: new Date(new Date(slot.endsAt).getTime() + 15 * 60_000).toISOString(),
          }
        : null,
    counter: null,
    calledAt: null,
    joinedAt: nowIso(),
    checkedInAt: null,
    skip: null,
    requirements: svc.requirements.items,
    geoVerified: svc.presence.onJoin ? true : null,
    allowedActions: isBooking ? ['cancel', 'check_in'] : ['cancel', 'defer'],
    realtime: { ticketTopic: `ticket:${id}`, branchTopic: `branch:${state.branch.id}` },
  };
  state.tickets.set(id, ticket);
  return clone(ticket);
}

function getOrDemoTicket(id: string): TicketView {
  const existing = state.tickets.get(id);
  if (existing) return clone(existing);
  const fallback: TicketView = { ...clone(fixtures.getTicket), id, realtime: { ticketTopic: `ticket:${id}`, branchTopic: `branch:${state.branch.id}` } };
  state.tickets.set(id, fallback);
  return clone(fallback);
}

function patchTicket(id: string, patch: Partial<TicketView>) {
  const t = getOrDemoTicket(id);
  const next = { ...t, ...patch, version: t.version + 1 };
  state.tickets.set(id, next);
  return clone(next);
}

function staffTicketFrom(t: StaffTicket): StaffTicket {
  return { ...t, status: 'called', calledAt: nowIso() };
}

function resolve(key: string, input: AnyInput): unknown {
  const body = input?.body as Record<string, unknown> | undefined;
  const params = input?.params ?? {};
  const query = input?.query ?? {};

  switch (key) {
    case 'getPublicBranch':
      return clone(state.branch);
    case 'getPublicSlots': {
      const date = typeof query.date === 'string' ? query.date : fixtures.getPublicSlots.date;
      const slots: PublicSlots = { date, windows: clone(fixtures.getPublicSlots.windows) };
      return slots;
    }
    case 'getPublicHeatmap':
      return clone(fixtures.getPublicHeatmap);
    case 'getDisplayBoard':
      return clone(state.display);
    case 'health':
      return { ok: true, db: true, worker: false };

    case 'getMe':
      return clone(state.me);
    case 'updateMe': {
      state.me = { ...state.me, name: String(body?.name ?? state.me.name ?? 'Guest') };
      return clone(state.me);
    }
    case 'createTicket': {
      const kind = body?.type === 'booking' ? 'booking' : 'walk_in';
      return makeTicket(kind, String(body?.serviceId ?? ID.svcGeneral), body?.slotWindowId ? String(body.slotWindowId) : undefined);
    }
    case 'listTickets': {
      const scope = (query.scope as string) ?? 'active';
      const all = [...state.tickets.values()];
      const active = new Set(['booked', 'waiting', 'called', 'skipped']);
      return { items: all.filter((t) => (scope === 'active' ? active.has(t.status) : !active.has(t.status))) };
    }
    case 'getTicket':
      return getOrDemoTicket(String(params.id ?? fixtures.getTicket.id));
    case 'cancelTicket':
      return patchTicket(String(params.id), { status: 'cancelled', allowedActions: [], position: null, peopleAhead: null, etaMinutes: null, counter: null });
    case 'deferTicket': {
      const t = getOrDemoTicket(String(params.id));
      const pos = (t.position ?? 1) + t.defer.positions;
      return patchTicket(String(params.id), { position: pos, peopleAhead: pos - 1, etaMinutes: (t.etaMinutes ?? 0) + t.defer.positions * 8, defer: { ...t.defer, remaining: Math.max(0, t.defer.remaining - 1) } });
    }
    case 'checkInTicket': {
      const t = getOrDemoTicket(String(params.id));
      return patchTicket(String(params.id), {
        status: 'waiting',
        lane: 'booked',
        checkedInAt: nowIso(),
        position: 2,
        peopleAhead: 1,
        etaMinutes: 6,
        geoVerified: true,
        allowedActions: ['cancel'],
        ...(t.slotWindow ? { slotWindow: t.slotWindow } : {}),
      });
    }
    case 'rejoinTicket':
      return patchTicket(String(params.id), { status: 'waiting', skip: null, allowedActions: ['cancel', 'defer'] });

    case 'getStaffMe':
      return clone(fixtures.getStaffMe);
    case 'openCounter': {
      state.console = { ...state.console, counter: { ...state.console.counter, id: String(params.counterId ?? state.console.counter.id), status: 'open' } };
      return clone(state.console);
    }
    case 'closeCounter':
      return undefined;
    case 'pauseCounter':
      state.console = { ...state.console, counter: { ...state.console.counter, status: 'paused' } };
      return clone(state.console);
    case 'resumeCounter':
      state.console = { ...state.console, counter: { ...state.console.counter, status: 'open' } };
      return clone(state.console);
    case 'getConsole':
      return clone(state.console);
    case 'callNext': {
      const completed = state.console.current ? { ...state.console.current, status: 'served' as const } : undefined;
      const next = state.console.upNext[0];
      if (!next) {
        state.console = { ...state.console, current: null, upNext: [] };
        return { outcome: 'empty', completed, console: clone(state.console) };
      }
      const called = staffTicketFrom(next);
      state.console = {
        ...state.console,
        current: called,
        upNext: state.console.upNext.slice(1),
        stats: { ...state.console.stats, servedToday: state.console.stats.servedToday + (completed ? 1 : 0) },
      };
      return { outcome: 'called', completed, called, console: clone(state.console) };
    }
    case 'completeTicket':
      state.console = { ...state.console, current: null, stats: { ...state.console.stats, servedToday: state.console.stats.servedToday + 1 } };
      return { console: clone(state.console) };
    case 'skipTicket': {
      const t = state.console.current;
      state.console = { ...state.console, current: null };
      return { ticket: t ? { ...t, status: 'skipped', skipCount: t.skipCount + 1 } : fixtures.skipTicket.ticket, console: clone(state.console) };
    }
    case 'recallTicket': {
      const t = state.console.current ?? fixtures.recallTicket.ticket;
      return { ticket: clone(t), console: clone(state.console) };
    }
    case 'restoreTicket': {
      const t = state.console.upNext[0] ?? fixtures.restoreTicket.ticket;
      return { ticket: clone(t), console: clone(state.console) };
    }
    case 'transferTicket': {
      const t = state.console.current ?? fixtures.transferTicket.ticket;
      return { ticket: { ...t, serviceId: String(body?.toServiceId ?? t.serviceId) }, console: clone(state.console) };
    }
    case 'callSpecific': {
      const wanted = state.console.upNext.find((t) => t.id === params.ticketId) ?? state.console.upNext[0];
      if (!wanted) return { outcome: 'empty', console: clone(state.console) };
      const called = staffTicketFrom(wanted);
      state.console = { ...state.console, current: called, upNext: state.console.upNext.filter((t) => t.id !== wanted.id) };
      return { outcome: 'called', called, console: clone(state.console) };
    }
    case 'searchTickets':
      return { items: clone(state.console.upNext) };
    case 'staffCheckIn':
      return { ticket: clone(state.console.upNext[0] ?? fixtures.staffCheckIn.ticket) };

    case 'createBranch':
      return clone(fixtures.createBranch);
    case 'getAdminBranch':
    case 'updateAdminBranch':
      return clone(fixtures.getAdminBranch);
    case 'listServices':
      return { items: clone(state.services) };
    case 'createService':
      return clone(fixtures.createService);
    case 'getService':
    case 'updateService':
      return clone(state.services[0]!);
    case 'setServiceStatus':
      return clone({ ...fixtures.getService, status: String(body?.status ?? 'open') as BranchType }) as unknown;
    case 'deleteService':
      return undefined;
    case 'listSlotWindows':
      return { items: [clone(fixtures.listSlotWindows.items[0]!)] };
    case 'updateSlotWindow':
      return clone(fixtures.updateSlotWindow);
    case 'listCounters':
      return { items: [clone(fixtures.listCounters.items[0]!)] };
    case 'createCounter':
    case 'updateCounter':
      return clone(fixtures.createCounter);
    case 'deleteCounter':
      return undefined;
    case 'listMinions':
      return { items: clone(fixtures.listMinions.items) };
    case 'createMinion':
      return clone(fixtures.createMinion);
    case 'updateMinion':
      return clone(fixtures.updateMinion);
    case 'deleteMinion':
      return undefined;
    case 'getAdminLive':
      return clone(fixtures.getAdminLive);
    case 'getServiceQueue':
      return { items: [clone(fixtures.getServiceQueue.items[0]!)] };
    case 'removeTicket':
      return undefined;
    case 'listAnnouncements':
      return { items: [clone(fixtures.listAnnouncements.items[0]!)] };
    case 'createAnnouncement':
      return clone(fixtures.createAnnouncement);
    case 'deleteAnnouncement':
      return undefined;
    case 'getInsights':
      return clone(fixtures.getInsights);
    case 'getSuggestions':
      return { items: clone(fixtures.getSuggestions.items) };
    case 'applySuggestion':
      return clone(fixtures.applySuggestion);

    case 'devInbox':
      return clone(fixtures.devInbox);
    case 'devSimulate':
      return { created: Number(body?.count ?? 1), ticketIds: [] };
    case 'devTimeTravel':
      return clone(fixtures.devTimeTravel);

    default:
      return clone((fixtures as Record<string, unknown>)[key]);
  }
}

const delay = (ms = 180) => new Promise<void>((r) => setTimeout(r, ms));

export const mockApi = new Proxy({} as ApiClient, {
  get(_target, prop) {
    if (typeof prop !== 'string' || prop === 'then') return undefined;
    return async (input?: AnyInput) => {
      await delay();
      return resolve(prop, input);
    };
  },
});

export function resetMock() {
  state.tickets.clear();
  state.tickets.set(fixtures.getTicket.id, clone(fixtures.getTicket));
  state.tickets.set(fixtures.listTickets.items[1]!.id, clone(fixtures.listTickets.items[1]!));
  state.me = clone(fixtures.getMe);
  state.console = clone(fixtures.getConsole);
}
