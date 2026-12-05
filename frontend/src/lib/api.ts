import { createApiClient, ApiError } from '@qless/shared/client';
import { isDemo, env } from './env';
import { mockApi } from './mock';
import { supabase } from './supabase';

const realApi = createApiClient({
  baseUrl: env.apiUrl,
  getToken: async () => {
    if (!supabase) return null;
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  },
  branchId: () => (typeof window === 'undefined' ? null : localStorage.getItem('qless.branchId')),
});

/** Typed API client. Falls back to a stateful fixture server in demo mode. */
export const api = isDemo ? mockApi : realApi;

export { ApiError };
