'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import { queryKeys } from './queryKeys';
import { useAuth } from './auth';

/** Loads staff memberships (and links an invited phone on first call). */
export function useStaffMe(enabled = true) {
  const { user, loading } = useAuth();
  return useQuery({
    queryKey: queryKeys.staffMe,
    queryFn: () => api.getStaffMe(),
    enabled: enabled && !loading && Boolean(user),
    retry: false,
    staleTime: 30_000,
  });
}
