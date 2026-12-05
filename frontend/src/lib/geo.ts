import type { LocationInput } from '@qless/shared';

export type ClientLocation = Awaited<ReturnType<typeof getLocation>>;

/** Ask the browser for a location, resolving to the API's LocationInput shape. */
export function getLocation(timeoutMs = 10_000): Promise<LocationInput> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.resolve({ unavailable: true, reason: 'unsupported' });
  }
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy),
        }),
      (err) =>
        resolve({
          unavailable: true,
          reason: err.code === err.PERMISSION_DENIED ? 'denied' : err.code === err.TIMEOUT ? 'timeout' : 'unsupported',
        }),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 15_000 },
    );
  });
}

export function locationUnavailableReason(loc: LocationInput): string | null {
  if ('unavailable' in loc) {
    if (loc.reason === 'denied') return 'Location permission was denied.';
    if (loc.reason === 'timeout') return "We couldn't get a location fix in time.";
    return "This browser can't share a location.";
  }
  return null;
}
