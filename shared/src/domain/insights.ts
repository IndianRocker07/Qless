/** Suggested avg service minutes (rounded to 0.5), or null when no suggestion applies. */
export function suggestAvgServiceMinutes(
  configuredMin: number,
  serviceSecSum: number,
  serviceCount: number,
): number | null {
  if (serviceCount < 20 || configuredMin <= 0) return null;
  const actualMin = serviceSecSum / serviceCount / 60;
  if (Math.abs(actualMin - configuredMin) / configuredMin < 0.2) return null;
  const suggested = Math.max(1, Math.round(actualMin * 2) / 2);
  return suggested === configuredMin ? null : suggested;
}
