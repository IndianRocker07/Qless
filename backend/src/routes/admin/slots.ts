import { listSlotWindows, updateSlotWindow } from '../../usecases/admin';
import { route, type App } from '../_define';

export function registerAdminSlotRoutes(app: App): void {
  route(app, 'listSlotWindows', async ({ branchId, params, query }) => ({ items: await listSlotWindows(branchId, params.id, query ?? {}) }));
  route(app, 'updateSlotWindow', async ({ branchId, params, body }) => updateSlotWindow(branchId, params.id, body));
}
