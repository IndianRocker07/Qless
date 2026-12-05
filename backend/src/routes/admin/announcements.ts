import { createAnnouncement, deleteAnnouncement, listAnnouncements } from '../../usecases/admin';
import { route, type App } from '../_define';

export function registerAdminAnnouncementRoutes(app: App): void {
  route(app, 'listAnnouncements', async ({ branchId }) => ({ items: await listAnnouncements(branchId) }));
  route(app, 'createAnnouncement', async ({ staff, body }) => createAnnouncement(staff, body));
  route(app, 'deleteAnnouncement', async ({ branchId, params }) => {
    await deleteAnnouncement(branchId, params.id);
    return undefined;
  });
}
