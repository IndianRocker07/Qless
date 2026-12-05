/* Qless service worker: web push + click-through only.
   Business data is never cached; the app refetches from the API. */

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

/** Only same-origin paths may be opened from a push payload; anything else goes home. */
function safePath(raw) {
  try {
    const url = new URL(raw || '/', self.location.origin);
    return url.origin === self.location.origin ? url.pathname + url.search + url.hash : '/';
  } catch {
    return '/';
  }
}

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'Qless', body: event.data ? event.data.text() : 'Your queue has an update.' };
  }
  const title = data.title || 'Qless';
  const options = {
    body: data.body || '',
    tag: data.tag || undefined,
    renotify: Boolean(data.renotify),
    requireInteraction: Boolean(data.requireInteraction),
    icon: '/icons/icon.svg',
    badge: '/icons/icon.svg',
    data: { url: safePath(data.url) },
    vibrate: data.requireInteraction ? [300, 100, 300, 100, 300] : [160, 80, 160],
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(safePath(event.notification.data && event.notification.data.url), self.location.origin).href;
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      // Prefer a tab already showing the target, then any open tab from this origin.
      const client =
        all.find((c) => c.url === target) || all.find((c) => new URL(c.url).origin === self.location.origin);
      if (client) {
        await client.focus().catch(() => undefined);
        if (client.url !== target && 'navigate' in client) await client.navigate(target);
        return;
      }
      if (self.clients.openWindow) await self.clients.openWindow(target);
    })(),
  );
});
