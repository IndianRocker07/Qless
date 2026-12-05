'use client';

import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import type { Me } from '@qless/shared';
import { useAuth } from './auth';
import { routes } from './routes';

/**
 * Ensures there is a user before a join/book action.
 * Demo mode signs in instantly; real mode redirects to /login with `next`.
 * Returns null when a redirect was started.
 */
export function useEnsureUser() {
  const { user, demo, demoSignIn } = useAuth();
  const router = useRouter();

  return useCallback(async (): Promise<Me | null> => {
    if (user?.name) return user;
    if (demo) return demoSignIn();
    const next = window.location.pathname + window.location.search;
    router.push(routes.login(next));
    return null;
  }, [user, demo, demoSignIn, router]);
}
