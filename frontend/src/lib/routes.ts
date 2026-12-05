export const routes = {
  home: '/',
  login(next?: string) {
    return next ? `/login/?next=${encodeURIComponent(next)}` : '/login/';
  },
  branch(slug: string) {
    return `/branch/?s=${encodeURIComponent(slug)}`;
  },
  service(slug: string, serviceId: string) {
    return `/service/?s=${encodeURIComponent(slug)}&id=${encodeURIComponent(serviceId)}`;
  },
  ticket(id: string) {
    return `/ticket/?id=${encodeURIComponent(id)}`;
  },
  me: '/me/',
  minion: '/minion/',
  console(counterId: string) {
    return `/minion/console/?counter=${encodeURIComponent(counterId)}`;
  },
  display(slug: string, services?: string[]) {
    const q = new URLSearchParams({ s: slug });
    if (services?.length) q.set('services', services.join(','));
    return `/display/?${q.toString()}`;
  },
  devInbox: '/dev/inbox/',
  /** Short links served by Cloudflare Pages `_redirects`. */
  pretty: {
    branch(slug: string) {
      return `/b/${encodeURIComponent(slug)}`;
    },
    service(slug: string, serviceId: string) {
      return `/b/${encodeURIComponent(slug)}/${encodeURIComponent(serviceId)}`;
    },
    ticket(id: string) {
      return `/t/${encodeURIComponent(id)}`;
    },
    display(slug: string) {
      return `/d/${encodeURIComponent(slug)}`;
    },
    minion: '/m',
    admin: '/a',
  },
} as const;

/** Absolute URL for QR codes and share text. */
export function absolute(path: string) {
  if (typeof window === 'undefined') return path;
  return new URL(path, window.location.origin).toString();
}
