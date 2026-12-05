import { Hono } from 'hono';
import { corsMiddleware } from './middleware/cors';
import { onError, onNotFound } from './middleware/errorHandler';
import { requestLogger } from './middleware/logger';
import { requestId } from './middleware/requestId';
import type { AppEnv } from './types';
import { registerAdminAnnouncementRoutes } from './routes/admin/announcements';
import { registerAdminBranchRoutes } from './routes/admin/branch';
import { registerAdminCounterRoutes } from './routes/admin/counters';
import { registerAdminInsightRoutes } from './routes/admin/insights';
import { registerAdminLiveRoutes } from './routes/admin/live';
import { registerAdminMinionRoutes } from './routes/admin/minions';
import { registerAdminServiceRoutes } from './routes/admin/services';
import { registerAdminSlotRoutes } from './routes/admin/slots';
import { registerAdminTicketRoutes } from './routes/admin/tickets';
import { registerDevRoutes } from './routes/dev';
import { registerDisplayRoutes } from './routes/display';
import { registerHealthRoutes } from './routes/health';
import { registerMeRoutes } from './routes/me';
import { registerMinionRoutes } from './routes/minion';
import { registerPublicRoutes } from './routes/public';
import { registerPushRoutes } from './routes/push';
import { registerStaffRoutes } from './routes/staff';
import { registerTicketRoutes } from './routes/tickets';

export function createApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  // requestId -> logger -> cors -> errorHandler; auth/staff/validation happen per-route in route()
  app.use('*', requestId());
  app.use('*', requestLogger());
  app.use('*', corsMiddleware());
  app.onError(onError);
  app.notFound(onNotFound);

  registerHealthRoutes(app);
  registerPublicRoutes(app);
  registerMeRoutes(app);
  registerTicketRoutes(app);
  registerPushRoutes(app);
  registerStaffRoutes(app);
  registerDisplayRoutes(app);
  registerMinionRoutes(app);
  registerDevRoutes(app);
  registerAdminBranchRoutes(app);
  registerAdminServiceRoutes(app);
  registerAdminSlotRoutes(app);
  registerAdminCounterRoutes(app);
  registerAdminMinionRoutes(app);
  registerAdminLiveRoutes(app);
  registerAdminTicketRoutes(app);
  registerAdminAnnouncementRoutes(app);
  registerAdminInsightRoutes(app);
  return app;
}
