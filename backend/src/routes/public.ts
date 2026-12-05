import { db } from '../db/client';
import { AppError } from '../lib/errors';
import { now } from '../lib/time';
import { getServiceWithBranch } from '../repo/queue';
import { buildBranchPublic } from '../views/branchPublic';
import { buildHeatmap } from '../views/heatmap';
import { buildPublicSlots } from '../views/publicSlots';
import { route, type App } from './_define';

export function registerPublicRoutes(app: App): void {
  route(app, 'getPublicBranch', async ({ params }) => buildBranchPublic(db, params.slug));

  route(app, 'getPublicSlots', async ({ params, query }) => buildPublicSlots(db, params.serviceId, query.date));

  route(app, 'getPublicHeatmap', async ({ params }) => {
    const sb = await getServiceWithBranch(db, params.serviceId);
    if (!sb || sb.service.isDeleted || !sb.branch.isActive || !sb.service.config.publicDisplay.showHeatmap) throw new AppError('NOT_FOUND');
    return buildHeatmap(db, { serviceIds: [params.serviceId], tz: sb.branch.timezone, now: now() });
  });
}
