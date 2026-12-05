import { describe, expect, it } from 'vitest';
import {
  DomainError, TRANSITIONS, TicketAction, TicketStatus, addDays, advanceCycle, assertTransition, canTransition,
  checkInBounds, chooseLane, dayEnd, effectiveRatio, epochMs, etaMinutes, evaluateGeofence, formatDisplayName,
  generateWindows, haversineMeters, isWithinSchedule, keyAfterN, keyBehindBy, localDate, localParts, maskPhone,
  needsRenormalise, nextOpenAt, normalizeIndianPhone, phoneLast4, projectOrder, renormalisedKeys,
  slotTimeStatus, suggestAvgServiceMinutes, todayRanges, tokenLabel, weekdayOf, zonedToUtc, presetFor,
  type WeeklySchedule, type PresenceConfig,
} from '../src';

const TZ = 'Asia/Kolkata';
const day = [{ start: '09:30', end: '13:00' }, { start: '14:00', end: '17:00' }];
const sched: WeeklySchedule = { mon: day, tue: day, wed: day, thu: day, fri: day, sat: [{ start: '09:30', end: '13:00' }], sun: [] };

describe('time (Asia/Kolkata)', () => {
  it('localDate crosses midnight at +05:30', () => {
    expect(localDate(new Date('2025-01-05T18:29:00Z'), TZ)).toBe('2025-01-05');
    expect(localDate(new Date('2025-01-05T18:30:00Z'), TZ)).toBe('2025-01-06');
  });
  it('localParts', () => {
    const p = localParts(new Date('2025-01-06T04:15:00Z'), TZ); // Mon 09:45 IST
    expect(p).toEqual({ date: '2025-01-06', weekday: 'mon', minutes: 585, hour: 9 });
  });
  it('zonedToUtc', () => {
    expect(zonedToUtc('2025-01-06', '09:30', TZ).toISOString()).toBe('2025-01-06T04:00:00.000Z');
    expect(zonedToUtc('2025-01-06', '00:00', TZ).toISOString()).toBe('2025-01-05T18:30:00.000Z');
  });
  it('zonedToUtc handles DST zones', () => {
    expect(zonedToUtc('2025-07-01', '12:00', 'America/New_York').toISOString()).toBe('2025-07-01T16:00:00.000Z');
    expect(zonedToUtc('2025-01-01', '12:00', 'America/New_York').toISOString()).toBe('2025-01-01T17:00:00.000Z');
  });
  it('addDays/weekdayOf', () => {
    expect(addDays('2025-01-31', 1)).toBe('2025-02-01');
    expect(addDays('2025-03-01', -1)).toBe('2025-02-28');
    expect(weekdayOf('2025-01-06')).toBe('mon');
    expect(weekdayOf('2025-01-12')).toBe('sun');
  });
  it('isWithinSchedule / todayRanges', () => {
    expect(isWithinSchedule(new Date('2025-01-06T04:00:00Z'), sched, TZ)).toBe(true); // 09:30
    expect(isWithinSchedule(new Date('2025-01-06T07:30:00Z'), sched, TZ)).toBe(false); // 13:00 end exclusive
    expect(isWithinSchedule(new Date('2025-01-06T08:30:00Z'), sched, TZ)).toBe(true); // 14:00
    expect(isWithinSchedule(new Date('2025-01-12T05:00:00Z'), sched, TZ)).toBe(false); // sunday
    expect(todayRanges(new Date('2025-01-06T04:00:00Z'), sched, TZ)).toHaveLength(2);
  });
  it('dayEnd', () => {
    expect(dayEnd('2025-01-06', sched, TZ).toISOString()).toBe('2025-01-06T11:30:00.000Z'); // 17:00
    expect(dayEnd('2025-01-12', sched, TZ).toISOString()).toBe('2025-01-12T18:29:00.000Z'); // 23:59
  });
  it('nextOpenAt', () => {
    const sat = new Date('2025-01-11T09:00:00Z'); // Sat 14:30, closed
    expect(nextOpenAt(sat, sched, TZ)?.toISOString()).toBe('2025-01-13T04:00:00.000Z'); // Mon 09:30
    const lunch = new Date('2025-01-06T08:00:00Z'); // Mon 13:30
    expect(nextOpenAt(lunch, sched, TZ)?.toISOString()).toBe('2025-01-06T08:30:00.000Z');
    const empty: WeeklySchedule = { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] };
    expect(nextOpenAt(lunch, empty, TZ)).toBeNull();
  });
});

