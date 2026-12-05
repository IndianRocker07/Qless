import type { TicketAction, TicketStatus } from '../enums';
import { DomainError } from './errors';

type From = TicketStatus | null;

export const TRANSITIONS: Record<TicketAction, { from: readonly From[]; to: readonly TicketStatus[] }> = {
  join: { from: [null], to: ['waiting'] },
  book: { from: [null], to: ['booked'] },
  check_in: { from: ['booked'], to: ['waiting'] },
  cancel: { from: ['booked', 'waiting', 'skipped'], to: ['cancelled'] },
  remove: { from: ['booked', 'waiting', 'skipped', 'called'], to: ['cancelled'] },
  defer: { from: ['waiting'], to: ['waiting'] },
  call_next: { from: ['waiting'], to: ['called'] },
  call_specific: { from: ['waiting'], to: ['called'] },
  complete: { from: ['called'], to: ['served'] },
  recall: { from: ['called'], to: ['called'] },
  skip: { from: ['called'], to: ['skipped', 'waiting', 'no_show'] },
  rejoin: { from: ['skipped'], to: ['waiting'] },
  restore: { from: ['skipped'], to: ['waiting'] },
  transfer: { from: ['waiting', 'called'], to: ['waiting'] },
  expire_grace: { from: ['skipped'], to: ['no_show'] },
  expire_missed: { from: ['booked'], to: ['expired'] },
  day_close: { from: ['booked', 'waiting', 'skipped'], to: ['expired'] },
};

export function canTransition(from: TicketStatus | null, action: TicketAction): boolean {
  return TRANSITIONS[action].from.includes(from);
}

export function assertTransition(from: TicketStatus | null, action: TicketAction): void {
  if (!canTransition(from, action)) throw new DomainError('INVALID_STATE_TRANSITION', { from, action });
}
