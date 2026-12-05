import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { requireDatabaseUrl } from '../env';
import * as schema from './schema';

export type Db = PostgresJsDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
/** Anything that can run queries: the pool or a transaction. */
export type DbLike = Db | Tx;
export type SqlClient = ReturnType<typeof postgres>;

export function createDb(url: string, opts: { prepare?: boolean; max?: number } = {}): { db: Db; sql: SqlClient } {
  const sql = postgres(url, {
    prepare: opts.prepare ?? false,
    max: opts.max ?? 10,
    onnotice: () => {},
    // numeric/bigint come back as strings by default; drizzle maps per column. Keep defaults.
  });
  return { db: drizzle(sql, { schema }), sql };
}

let _inst: { db: Db; sql: SqlClient } | null = null;
function inst(): { db: Db; sql: SqlClient } {
  if (!_inst) _inst = createDb(requireDatabaseUrl(), { prepare: false });
  return _inst;
}

/** Lazy singleton. Property access creates the connection pool on first use. */
export const db: Db = new Proxy({} as Db, {
  get(_t, prop) {
    const d = inst().db as unknown as Record<string | symbol, unknown>;
    const v = d[prop];
    return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(d) : v;
  },
});

export const sqlClient: SqlClient = new Proxy((() => {}) as unknown as SqlClient, {
  get(_t, prop) {
    const s = inst().sql as unknown as Record<string | symbol, unknown>;
    const v = s[prop];
    return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(s) : v;
  },
  apply(_t, _this, args) {
    return (inst().sql as unknown as (...a: unknown[]) => unknown)(...args);
  },
});

export async function closeDb(): Promise<void> {
  if (_inst) {
    const i = _inst;
    _inst = null;
    await i.sql.end({ timeout: 5 });
  }
}

/** For tests: replace the singleton connection (e.g. after embedded postgres starts). */
export function resetDbSingleton(): Promise<void> {
  return closeDb();
}
