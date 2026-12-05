import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';
import postgres from 'postgres';

const here = path.dirname(fileURLToPath(import.meta.url));
// Override with QLESS_TEST_PG_PORT to run several test processes side by side.
export const TEST_PG_PORT = Number(process.env.QLESS_TEST_PG_PORT ?? 54329);
export const TEST_DB_NAME = 'qless_test';
export const TEST_DB_URL = `postgres://postgres:postgres@localhost:${TEST_PG_PORT}/${TEST_DB_NAME}`;
const dataDir = path.resolve(here, `../../.pg-test/${TEST_PG_PORT}`);

let pg: EmbeddedPostgres | null = null;

/** Boot an embedded Postgres, create the test database and apply migrations. */
export async function startTestPg(): Promise<void> {
  if (pg) return;
  const fresh = !existsSync(path.join(dataDir, 'PG_VERSION'));
  pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: 'postgres',
    password: 'postgres',
    port: TEST_PG_PORT,
    persistent: true,
    onLog: () => {},
    onError: () => {},
  });
  if (fresh) await pg.initialise();
  await pg.start();
  const admin = postgres(`postgres://postgres:postgres@localhost:${TEST_PG_PORT}/postgres`, { max: 1, onnotice: () => {} });
  try {
    const rows = await admin`select 1 from pg_database where datname = ${TEST_DB_NAME}`;
    if (!rows.length) await admin.unsafe(`create database ${TEST_DB_NAME}`);
  } finally {
    await admin.end();
  }
  const { runMigrations } = await import('../../src/migrate');
  await runMigrations(TEST_DB_URL);
}

export async function stopTestPg(): Promise<void> {
  if (!pg) return;
  const p = pg;
  pg = null;
  await p.stop();
}

/** Truncate every business table (inside the already-running test database). */
export async function resetDb(): Promise<void> {
  const { sqlClient } = await import('../../src/db/client');
  const { ALL_TABLES } = await import('../../src/db/schema');
  await sqlClient.unsafe(`truncate table ${ALL_TABLES.map((t) => `public.${t}`).join(', ')} restart identity cascade`);
}
