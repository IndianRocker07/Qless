import { applySuggestion, getInsights, getSuggestions } from '../../usecases/insights';
import { route, type App } from '../_define';

export function registerAdminInsightRoutes(app: App): void {
  route(app, 'getInsights', async ({ branchId, query }) => getInsights(branchId, query ?? {}));
  route(app, 'getSuggestions', async ({ branchId }) => ({ items: await getSuggestions(branchId) }));
  route(app, 'applySuggestion', async ({ branchId, body }) => applySuggestion(branchId, body));
}
