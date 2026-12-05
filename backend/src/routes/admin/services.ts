import {
  createService,
  deleteService,
  getService,
  listServices,
  setServiceStatus,
  updateService,
} from '../../usecases/admin';
import { route, type App } from '../_define';

export function registerAdminServiceRoutes(app: App): void {
  route(app, 'listServices', async ({ branchId }) => ({ items: await listServices(branchId) }));
  route(app, 'createService', async ({ branchId, body }) => createService(branchId, body));
  route(app, 'getService', async ({ branchId, params }) => getService(branchId, params.id));
  route(app, 'updateService', async ({ branchId, params, body }) => updateService(branchId, params.id, body));
  route(app, 'deleteService', async ({ staff, params, query }) => {
    await deleteService(staff, params.id, query?.force === 'true');
    return undefined;
  });
  route(app, 'setServiceStatus', async ({ branchId, params, body }) => setServiceStatus(branchId, params.id, body.status));
}
