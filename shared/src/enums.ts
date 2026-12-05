import { z } from 'zod';

/**
 * Domain enums (SPEC §4.2). Each enum is exported as:
 *   - a zod schema (value namespace), e.g. `TicketStatus.parse(x)`, `TicketStatus.options`
 *   - a TS union type (type namespace), e.g. `let s: TicketStatus`
 */

export const BranchType = z.enum(['public_service', 'restaurant', 'other']);
export type BranchType = z.infer<typeof BranchType>;

export const ServiceMode = z.enum(['walk_in', 'slots', 'hybrid']);
export type ServiceMode = z.infer<typeof ServiceMode>;

/** paused: no new joins, calls continue; closed: neither */
export const ServiceStatus = z.enum(['open', 'paused', 'closed']);
export type ServiceStatus = z.infer<typeof ServiceStatus>;

export const CounterStatus = z.enum(['closed', 'open', 'paused']);
export type CounterStatus = z.infer<typeof CounterStatus>;

export const StaffRole = z.enum(['admin', 'minion']);
export type StaffRole = z.infer<typeof StaffRole>;

/** invited = phone added, not logged in yet */
export const StaffStatus = z.enum(['invited', 'active', 'disabled']);
export type StaffStatus = z.infer<typeof StaffStatus>;

export const TicketStatus = z.enum([
  'booked',
  'waiting',
  'called',
  'served',
  'skipped',
  'no_show',
  'cancelled',
  'expired',
]);
export type TicketStatus = z.infer<typeof TicketStatus>;

/** Statuses that count towards active-ticket limits. */
export const ACTIVE_TICKET_STATUSES = ['booked', 'waiting', 'called', 'skipped'] as const satisfies readonly TicketStatus[];
/** Terminal statuses. */
export const TERMINAL_TICKET_STATUSES = ['served', 'no_show', 'cancelled', 'expired'] as const satisfies readonly TicketStatus[];

export function isActiveStatus(s: TicketStatus): boolean {
  return (ACTIVE_TICKET_STATUSES as readonly TicketStatus[]).includes(s);
}
export function isTerminalStatus(s: TicketStatus): boolean {
  return (TERMINAL_TICKET_STATUSES as readonly TicketStatus[]).includes(s);
}

/** How the ticket was created (P2 adds 'staff_created'). */
export const TicketSource = z.enum(['walk_in', 'booking']);
export type TicketSource = z.infer<typeof TicketSource>;

export const Lane = z.enum(['booked', 'walk_in']);
export type Lane = z.infer<typeof Lane>;

export const ActorType = z.enum(['user', 'minion', 'admin', 'system']);
export type ActorType = z.infer<typeof ActorType>;

export const NotifChannel = z.enum(['in_app', 'web_push', 'sms', 'voice', 'whatsapp']);
export type NotifChannel = z.infer<typeof NotifChannel>;

export const NotifTrigger = z.enum([
  'booking_confirmed',
  'slot_reminder',
  'approaching',
  'called',
  'recalled',
  'skipped',
  'transferred',
  'ended',
]);
export type NotifTrigger = z.infer<typeof NotifTrigger>;

export const NotifStatus = z.enum(['pending', 'sent', 'failed', 'simulated', 'skipped']);
export type NotifStatus = z.infer<typeof NotifStatus>;

export const SlotWindowStatus = z.enum(['open', 'blocked']);
export type SlotWindowStatus = z.infer<typeof SlotWindowStatus>;

export const TicketEventType = z.enum([
  'created',
  'booked',
  'checked_in',
  'called',
  'recalled',
  'served',
  'skipped',
  'pushed_back',
  'rejoined',
  'deferred',
  'transferred',
  'cancelled',
  'removed',
  'no_show',
  'expired',
  'converted_to_walk_in',
]);
export type TicketEventType = z.infer<typeof TicketEventType>;

/** Actions of the ticket state machine (SPEC §4.3). */
export const TicketAction = z.enum([
  'join',
  'book',
  'check_in',
  'cancel',
  'remove',
  'defer',
  'call_next',
  'call_specific',
  'complete',
  'recall',
  'skip',
  'rejoin',
  'restore',
  'transfer',
  'expire_grace',
  'expire_missed',
  'day_close',
]);
export type TicketAction = z.infer<typeof TicketAction>;

/** Actions a user may take on their own ticket (TicketView.allowedActions). */
export const UserTicketAction = z.enum(['cancel', 'defer', 'check_in', 'rejoin']);
export type UserTicketAction = z.infer<typeof UserTicketAction>;

export const DisplayNameFormat = z.enum(['first_name_initial', 'masked', 'token_only']);
export type DisplayNameFormat = z.infer<typeof DisplayNameFormat>;
