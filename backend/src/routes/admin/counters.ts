import { createCounter, deleteCounter, listCounters, updateCounter } from '../../usecases/admin';
import { route, type App } from '../_define';

export function registerAdminCounterRoutes(app: App): void {
  route(app, 'listCounters', async ({ branchId }) => ({ items: await listCounters(branchId) }));
  route(app, 'createCounter', async ({ branchId, body }) => createCounter(branchId, body));
  route(app, 'updateCounter', async ({ branchId, params, body }) => updateCounter(branchId, params.id, body));
  route(app, 'deleteCounter', async ({ branchId, params }) => {
    await deleteCounter(branchId, params.id);
    return undefined;
  });
}
