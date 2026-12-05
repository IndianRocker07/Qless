import type { Lane, ServiceMode } from '../enums';

export type Ratio = [number, number];
export type Cycle = { b: number; w: number };

export function effectiveRatio(mode: ServiceMode, ratio: Ratio): Ratio {
  if (mode === 'walk_in') return [0, 1];
  if (mode === 'slots') return [1, 0];
  return ratio;
}

export function chooseLane(ratio: Ratio, cycle: Cycle, hasBooked: boolean, hasWalkIn: boolean): Lane | null {
  if (!hasBooked && !hasWalkIn) return null;
  if (!hasBooked) return 'walk_in';
  if (!hasWalkIn) return 'booked';
  if (cycle.b < ratio[0]) return 'booked';
  if (cycle.w < ratio[1]) return 'walk_in';
  return ratio[0] > 0 ? 'booked' : 'walk_in';
}

export function advanceCycle(ratio: Ratio, cycle: Cycle, lane: Lane): Cycle {
  const base = cycle.b >= ratio[0] && cycle.w >= ratio[1] ? { b: 0, w: 0 } : cycle;
  return lane === 'booked' ? { b: base.b + 1, w: base.w } : { b: base.b, w: base.w + 1 };
}

export function projectOrder(bookedIds: string[], walkInIds: string[], ratio: Ratio, cycle: Cycle): string[] {
  const out: string[] = [];
  let bi = 0;
  let wi = 0;
  let c = cycle;
  for (;;) {
    const lane = chooseLane(ratio, c, bi < bookedIds.length, wi < walkInIds.length);
    if (lane === null) break;
    out.push(lane === 'booked' ? bookedIds[bi++]! : walkInIds[wi++]!);
    c = advanceCycle(ratio, c, lane);
  }
  return out;
}
