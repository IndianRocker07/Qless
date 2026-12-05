import { db } from '../../db/client';
import { now } from '../../lib/time';
import { getServiceQueue } from '../../usecases/admin';
import { buildAdminLive } from '../../views/adminLive';
import { route, type App } from '../_define';

export function registerAdminLiveRoutes(app: App): void {
  route(app, 'getAdminLive', async ({ branchId }) => buildAdminLive(db, branchId, now()));
  route(app, 'getServiceQueue', async ({ branchId, params, query }) => ({
    items: await getServiceQueue(branchId, params.id, query?.include === 'booked'),
  }));
}
