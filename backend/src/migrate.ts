import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { env, requireDirectUrl } from './env';

const here = path.dirname(fileURLToPath(import.meta.url));
const firstExisting = (cands: Array<string | undefined>): string | undefined => cands.find((p): p is string => !!p && existsSync(p));

export function findMigrationsFolder(): string {
  const p = firstExisting([
    path.resolve(process.cwd(), 'drizzle'),
    path.resolve(here, '../drizzle'),
    path.resolve(here, '../../drizzle'),
    path.resolve(process.cwd(), 'backend/drizzle'),
  ]);
  if (!p) throw new Error('drizzle migrations folder not found');
  return p;
}

export function findRlsSql(): string | undefined {
  return firstExisting([
    env.RLS_SQL_PATH,
    path.resolve(process.cwd(), 'supabase/sql/rls.sql'), // cwd = backend/ (local) or /app (image)
    path.resolve(here, '../supabase/sql/rls.sql'),       // dist/ or src/ -> backend/supabase
    path.resolve(process.cwd(), 'backend/supabase/sql/rls.sql'),
  ]);
}

export async function runMigrations(url: string = requireDirectUrl(), opts: { rls?: boolean } = {}): Promise<void> {
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await migrate(drizzle(sql), { migrationsFolder: findMigrationsFolder() });
    if (opts.rls !== false) {
      const rls = findRlsSql();
      if (rls) await sql.unsafe(readFileSync(rls, 'utf8'));
      else console.warn('[migrate] rls.sql not found; skipping RLS');
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]).replace(/\.(ts|js|mjs)$/, '') === path.resolve(fileURLToPath(import.meta.url)).replace(/\.(ts|js|mjs)$/, '');
if (isMain) {
  runMigrations()
    .then(() => {
      console.log('[migrate] done');
      process.exit(0);
    })
    .catch((err) => {
      console.error('[migrate] failed', err);
      process.exit(1);
    });
}
