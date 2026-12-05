/**
 * `pnpm --filter backend seed [--reset] [--with-restaurant]`
 * Uses DATABASE_DIRECT_URL (falls back to DATABASE_URL). Importing this module has no side effects.
 */
import type { SeedOptions, SeedResult } from './run';

export type { SeedOptions, SeedResult } from './run';

export async function runSeed(opts: SeedOptions = {}): Promise<SeedResult> {
  const { runSeed: run } = await import('./run');
  return run(opts);
}

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  if (process.env.DATABASE_DIRECT_URL) process.env.DATABASE_URL = process.env.DATABASE_DIRECT_URL;
  const { closeDb } = await import('../db/client');
  try {
    const r = await runSeed({ reset: args.has('--reset'), withRestaurant: args.has('--with-restaurant') });
    if (r.skipped) console.log('csc-demo already exists - nothing to do (use --reset to recreate).');
    else console.log(`Seeded csc-demo: ${r.tickets} historical tickets, ${r.events} events.`);
  } finally {
    await closeDb();
  }
}

if (process.argv[1] && /seed[\\/]index\.(ts|js|mjs|cjs)$/.test(process.argv[1])) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