describe('tokens', () => {
  it('pads', () => {
    expect(tokenLabel('A', 7)).toBe('A-007');
    expect(tokenLabel('A', 1000)).toBe('A-1000');
  });
});

describe('ordering', () => {
  it('epochMs', () => expect(epochMs(new Date(5))).toBe(5));
  it('keyAfterN', () => {
    const k = [100, 200, 300];
    expect(keyAfterN(k, 0)).toBe(-900);
    expect(keyAfterN(k, 1)).toBe(150);
    expect(keyAfterN(k, 2)).toBe(250);
    expect(keyAfterN(k, 3)).toBe(1300);
    expect(keyAfterN(k, 99)).toBe(1300);
    expect(keyAfterN(k, Number.POSITIVE_INFINITY)).toBe(1300);
    expect(keyAfterN([], 0, 777)).toBe(777);
    expect(keyAfterN([], 5, 777)).toBe(777);
  });
  it('keyBehindBy', () => {
    const k = [100, 200, 300, 400];
    expect(keyBehindBy(k, 0, 1)).toBe(250); // after 200 (excluding self: 200,300,400 -> after 1st)
    expect(keyBehindBy(k, 0, 2)).toBe(350);
    expect(keyBehindBy(k, 1, 10)).toBe(1400);
    expect(keyBehindBy(k, 3, 1)).toBe(1300);
  });
  it('renormalise', () => {
    expect(needsRenormalise([1, 2, 3])).toBe(false);
    expect(needsRenormalise([1, 1.0005, 3])).toBe(true);
    expect(renormalisedKeys([5, 5.0001, 6])).toEqual([5, 1005, 2005]);
    expect(renormalisedKeys([])).toEqual([]);
  });
});

describe('lanes', () => {
  it('chooseLane edges', () => {
    expect(chooseLane([2, 1], { b: 0, w: 0 }, false, false)).toBeNull();
    expect(chooseLane([2, 1], { b: 0, w: 0 }, false, true)).toBe('walk_in');
    expect(chooseLane([2, 1], { b: 0, w: 0 }, true, false)).toBe('booked');
    expect(chooseLane([2, 1], { b: 2, w: 0 }, true, true)).toBe('walk_in');
    expect(chooseLane([2, 1], { b: 2, w: 1 }, true, true)).toBe('booked');
    expect(chooseLane([0, 1], { b: 0, w: 1 }, true, true)).toBe('walk_in');
  });
  it('advanceCycle resets after full cycle', () => {
    expect(advanceCycle([2, 1], { b: 0, w: 0 }, 'booked')).toEqual({ b: 1, w: 0 });
    expect(advanceCycle([2, 1], { b: 2, w: 0 }, 'walk_in')).toEqual({ b: 2, w: 1 });
    expect(advanceCycle([2, 1], { b: 2, w: 1 }, 'booked')).toEqual({ b: 1, w: 0 });
  });
  it('projectOrder 2:1', () => {
    expect(projectOrder(['b1', 'b2', 'b3', 'b4', 'b5'], ['w1', 'w2'], [2, 1], { b: 0, w: 0 })).toEqual([
      'b1', 'b2', 'w1', 'b3', 'b4', 'w2', 'b5',
    ]);
  });
  it('projectOrder respects mid-cycle', () => {
    expect(projectOrder(['b1', 'b2'], ['w1', 'w2'], [2, 1], { b: 2, w: 0 })).toEqual(['w1', 'b1', 'b2', 'w2']);
  });
  it('1:0 and 0:1 and empty lanes', () => {
    expect(projectOrder(['b1', 'b2'], ['w1'], [1, 0], { b: 0, w: 0 })).toEqual(['b1', 'b2', 'w1']);
    expect(projectOrder(['b1'], ['w1', 'w2'], [0, 1], { b: 0, w: 0 })).toEqual(['w1', 'w2', 'b1']);
    expect(projectOrder([], ['w1', 'w2'], [2, 1], { b: 0, w: 0 })).toEqual(['w1', 'w2']);
    expect(projectOrder(['b1'], [], [2, 1], { b: 0, w: 0 })).toEqual(['b1']);
    expect(projectOrder([], [], [2, 1], { b: 0, w: 0 })).toEqual([]);
  });
  it('effectiveRatio', () => {
    expect(effectiveRatio('walk_in', [2, 1])).toEqual([0, 1]);
    expect(effectiveRatio('slots', [2, 1])).toEqual([1, 0]);
    expect(effectiveRatio('hybrid', [2, 1])).toEqual([2, 1]);
  });
});

