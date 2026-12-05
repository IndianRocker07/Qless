'use client';

import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export function OfflineBanner() {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  if (!offline) return null;
  return (
    <div
      role="status"
      className="relative z-40 flex items-center justify-center gap-2 border-b-[3px] border-ink bg-orange px-4 py-2 text-xs font-black uppercase tracking-wide"
    >
      <WifiOff className="size-4" />
      You are offline. Actions will resume when you reconnect.
    </div>
  );
}
