import { sql } from 'drizzle-orm';
import { db } from '../db/client';
import { bossHealthy } from '../jobs/boss';
import { env } from '../env';
import { route, type App } from './_define';

export function registerHealthRoutes(app: App): void {
  route(app, 'health', async () => {
    let dbOk = false;
    try {
      await db.execute(sql`select 1`);
      dbOk = true;
    } catch {
      dbOk = false;
    }
    // When the worker is not run in this process, report true (nothing to check).
    const worker = env.RUN_WORKER ? bossHealthy() : true;
    return { ok: dbOk && (worker || env.NODE_ENV === 'test'), db: dbOk, worker };
  });
}
