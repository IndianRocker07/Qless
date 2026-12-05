let offsetMs = 0;

/** Current time, shifted by the dev time-travel offset (see /dev/time-travel). */
export function now(): Date {
  return new Date(Date.now() + offsetMs);
}
export function setTimeOffsetMinutes(minutes: number): void {
  offsetMs = Math.round(minutes * 60_000);
}
export function getTimeOffsetMinutes(): number {
  return offsetMs / 60_000;
}
