'use client';

import { useSearchParams } from 'next/navigation';

/**
 * Reads a query-string value. Pages using this must be wrapped in
 * <Suspense> because the app is a static export.
 */
export function useParam(name: string): string | null {
  const params = useSearchParams();
  const value = params.get(name);
  return value && value.trim() ? value : null;
}

export function useRequiredParam(name: string): string | null {
  return useParam(name);
}
