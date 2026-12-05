import { db } from '../db/client';
import { clientIp } from '../middleware/rateLimit';
import { cancelTicket, checkInTicket, createTicket, deferTicket, getOwnedTicket, listUserTickets, rejoinTicket } from '../usecases/tickets';
import { buildTicketView } from '../views/ticketView';
import { route, type App } from './_define';

export function registerTicketRoutes(app: App): void {
  route(app, 'createTicket', async ({ c, user, body }) => {
    const row = await createTicket({ userId: user.id, body, ip: clientIp(c) });
    return buildTicketView(db, row);
  });

  route(app, 'listTickets', async ({ user, query }) => {
    const rows = await listUserTickets(user.id, query.scope);
    return { items: await Promise.all(rows.map((r) => buildTicketView(db, r))) };
  });

  route(app, 'getTicket', async ({ user, params }) => buildTicketView(db, await getOwnedTicket(user.id, params.id)));

  route(app, 'cancelTicket', async ({ user, params, body }) => buildTicketView(db, await cancelTicket(user.id, params.id, body?.expectedVersion)));

  route(app, 'deferTicket', async ({ user, params, body }) => buildTicketView(db, await deferTicket(user.id, params.id, body?.expectedVersion)));

  route(app, 'checkInTicket', async ({ user, params, body }) => buildTicketView(db, await checkInTicket(user.id, params.id, body.location)));

  route(app, 'rejoinTicket', async ({ user, params }) => buildTicketView(db, await rejoinTicket(user.id, params.id)));
}
