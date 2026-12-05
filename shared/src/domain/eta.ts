export function etaMinutes(peopleAhead: number, avgServiceMinutes: number, activeCounters: number): number {
  const counters = Math.max(1, activeCounters);
  return Math.round(((peopleAhead + 0.5) * avgServiceMinutes) / counters);
}
