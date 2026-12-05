import type { ServiceConfig } from '../config/serviceConfig';

export type LatLng = { lat: number; lng: number };
export type LocationInput =
  | { lat: number; lng: number; accuracy: number }
  | { unavailable: true; reason: 'denied' | 'timeout' | 'unsupported' };
export type PresenceConfig = ServiceConfig['presence'];

export type GeofenceResult =
  | { ok: true; verified: true; distanceM: number }
  | { ok: true; verified: false; reason: 'denied' | 'timeout' | 'unsupported' | 'low_accuracy' }
  | { ok: false; code: 'LOCATION_REQUIRED'; reason: 'denied' | 'timeout' | 'unsupported' | 'low_accuracy' }
  | { ok: false; code: 'GEOFENCE_OUTSIDE'; distanceM: number; radiusM: number };

const R = 6_371_000;
const rad = (d: number) => (d * Math.PI) / 180;

export function haversineMeters(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function evaluateGeofence(
  branch: LatLng,
  presence: PresenceConfig,
  loc: LocationInput | undefined,
): GeofenceResult {
  const input: LocationInput = loc ?? { unavailable: true, reason: 'unsupported' };
  if ('unavailable' in input || input.accuracy > presence.maxAccuracyMeters) {
    const reason = 'unavailable' in input ? input.reason : 'low_accuracy';
    return presence.onLocationUnavailable === 'block'
      ? { ok: false, code: 'LOCATION_REQUIRED', reason }
      : { ok: true, verified: false, reason };
  }
  const d = haversineMeters(branch, input);
  const tolerance = Math.min(input.accuracy, 150);
  if (d - tolerance <= presence.radiusMeters) return { ok: true, verified: true, distanceM: Math.round(d) };
  return { ok: false, code: 'GEOFENCE_OUTSIDE', distanceM: Math.round(d), radiusM: presence.radiusMeters };
}
