import { api } from './api';
import { env } from './env';

export type PushResult = 'ok' | 'denied' | 'unsupported' | 'unavailable' | 'error';
export type PushState = 'unsupported' | 'unavailable' | 'default' | 'granted' | 'denied';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const output = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

export function pushSupported() {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

/** True when the subscription was created with the VAPID public key we currently ship. */
function signedWithCurrentKey(sub: PushSubscription, key: Uint8Array): boolean {
  const current = sub.options?.applicationServerKey;
  if (!current) return false;
  const bytes = new Uint8Array(current);
  return bytes.length === key.length && bytes.every((b, i) => b === key[i]);
}

/**
 * Reuse the browser's subscription when it matches the current VAPID key.
 * A subscription made with an older key (keys were rotated) cannot receive pushes
 * from this server, so it is dropped (and its endpoint removed server-side) first.
 */
async function ensureSubscription(registration: ServiceWorkerRegistration, key: Uint8Array<ArrayBuffer>): Promise<PushSubscription> {
  const existing = await registration.pushManager.getSubscription();
  if (existing && signedWithCurrentKey(existing, key)) return existing;
  if (existing) {
    await api.deletePushSubscription({ body: { endpoint: existing.endpoint } }).catch(() => undefined);
    await existing.unsubscribe();
  }
  return registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}

export async function enablePush(): Promise<PushResult> {
  if (!pushSupported()) return 'unsupported';
  if (!env.vapidKey) return 'unavailable';
  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return 'denied';
    const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    await navigator.serviceWorker.ready;
    const subscription = await ensureSubscription(registration, urlBase64ToUint8Array(env.vapidKey));
    const json = subscription.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) return 'error';
    // The backend upserts on endpoint, so posting again is harmless and keeps the server in sync.
    await api.createPushSubscription({
      body: { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } },
    });
    return 'ok';
  } catch {
    return 'error';
  }
}

export async function currentPushState(): Promise<PushState> {
  if (!pushSupported()) return 'unsupported';
  if (!env.vapidKey) return 'unavailable';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission !== 'granted') return 'default';
  // Permission alone is not enough: the subscription must exist and match the current key.
  try {
    const registration = await navigator.serviceWorker.getRegistration('/');
    const sub = await registration?.pushManager.getSubscription();
    return sub && signedWithCurrentKey(sub, urlBase64ToUint8Array(env.vapidKey)) ? 'granted' : 'default';
  } catch {
    return 'default';
  }
}
