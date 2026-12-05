export function epochMs(d: Date): number {
  return d.getTime();
}

/** Key that places a ticket after the n-th ticket from the front. */
export function keyAfterN(sortedKeysExcludingSelf: number[], n: number, now: number = Date.now()): number {
  const keys = sortedKeysExcludingSelf;
  const len = keys.length;
  if (len === 0) return now;
  if (n <= 0) return keys[0]! - 1000;
  if (n >= len) return keys[len - 1]! + 1000;
  return (keys[n - 1]! + keys[n]!) / 2;
}

/** Defer by n places: index is the ticket's current index in sortedKeys. */
export function keyBehindBy(sortedKeys: number[], currentIndex: number, n: number, now?: number): number {
  const others = sortedKeys.filter((_, i) => i !== currentIndex);
  return keyAfterN(others, currentIndex + n, now);
}

export function needsRenormalise(sortedKeys: number[]): boolean {
  for (let i = 1; i < sortedKeys.length; i++) {
    if (sortedKeys[i]! - sortedKeys[i - 1]! < 0.001) return true;
  }
  return false;
}

export function renormalisedKeys(sortedKeys: number[]): number[] {
  if (sortedKeys.length === 0) return [];
  const base = sortedKeys[0]!;
  return sortedKeys.map((_, i) => base + 1000 * i);
}
