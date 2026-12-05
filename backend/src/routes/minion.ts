import { route, type App } from './_define';
import * as q from '../usecases/queue';

export function registerMinionRoutes(app: App): void {
  route(app, 'openCounter', ({ params, body, staff }) => q.openCounter(staff, params.counterId, body?.force === true));

  route(app, 'closeCounter', async ({ params, staff }) => {
    await q.closeCounter(staff, params.counterId);
    return null as never;
  });

  route(app, 'pauseCounter', ({ params, staff }) => q.pauseCounter(staff, params.counterId));
  route(app, 'resumeCounter', ({ params, staff }) => q.resumeCounter(staff, params.counterId));
  route(app, 'getConsole', ({ params, staff }) => q.getConsole(staff, params.counterId));

  route(app, 'callNext', ({ params, body, staff }) =>
    q.callNext(staff, params.counterId, { serviceId: body.serviceId, expectedCurrentTicketId: body.expectedCurrentTicketId }),
  );
  route(app, 'callSpecific', ({ params, body, staff }) =>
    q.callSpecific(staff, params.counterId, params.ticketId, { expectedCurrentTicketId: body.expectedCurrentTicketId }),
  );

  route(app, 'completeTicket', ({ params, staff }) => q.completeTicket(staff, params.id));
  route(app, 'skipTicket', ({ params, staff }) => q.skipTicket(staff, params.id));
  route(app, 'recallTicket', ({ params, staff }) => q.recallTicket(staff, params.id));
  route(app, 'restoreTicket', ({ params, staff }) => q.restoreTicket(staff, params.id));
  route(app, 'transferTicket', ({ params, body, staff }) => q.transferTicket(staff, params.id, body.toServiceId));

  route(app, 'searchTickets', async ({ query, staff }) => ({ items: await q.searchTickets(staff, query.q) }));
  route(app, 'staffCheckIn', async ({ params, staff }) => ({ ticket: await q.staffCheckIn(staff, params.id) }));
}
