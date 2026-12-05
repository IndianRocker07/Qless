import { removeTicket } from '../../usecases/admin';
import { route, type App } from '../_define';

export function registerAdminTicketRoutes(app: App): void {
  route(app, 'removeTicket', async ({ staff, params, body }) => {
    await removeTicket(staff, params.id, body?.reason);
    return undefined;
  });
}
