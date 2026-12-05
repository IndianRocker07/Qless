import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const here = path.dirname(fileURLToPath(import.meta.url));
const pgPort = Number(process.env.QLESS_TEST_PG_PORT ?? 54329);
const dbUrl = `postgres://postgres:postgres@localhost:${pgPort}/qless_test`;

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    testTimeout: 60_000,
    hookTimeout: 120_000,
    globalSetup: ['./test/helpers/globalSetup.ts'],
    // Integration tests share one database: run files sequentially.
    fileParallelism: false,
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      DATABASE_URL: dbUrl,
      DATABASE_DIRECT_URL: dbUrl,
      QLESS_TEST_PG_PORT: String(pgPort),
      SUPABASE_JWT_SECRET: 'test-jwt-secret-test-jwt-secret-1234567890',
      RUN_WORKER: 'false',
      DEV_ROUTES_ENABLED: 'true',
    },
  },
  resolve: { alias: { '@api': path.join(here, 'src') } },
});
