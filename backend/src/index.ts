import { serve } from '@hono/node-server';
import { createApp } from './app';
import { closeDb } from './db/client';
import { env } from './env';
import { stopBoss } from './jobs/boss';
import { logger } from './lib/logger';
import { startWorker } from './worker';

const app = createApp();
const server = serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  logger.info({ port: info.port, worker: env.RUN_WORKER }, 'qless api listening');
});

if (env.RUN_WORKER) {
  startWorker().catch((err) => logger.error({ err }, 'worker failed to start'));
}

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'shutting down');
  const force = setTimeout(() => process.exit(1), 25_000);
  force.unref();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await stopBoss().catch((err) => logger.error({ err }, 'stopBoss failed'));
  await closeDb().catch(() => {});
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
