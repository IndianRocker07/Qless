import { closeDb } from './db/client';
import { startBoss, stopBoss } from './jobs/boss';
import { registerJobs } from './jobs/registry';
import { logger } from './lib/logger';

export async function startWorker(): Promise<void> {
  const boss = await startBoss();
  await registerJobs(boss);
  logger.info('worker started');
}

// Standalone entry: `node dist/worker.js`
const isMain = process.argv[1] && /worker\.(js|ts|mjs)$/.test(process.argv[1]);
if (isMain) {
  startWorker().catch((err) => {
    logger.fatal({ err }, 'worker failed to start');
    process.exit(1);
  });
  const shutdown = async () => {
    await stopBoss();
    await closeDb();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
