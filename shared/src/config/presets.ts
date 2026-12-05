import type { BranchType, ServiceMode } from '../enums';
import { BranchSettings } from './branchSettings';
import { deepMerge, type DeepPartial } from './merge';
import { DEFAULT_MINION_PERMISSIONS } from './permissions';
import type { TimeRange, WeeklySchedule } from './schedule';
import { ServiceConfig } from './serviceConfig';

const range = (start: string, end: string): TimeRange[] => [{ start, end }];

function hoursPublic(): WeeklySchedule {
  const day = range('09:30', '17:00');
  return { mon: day, tue: day, wed: day, thu: day, fri: day, sat: range('09:30', '13:00'), sun: [] };
}
function hoursRestaurant(): WeeklySchedule {
  const day = range('11:00', '23:00');
  return { mon: day, tue: day, wed: day, thu: day, fri: day, sat: day, sun: day };
}

function publicServiceBranch(): BranchSettings {
  return {
    operatingHours: hoursPublic(),
    defaultGeofenceRadiusMeters: 500,
    activeTicketLimit: { max: 1, scope: 'branch' },
    dailyTicketLimitPerUser: 5,
    display: { nameFormat: 'first_name_initial', voiceAnnouncements: true, upNextCount: 3 },
    defaultMinionPermissions: { ...DEFAULT_MINION_PERMISSIONS },
  };
}

function publicServiceConfig(): ServiceConfig {
  return {
    mode: 'hybrid',
    avgServiceMinutes: 10,
    queue: { maxWaiting: null, bookedToWalkInRatio: [2, 1], multiServiceSelection: 'oldest_first' },
    presence: {
      onJoin: true,
      onBooking: false,
      onCheckIn: true,
      radiusMeters: 500,
      onLocationUnavailable: 'block',
      maxAccuracyMeters: 200,
    },
    slots: {
      windowMinutes: 30,
      capacityPerWindow: 5,
      schedule: null,
      bookingHorizonDays: 7,
      bookingCutoffMinutes: 30,
      earlyCheckInMinutes: 15,
      lateGraceMinutes: 15,
      onMissedWindow: 'convert_to_walk_in',
    },
    noShow: { policy: 'grace', graceMinutes: 10, pushBackPositions: 3, maxSkips: 2 },
    userDefer: { enabled: true, positions: 3, maxDefers: 1 },
    notifications: {
      channels: { webPush: true, sms: false, voice: false, whatsapp: false },
      approaching: { enabled: true, basis: 'people_ahead', threshold: 3, channels: ['in_app', 'web_push'] },
      onCalled: true,
      onSkipped: true,
      slotReminderMinutes: 60,
    },
    requirements: { items: [], requireAcknowledgement: false },
    publicDisplay: { showHeatmap: true, showWaitingCount: true, showEta: true },
    transfer: { allowed: true, placement: 'keep_original_time' },
    restaurant: { partySize: { enabled: false } },
  };
}

function restaurantBranch(): BranchSettings {
  return {
    ...publicServiceBranch(),
    operatingHours: hoursRestaurant(),
    defaultGeofenceRadiusMeters: 1000,
  };
}

function restaurantConfig(): ServiceConfig {
  const base = publicServiceConfig();
  return {
    ...base,
    mode: 'walk_in',
    avgServiceMinutes: 45,
    presence: { ...base.presence, onCheckIn: false, radiusMeters: 1000 },
    noShow: { policy: 'push_back', graceMinutes: 10, pushBackPositions: 2, maxSkips: 1 },
    userDefer: { enabled: true, positions: 2, maxDefers: 1 },
    notifications: {
      ...base.notifications,
      approaching: { enabled: true, basis: 'minutes_ahead', threshold: 10, channels: ['in_app', 'web_push'] },
    },
    requirements: { items: [], requireAcknowledgement: false },
  };
}

export function presetFor(type: BranchType): { branchSettings: BranchSettings; serviceConfig: ServiceConfig } {
  switch (type) {
    case 'restaurant':
      return { branchSettings: restaurantBranch(), serviceConfig: restaurantConfig() };
    case 'other':
      return {
        branchSettings: publicServiceBranch(),
        serviceConfig: { ...publicServiceConfig(), mode: 'walk_in' },
      };
    case 'public_service':
    default:
      return { branchSettings: publicServiceBranch(), serviceConfig: publicServiceConfig() };
  }
}

export function starterServicesFor(
  type: BranchType,
): Array<{ name: string; description?: string; tokenPrefix: string; mode: ServiceMode }> {
  switch (type) {
    case 'public_service':
      return [
        { name: 'General Enquiry', tokenPrefix: 'G', mode: 'walk_in' },
        { name: 'Document Submission', tokenPrefix: 'D', mode: 'hybrid' },
      ];
    case 'restaurant':
      return [{ name: 'Table Waitlist', tokenPrefix: 'T', mode: 'walk_in' }];
    default:
      return [{ name: 'General', tokenPrefix: 'G', mode: 'walk_in' }];
  }
}

/** preset ← existing ← patch, then validated. */
export function materializeBranchSettings(
  type: BranchType,
  patch?: DeepPartial<BranchSettings>,
  existing?: BranchSettings,
): BranchSettings {
  const merged = deepMerge(deepMerge(presetFor(type).branchSettings, existing as DeepPartial<BranchSettings> | undefined), patch);
  return BranchSettings.parse(merged);
}

/**
 * preset ← existing ← patch. For a brand-new service (no `existing`) the radius
 * is inherited from the branch default unless the patch sets it.
 */
export function materializeServiceConfig(
  type: BranchType,
  branchSettings: BranchSettings,
  patch?: DeepPartial<ServiceConfig>,
  existing?: ServiceConfig,
): ServiceConfig {
  let base = presetFor(type).serviceConfig;
  if (!existing) {
    base = { ...base, presence: { ...base.presence, radiusMeters: branchSettings.defaultGeofenceRadiusMeters } };
  }
  const merged = deepMerge(deepMerge(base, existing as DeepPartial<ServiceConfig> | undefined), patch);
  return ServiceConfig.parse(merged);
}
