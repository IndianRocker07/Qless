import { createBranch, loadBranch, toBranchAdmin, updateBranch } from '../../usecases/admin';
import { db } from '../../db/client';
import { route, type App } from '../_define';

export function registerAdminBranchRoutes(app: App): void {
  route(app, 'createBranch', async ({ user, body }) => createBranch(user, body));
  route(app, 'getAdminBranch', async ({ branchId }) => toBranchAdmin(await loadBranch(db, branchId)));
  route(app, 'updateAdminBranch', async ({ branchId, body }) => updateBranch(branchId, body));
}
