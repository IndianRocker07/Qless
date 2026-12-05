import type { Branch } from "@/lib/types";

export interface Coords {
  lat: number;
  lng: number;
  accuracy: number;
}

export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function getLocation(): Promise<Coords> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("Location isn't available on this device."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy,
        }),
      (error) => {
        const messages: Record<number, string> = {
          1: "Location permission was denied.",
          2: "Your location is unavailable right now.",
          3: "Location check timed out.",
        };
        reject(new Error(messages[error.code] ?? "We couldn't get your location."));
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 }
    );
  });
}

export function verifyNearby(branch: Branch, coords: Coords) {
  const distance = distanceMeters({ lat: branch.lat, lng: branch.lng }, coords);
  const allowance = Math.min(coords.accuracy ?? 0, 100);
  return {
    inside: distance <= branch.radiusMeters + allowance,
    distance: Math.round(distance),
  };
}