describe('eta', () => {
  it('formula', () => {
    expect(etaMinutes(0, 10, 1)).toBe(5);
    expect(etaMinutes(4, 10, 1)).toBe(45);
    expect(etaMinutes(4, 10, 3)).toBe(15);
    expect(etaMinutes(4, 10, 0)).toBe(45);
  });
});

describe('geofence', () => {
  const branch = { lat: 12.9716, lng: 77.5946 };
  const presence: PresenceConfig = {
    onJoin: true, onBooking: false, onCheckIn: true, radiusMeters: 500,
    onLocationUnavailable: 'block', maxAccuracyMeters: 200,
  };
  // ~0.001 deg lat ≈ 111 m
  const at = (m: number, accuracy = 10) => ({ lat: branch.lat + m / 111_195, lng: branch.lng, accuracy });
  it('haversine', () => {
    expect(haversineMeters(branch, branch)).toBe(0);
    expect(haversineMeters({ lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toBeCloseTo(111_195, -2);
  });
  it('inside', () => {
    const r = evaluateGeofence(branch, presence, at(100));
    expect(r).toMatchObject({ ok: true, verified: true });
  });
  it('edge uses accuracy tolerance', () => {
    expect(evaluateGeofence(branch, presence, at(590, 100))).toMatchObject({ ok: true, verified: true });
    expect(evaluateGeofence(branch, presence, at(620, 100))).toMatchObject({ ok: false, code: 'GEOFENCE_OUTSIDE' });
  });
  it('tolerance capped at 150', () => {
    const p = { ...presence, maxAccuracyMeters: 1000 };
    expect(evaluateGeofence(branch, p, at(700, 500))).toMatchObject({ ok: false, code: 'GEOFENCE_OUTSIDE' });
  });
  it('outside', () => {
    const r = evaluateGeofence(branch, presence, at(2000));
    expect(r).toMatchObject({ ok: false, code: 'GEOFENCE_OUTSIDE', radiusM: 500 });
  });
  it('unavailable block vs allow_flagged', () => {
    const u = { unavailable: true as const, reason: 'denied' as const };
    expect(evaluateGeofence(branch, presence, u)).toEqual({ ok: false, code: 'LOCATION_REQUIRED', reason: 'denied' });
    expect(evaluateGeofence(branch, { ...presence, onLocationUnavailable: 'allow_flagged' }, u)).toEqual({
      ok: true, verified: false, reason: 'denied',
    });
    expect(evaluateGeofence(branch, presence, undefined)).toMatchObject({ code: 'LOCATION_REQUIRED', reason: 'unsupported' });
  });
  it('poor accuracy counts as unavailable, even when far away', () => {
    const far = at(5000, 500);
    expect(evaluateGeofence(branch, presence, far)).toMatchObject({ ok: false, code: 'LOCATION_REQUIRED' });
    expect(evaluateGeofence(branch, { ...presence, onLocationUnavailable: 'allow_flagged' }, far)).toMatchObject({
      ok: true, verified: false,
    });
  });
});

describe('slots', () => {
  it('multi-range, IST conversion', () => {
    const w = generateWindows(sched, 30, 5, '2025-01-06', 1, TZ);
    // 09:30-13:00 = 7 windows, 14:00-17:00 = 6
    expect(w).toHaveLength(13);
    expect(w[0]!.startsAt.toISOString()).toBe('2025-01-06T04:00:00.000Z');
    expect(w[0]!.endsAt.toISOString()).toBe('2025-01-06T04:30:00.000Z');
    expect(w[0]!.capacity).toBe(5);
    expect(w[0]!.localDate).toBe('2025-01-06');
    expect(w[7]!.startsAt.toISOString()).toBe('2025-01-06T08:30:00.000Z'); // 14:00 IST
  });
  it('trailing partial: keep >= half, drop < half', () => {
    const s: WeeklySchedule = { ...sched, mon: [{ start: '09:00', end: '10:20' }] };
    const w = generateWindows(s, 30, 1, '2025-01-06', 1, TZ); // 09:00,09:30,10:00 (20min partial >= 15) 
    expect(w).toHaveLength(3);
    expect(w[2]!.endsAt.toISOString()).toBe('2025-01-06T04:50:00.000Z');
    const s2: WeeklySchedule = { ...sched, mon: [{ start: '09:00', end: '10:10' }] };
    expect(generateWindows(s2, 30, 1, '2025-01-06', 1, TZ)).toHaveLength(2);
  });
  it('multiple days, empty days skipped', () => {
    const w = generateWindows(sched, 60, 2, '2025-01-11', 3, TZ); // sat, sun, mon
    expect(w.filter((x) => x.localDate === '2025-01-12')).toHaveLength(0);
    expect(w.filter((x) => x.localDate === '2025-01-11').length).toBeGreaterThan(0);
    expect(w.filter((x) => x.localDate === '2025-01-13').length).toBeGreaterThan(0);
  });
  it('checkInBounds', () => {
    const cfg = presetFor('public_service').serviceConfig.slots;
    const b = checkInBounds(
      { startsAt: new Date('2025-01-06T04:00:00Z'), endsAt: new Date('2025-01-06T04:30:00Z') },
      { ...cfg, earlyCheckInMinutes: 10, lateGraceMinutes: 20 },
    );
    expect(b.opensAt.toISOString()).toBe('2025-01-06T03:50:00.000Z');
    expect(b.closesAt.toISOString()).toBe('2025-01-06T04:50:00.000Z');
  });
});

describe('slotTimeStatus', () => {
  const at = (iso: string) => new Date(iso);
  // Window 14:30-15:00 IST = 09:00-09:30Z
  const inProg = { startsAt: at('2026-12-05T09:00:00Z'), endsAt: at('2026-12-05T09:30:00Z') };
  const next = { startsAt: at('2026-12-05T09:30:00Z'), endsAt: at('2026-12-05T10:00:00Z') };
  const ended = { startsAt: at('2026-12-05T08:30:00Z'), endsAt: at('2026-12-05T09:00:00Z') };
  const now = at('2026-12-05T09:08:00Z'); // 14:38 IST
  it('cutoff 0: in-progress and next are open, ended is past', () => {
    expect(slotTimeStatus(inProg, now, 0)).toBe('open');
    expect(slotTimeStatus(next, now, 0)).toBe('open');
    expect(slotTimeStatus(ended, now, 0)).toBe('past');
  });
  it('ended exactly at now is past; in-progress closes at end', () => {
    expect(slotTimeStatus(inProg, at('2026-12-05T09:29:59Z'), 0)).toBe('open');
    expect(slotTimeStatus(inProg, at('2026-12-05T09:30:00Z'), 0)).toBe('past');
  });
  it('cutoff 30: next slot (22 min away) and in-progress are closed, not past', () => {
    expect(slotTimeStatus(next, now, 30)).toBe('closed');
    expect(slotTimeStatus(inProg, now, 30)).toBe('closed');
    expect(slotTimeStatus(ended, now, 30)).toBe('past');
    expect(slotTimeStatus({ startsAt: at('2026-12-05T10:00:00Z'), endsAt: at('2026-12-05T10:30:00Z') }, now, 30)).toBe('open');
  });
  it('cutoff boundary: closes exactly at start - cutoff', () => {
    expect(slotTimeStatus(next, at('2026-12-05T08:59:59Z'), 30)).toBe('open');
    expect(slotTimeStatus(next, at('2026-12-05T09:00:00Z'), 30)).toBe('closed');
  });
  it('IST around midnight', () => {
    const w = { startsAt: zonedToUtc('2026-12-05', '23:30', TZ), endsAt: zonedToUtc('2026-12-06', '00:00', TZ) };
    expect(slotTimeStatus(w, zonedToUtc('2026-12-05', '23:45', TZ), 0)).toBe('open');
    expect(slotTimeStatus(w, zonedToUtc('2026-12-06', '00:00', TZ), 0)).toBe('past');
    expect(slotTimeStatus(w, zonedToUtc('2026-12-05', '23:10', TZ), 30)).toBe('closed');
    const w2 = { startsAt: zonedToUtc('2026-12-06', '00:00', TZ), endsAt: zonedToUtc('2026-12-06', '00:30', TZ) };
    expect(slotTimeStatus(w2, zonedToUtc('2026-12-05', '23:59', TZ), 0)).toBe('open');
  });
});

describe('stateMachine', () => {
  const statuses: (TicketStatus | null)[] = [null, ...TicketStatus.options];
  it('matrix matches table', () => {
    for (const a of TicketAction.options) {
      for (const s of statuses) {
        const expected = (TRANSITIONS[a].from as readonly (string | null)[]).includes(s);
        expect(canTransition(s, a)).toBe(expected);
        if (expected) expect(() => assertTransition(s, a)).not.toThrow();
        else expect(() => assertTransition(s, a)).toThrow(DomainError);
      }
    }
  });
  it('spot checks', () => {
    expect(canTransition(null, 'join')).toBe(true);
    expect(canTransition('waiting', 'join')).toBe(false);
    expect(canTransition('booked', 'check_in')).toBe(true);
    expect(canTransition('called', 'skip')).toBe(true);
    expect(canTransition('served', 'cancel')).toBe(false);
    expect(canTransition('called', 'remove')).toBe(true);
    expect(canTransition('called', 'cancel')).toBe(false);
    expect(canTransition('waiting', 'transfer')).toBe(true);
    expect(canTransition('skipped', 'expire_grace')).toBe(true);
  });
  it('error shape', () => {
    try {
      assertTransition('served', 'recall');
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(DomainError);
      expect((e as DomainError).code).toBe('INVALID_STATE_TRANSITION');
      expect((e as DomainError).details).toEqual({ from: 'served', action: 'recall' });
    }
  });
});

describe('phone', () => {
  it('normalises', () => {
    for (const i of ['9876543210', '09876543210', '+91 98765 43210', '919876543210', '+91-98765-43210', ' 98765 43210 ']) {
      expect(normalizeIndianPhone(i)).toBe('+919876543210');
    }
  });
  it('rejects', () => {
    for (const i of ['', '12345', '5876543210', '+14155550123', 'abcdefghij', '98765432100', '+9198765']) {
      expect(normalizeIndianPhone(i)).toBeNull();
    }
  });
  it('mask/last4', () => {
    expect(phoneLast4('+919876543210')).toBe('3210');
    expect(maskPhone('+919876543210')).toBe('+91•••••3210');
  });
});

describe('displayName', () => {
  it('formats', () => {
    expect(formatDisplayName('Ravi Kumar', 'first_name_initial')).toBe('Ravi K.');
    expect(formatDisplayName('Ravi Kumar Singh', 'first_name_initial')).toBe('Ravi S.');
    expect(formatDisplayName('Ravi', 'first_name_initial')).toBe('Ravi');
    expect(formatDisplayName('Ravi Kumar', 'masked')).toBe('R*** K***');
    expect(formatDisplayName('Ravi Kumar', 'token_only')).toBe('');
  });
});

describe('insights', () => {
  it('suggests', () => {
    expect(suggestAvgServiceMinutes(4, 143 * 6.2 * 60, 143)).toBe(6);
    expect(suggestAvgServiceMinutes(10, 19 * 300, 19)).toBeNull();
    expect(suggestAvgServiceMinutes(10, 20 * 11 * 60, 20)).toBeNull(); // 10% diff
    expect(suggestAvgServiceMinutes(10, 20 * 12 * 60, 20)).toBe(12);
    expect(suggestAvgServiceMinutes(10, 20 * 6.3 * 60, 20)).toBe(6.5);
  });
});
