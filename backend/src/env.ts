import { z } from 'zod';

const bool = (def: boolean) =>
  z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((v) => (v === undefined || v === '' ? def : typeof v === 'boolean' ? v : ['1', 'true', 'yes', 'on'].includes(v.toLowerCase())));

const optStr = z
  .string()
  .optional()
  .transform((v) => (v === undefined || v.trim() === '' ? undefined : v.trim()));

const Provider = z.string().default('mock');

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().default(8787),
    DATABASE_URL: z.string().min(1).optional(),
    DATABASE_DIRECT_URL: optStr,
    SUPABASE_URL: optStr,
    SUPABASE_SECRET_KEY: optStr,
    SUPABASE_JWKS_URL: optStr,
    SUPABASE_JWT_SECRET: optStr,
    WEB_ORIGIN: optStr,
    WEB_ORIGIN_PATTERN: optStr,
    APP_URL: z.string().default('http://localhost:3000'),
    VAPID_PUBLIC_KEY: optStr,
    VAPID_PRIVATE_KEY: optStr,
    VAPID_SUBJECT: optStr,
    NOTIFY_SMS_PROVIDER: Provider,
    NOTIFY_VOICE_PROVIDER: Provider,
    NOTIFY_WHATSAPP_PROVIDER: Provider,
    RUN_WORKER: bool(true),
    DEV_ROUTES_ENABLED: bool(false),
    LOG_LEVEL: z.string().default('info'),
    RLS_SQL_PATH: optStr,
  })
  .transform((e) => ({
    ...e,
    DATABASE_DIRECT_URL: e.DATABASE_DIRECT_URL ?? e.DATABASE_URL,
    SUPABASE_JWKS_URL:
      e.SUPABASE_JWKS_URL ?? (e.SUPABASE_URL ? `${e.SUPABASE_URL.replace(/\/$/, '')}/auth/v1/.well-known/jwks.json` : undefined),
  }));

export type Env = z.output<typeof EnvSchema>;

export function loadEnv(overrides: Record<string, string | boolean | number | undefined> = {}): Env {
  const merged: Record<string, unknown> = { ...process.env };
  for (const [k, v] of Object.entries(overrides)) merged[k] = v === undefined ? undefined : typeof v === 'string' ? v : String(v);
  const parsed = EnvSchema.safeParse(merged);
  if (!parsed.success) {
    throw new Error(`Invalid environment: ${JSON.stringify(parsed.error.flatten().fieldErrors)}`);
  }
  const e = parsed.data;
  if (!e.DATABASE_URL && e.NODE_ENV !== 'test') {
    throw new Error('Invalid environment: DATABASE_URL is required');
  }
  return e;
}

export const env: Env = loadEnv();

/** Require DATABASE_URL at the point of use (tests may inject it later). */
export function requireDatabaseUrl(): string {
  const url = process.env.DATABASE_URL ?? env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  return url;
}
export function requireDirectUrl(): string {
  return process.env.DATABASE_DIRECT_URL || process.env.DATABASE_URL || env.DATABASE_DIRECT_URL || requireDatabaseUrl();
}
