/**
 * Build-time public config, with safe local defaults so the UI runs
 * even before the root .env is filled in.
 */
export const env = {
  apiUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8787',
  appUrl: process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000',
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  supabaseKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '',
  vapidKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '',
  mocking: process.env.NEXT_PUBLIC_API_MOCKING === 'true',
  devTools: process.env.NEXT_PUBLIC_DEV_TOOLS === 'true',
} as const;

/** Demo mode is on when there is no real Supabase project wired up. */
export const isDemo = env.mocking || !env.supabaseUrl || !env.supabaseKey;
