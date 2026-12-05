import { ApiError } from '@qless/shared/client';

const copy: Record<string, string> = {
  AUTH_REQUIRED: 'Please sign in to continue.',
  FORBIDDEN: "You don't have permission to do that.",
  NOT_STAFF: "This phone isn't registered with any branch. Ask your admin to add you.",
  NOT_FOUND: "We couldn't find that. Check the link or QR code.",
  VALIDATION_FAILED: 'Please check the form and try again.',
  PROFILE_INCOMPLETE: 'Add your name to continue.',
  QUEUE_CLOSED: 'This queue is closed right now.',
  QUEUE_PAUSED: 'This queue is paused. Calls will resume shortly.',
  OUTSIDE_HOURS: 'The branch is closed right now.',
  MODE_NOT_SUPPORTED: "This service doesn't support that action.",
  DOCS_ACK_REQUIRED: 'Please confirm you have the required documents.',
  ACTIVE_TICKET_EXISTS: "You're already in line for this branch.",
  DAILY_LIMIT_REACHED: "You've reached today's ticket limit.",
  LOCATION_REQUIRED:
    'We need your location for this step. Turn on location access and try again.',
  GEOFENCE_OUTSIDE: 'You need to be closer to the branch to do that.',
  QUEUE_FULL: 'This queue is full right now.',
  SLOT_FULL: 'That slot just filled up. Pick another window.',
  SLOT_NOT_BOOKABLE: "That slot can't be booked any more.",
  CHECKIN_TOO_EARLY: 'Check-in is not open yet.',
  CHECKIN_WINDOW_CLOSED: 'The check-in window has closed.',
  DEFER_NOT_ALLOWED: 'Pushing back is not available for this ticket.',
  DEFER_LIMIT_REACHED: "You've used all your push-backs.",
  GRACE_EXPIRED: 'The rejoin window has closed.',
  INVALID_STATE_TRANSITION: 'That action is not possible right now.',
  COUNTER_NOT_OPEN: 'Open the counter first.',
  COUNTER_IN_USE: 'Another staff member is using this counter.',
  VERSION_CONFLICT: 'Someone else updated this. We refreshed it for you.',
  RATE_LIMITED: 'Too many attempts. Wait a moment and try again.',
  INTERNAL: 'Something went wrong on our side. Try again.',
};

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    const base = copy[err.code] ?? err.message;
    const d = err.details ?? {};
    if (err.code === 'GEOFENCE_OUTSIDE' && typeof d.radiusM === 'number') {
      const dist = typeof d.distanceM === 'number' ? ` You're about ${d.distanceM < 1000 ? `${Math.round(d.distanceM)} m` : `${(d.distanceM / 1000).toFixed(1)} km`} away.` : '';
      return `You need to be within ${d.radiusM} m of the branch.${dist}`;
    }
    if (err.code === 'OUTSIDE_HOURS' && typeof d.nextOpenAt === 'string') {
      const t = new Date(d.nextOpenAt);
      return `The branch is closed. Opens ${new Intl.DateTimeFormat('en-IN', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(t)}.`;
    }
    if (err.code === 'CHECKIN_TOO_EARLY' && typeof d.opensAt === 'string') {
      const t = new Date(d.opensAt);
      return `Check-in opens at ${new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(t)}.`;
    }
    if (err.code === 'RATE_LIMITED' && typeof d.retryAfterSec === 'number') {
      return `Too many attempts. Try again in ${d.retryAfterSec}s.`;
    }
    return base;
  }
  if (err instanceof Error) return err.message;
  return 'Something went wrong. Try again.';
}

/** Structured detail pulled off an ApiError, for bespoke UI. */
export function errorDetails(err: unknown): Record<string, unknown> {
  return err instanceof ApiError ? (err.details ?? {}) : {};
}

export function errorCode(err: unknown): string | null {
  return err instanceof ApiError ? err.code : null;
}
