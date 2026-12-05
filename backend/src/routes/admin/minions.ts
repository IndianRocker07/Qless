import { createMinion, deleteMinion, listMinions, updateMinion } from '../../usecases/admin';
import { route, type App } from '../_define';

export function registerAdminMinionRoutes(app: App): void {
  route(app, 'listMinions', async ({ branchId }) => ({ items: await listMinions(branchId) }));
  route(app, 'createMinion', async ({ branchId, body }) => createMinion(branchId, body));
  route(app, 'updateMinion', async ({ branchId, params, body }) => updateMinion(branchId, params.id, body));
  route(app, 'deleteMinion', async ({ branchId, params }) => {
    await deleteMinion(branchId, params.id);
    return undefined;
  });
}
