import { phoneLast4, type StaffTicket, type StaffTicketAdmin } from '@qless/shared';
import type { SlotWindowRow, TicketRow } from '../db/schema';

export function toStaffTicket(row: TicketRow, serviceName: string, opts: { admin: true; slotWindow?: Pick<SlotWindowRow, 'startsAt' | 'endsAt'> | null }): StaffTicketAdmin;
export function toStaffTicket(row: TicketRow, serviceName: string, opts?: { admin?: false; slotWindow?: Pick<SlotWindowRow, 'startsAt' | 'endsAt'> | null }): StaffTicket;
export function toStaffTicket(
  row: TicketRow,
  serviceName: string,
  opts: { admin?: boolean; slotWindow?: Pick<SlotWindowRow, 'startsAt' | 'endsAt'> | null } = {},
): StaffTicket | StaffTicketAdmin {
  const entered = row.checkedInAt ?? row.joinedAt;
  const base: StaffTicket = {
    id: row.id,
    version: row.version,
    tokenLabel: row.tokenLabel,
    name: row.name,
    phoneLast4: row.phone ? phoneLast4(row.phone) : null,
    serviceId: row.serviceId,
    serviceName,
    lane: row.lane,
    source: row.source,
    status: row.status,
    queueEnteredAt: entered ? entered.toISOString() : null,
    calledAt: row.calledAt ? row.calledAt.toISOString() : null,
    counterId: row.counterId,
    skipCount: row.skipCount,
    deferCount: row.deferCount,
    geoVerified: row.geoVerified,
    docsAcknowledged: row.docsAcknowledged,
    slotWindow: opts.slotWindow ? { startsAt: opts.slotWindow.startsAt.toISOString(), endsAt: opts.slotWindow.endsAt.toISOString() } : null,
  };
  return opts.admin ? { ...base, phone: row.phone } : base;
}
