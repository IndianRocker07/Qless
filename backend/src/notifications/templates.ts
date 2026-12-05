import type { NotifChannel, NotifTrigger } from '@qless/shared';

/** Variables available to templates (SPEC §11.3). All optional; missing ones render as an empty string. */
export interface TemplateVars {
  token?: string;
  branch?: string;
  service?: string;
  counter?: string;
  position?: number | string;
  eta?: number | string;
  time?: string;
  mins?: number | string;
  date?: string;
  window?: string;
}

interface Template {
  title: string;
  body: string;
}

/** English copy per PRD §9. */
export const TEMPLATES: Record<NotifTrigger, Template> = {
  booking_confirmed: { title: 'Booking confirmed', body: 'Booked: {service}, {date} {window}. Token {token}.' },
  slot_reminder: { title: 'Slot reminder', body: 'Your {service} slot at {branch} starts at {time}. Check in when you arrive.' },
  approaching: { title: 'Your turn is near', body: "You're #{position} at {branch} (~{eta} min). Please head over." },
  called: { title: "It's your turn", body: 'Token {token}: go to {counter} now.' },
  recalled: { title: 'Called again', body: 'Token {token}: you are being called again at {counter}.' },
  skipped: { title: 'You missed your call', body: "You missed your call. Tap 'I'm here' within {mins} min to rejoin." },
  transferred: { title: 'Moved to another service', body: 'Moved to {service}. Your place is kept.' },
  ended: { title: 'Ticket ended', body: 'Your ticket {token} has ended.' },
};

/** Used for `skipped` when the no-show policy has no grace period (push back / remove). */
const SKIPPED_NO_GRACE = "You missed your call. You've been moved back in the queue.";

export const SMS_MAX_LENGTH = 160;

/** 'A-042' -> 'A 0 4 2' (letter by letter for text-to-speech). */
export function spellToken(label: string): string {
  return label
    .replace(/[^A-Za-z0-9]/g, '')
    .split('')
    .join(' ');
}

function fill(tpl: string, vars: Record<string, string>): string {
  return tpl.replace(/\{(\w+)\}/g, (_m, k: string) => vars[k] ?? '');
}

function truncate(s: string, max: number): string {
  return s.length <= max ? s : `${s.slice(0, max - 3).trimEnd()}...`;
}

export interface RenderedMessage {
  title: string;
  body: string;
}

/** Render the message for a trigger on a channel. SMS is capped at 160 chars; voice spells tokens out. */
export function renderTemplate(trigger: NotifTrigger, vars: TemplateVars, channel: NotifChannel = 'in_app'): RenderedMessage {
  const t = TEMPLATES[trigger];
  const flat: Record<string, string> = {};
  for (const [k, v] of Object.entries(vars)) if (v !== undefined && v !== null) flat[k] = String(v);
  if (channel === 'voice' && flat.token) flat.token = spellToken(flat.token);

  let bodyTpl = t.body;
  if (trigger === 'skipped' && (flat.mins === undefined || flat.mins === '')) bodyTpl = SKIPPED_NO_GRACE;
  let body = fill(bodyTpl, flat).replace(/\s+/g, ' ').trim().replace(/\s+([.,])/g, '$1');

  if (channel === 'sms') body = truncate(`Qless: ${body}`, SMS_MAX_LENGTH);
  else if (channel === 'voice') body = `Hello, this is Qless. ${body}`;
  else if (channel === 'whatsapp') body = truncate(body, 1000);

  return { title: t.title, body };
}
