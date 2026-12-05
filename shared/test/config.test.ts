import { describe, expect, it } from 'vitest';
import {
  ADMIN_PERMISSIONS, BranchSettings, BranchType, DEFAULT_MINION_PERMISSIONS, MinionPermissions, ServiceConfig,
  TimeRange, WeeklySchedule, deepMerge, materializeBranchSettings, materializeServiceConfig, presetFor,
  starterServicesFor,
} from '../src';

const empty = { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] };

describe('schedule schemas', () => {
  it('TimeRange', () => {
    expect(TimeRange.safeParse({ start: '09:00', end: '10:00' }).success).toBe(true);
    expect(TimeRange.safeParse({ start: '10:00', end: '10:00' }).success).toBe(false);
    expect(TimeRange.safeParse({ start: '9:00', end: '10:00' }).success).toBe(false);
    expect(TimeRange.safeParse({ start: '09:00', end: '24:00' }).success).toBe(false);
  });
  it('WeeklySchedule overlap', () => {
    expect(WeeklySchedule.safeParse({ ...empty, mon: [{ start: '09:00', end: '12:00' }, { start: '11:00', end: '13:00' }] }).success).toBe(false);
    expect(WeeklySchedule.safeParse({ ...empty, mon: [{ start: '14:00', end: '17:00' }, { start: '09:00', end: '12:00' }] }).success).toBe(true);
    expect(WeeklySchedule.safeParse({ ...empty, mon: [{ start: '09:00', end: '12:00' }, { start: '12:00', end: '13:00' }] }).success).toBe(true);
  });
});

describe('presets', () => {
  it.each(BranchType.options)('%s validates', (t) => {
    const p = presetFor(t);
    expect(BranchSettings.safeParse(p.branchSettings).success).toBe(true);
    expect(ServiceConfig.safeParse(p.serviceConfig).success).toBe(true);
  });
  it('values from PRD table', () => {
    const pub = presetFor('public_service');
    expect(pub.branchSettings.defaultGeofenceRadiusMeters).toBe(500);
    expect(pub.serviceConfig).toMatchObject({
      mode: 'hybrid', avgServiceMinutes: 10,
      queue: { bookedToWalkInRatio: [2, 1] },
      presence: { onJoin: true, onBooking: false, onCheckIn: true, onLocationUnavailable: 'block' },
      noShow: { policy: 'grace', graceMinutes: 10 },
      userDefer: { enabled: true, positions: 3, maxDefers: 1 },
      notifications: { approaching: { basis: 'people_ahead', threshold: 3 } },
      requirements: { items: [], requireAcknowledgement: false },
    });
    const r = presetFor('restaurant');
    expect(r.branchSettings.defaultGeofenceRadiusMeters).toBe(1000);
    expect(r.serviceConfig).toMatchObject({
      mode: 'walk_in', avgServiceMinutes: 45,
      noShow: { policy: 'push_back', pushBackPositions: 2, maxSkips: 1 },
      userDefer: { positions: 2 },
      notifications: { approaching: { basis: 'minutes_ahead', threshold: 10 } },
    });
    expect(r.serviceConfig.requirements.requireAcknowledgement).toBe(false);
    const o = presetFor('other');
    expect(o.serviceConfig.mode).toBe('walk_in');
    expect(o.serviceConfig.avgServiceMinutes).toBe(10);
  });
  it('returns fresh objects', () => {
    const a = presetFor('public_service');
    a.serviceConfig.requirements.items.push('x');
    expect(presetFor('public_service').serviceConfig.requirements.items).toEqual([]);
  });
  it('starter services', () => {
    expect(starterServicesFor('public_service').map((s) => s.tokenPrefix)).toEqual(['G', 'D']);
    expect(starterServicesFor('public_service')[1]!.mode).toBe('hybrid');
    expect(starterServicesFor('restaurant')).toEqual([{ name: 'Table Waitlist', tokenPrefix: 'T', mode: 'walk_in' }]);
    expect(starterServicesFor('other')[0]).toMatchObject({ name: 'General', tokenPrefix: 'G' });
  });
});

describe('ServiceConfig refine', () => {
  it('rejects approaching channel not enabled; allows in_app', () => {
    const base = presetFor('public_service').serviceConfig;
    const bad = deepMerge(base, { notifications: { approaching: { channels: ['in_app', 'sms'] } } });
    expect(ServiceConfig.safeParse(bad).success).toBe(false);
    const ok = deepMerge(base, { notifications: { channels: { sms: true }, approaching: { channels: ['in_app', 'sms'] } } });
    expect(ServiceConfig.safeParse(ok).success).toBe(true);
  });
  it('rejects 0:0 ratio', () => {
    const base = presetFor('public_service').serviceConfig;
    expect(ServiceConfig.safeParse(deepMerge(base, { queue: { bookedToWalkInRatio: [0, 0] } })).success).toBe(false);
  });
});

describe('permissions', () => {
  it('defaults', () => {
    expect(MinionPermissions.safeParse(DEFAULT_MINION_PERMISSIONS).success).toBe(true);
    expect(Object.values(ADMIN_PERMISSIONS).every((v) => v === true)).toBe(true);
  });
});

describe('deepMerge', () => {
  it('merges objects, replaces arrays/tuples/null', () => {
    const base = { a: { b: 1, c: [1, 2], t: [1, 1] as [number, number] }, d: null as null | { x: number }, e: 5 };
    const out = deepMerge(base, { a: { b: 2, c: [9], t: [3, 4] }, d: { x: 1 } });
    expect(out).toEqual({ a: { b: 2, c: [9], t: [3, 4] }, d: { x: 1 }, e: 5 });
    expect(deepMerge(out, { d: null }).d).toBeNull();
    expect(base.a.b).toBe(1);
  });
  it('undefined patch / undefined values are ignored', () => {
    const base = { a: 1, b: { c: 2 } };
    expect(deepMerge(base, undefined)).toBe(base);
    expect(deepMerge(base, { a: undefined })).toEqual(base);
  });
});

describe('materialize', () => {
  it('branch: preset <- existing <- patch', () => {
    const existing = materializeBranchSettings('public_service', { dailyTicketLimitPerUser: 9 });
    expect(existing.dailyTicketLimitPerUser).toBe(9);
    const out = materializeBranchSettings('public_service', { defaultGeofenceRadiusMeters: 800 }, existing);
    expect(out.dailyTicketLimitPerUser).toBe(9);
    expect(out.defaultGeofenceRadiusMeters).toBe(800);
  });
  it('branch: invalid patch throws', () => {
    expect(() => materializeBranchSettings('public_service', { defaultGeofenceRadiusMeters: 10 })).toThrow();
  });
  it('service: new service inherits branch radius', () => {
    const branch = materializeBranchSettings('restaurant', { defaultGeofenceRadiusMeters: 750 });
    expect(materializeServiceConfig('restaurant', branch).presence.radiusMeters).toBe(750);
    expect(materializeServiceConfig('restaurant', branch, { presence: { radiusMeters: 300 } }).presence.radiusMeters).toBe(300);
  });
  it('service: existing radius is not overwritten by branch default', () => {
    const b1 = materializeBranchSettings('public_service', { defaultGeofenceRadiusMeters: 600 });
    const svc = materializeServiceConfig('public_service', b1);
    const b2 = materializeBranchSettings('public_service', { defaultGeofenceRadiusMeters: 900 }, b1);
    const again = materializeServiceConfig('public_service', b2, { avgServiceMinutes: 7 }, svc);
    expect(again.presence.radiusMeters).toBe(600);
    expect(again.avgServiceMinutes).toBe(7);
  });
});
