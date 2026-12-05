import { z } from 'zod';
import { db } from '../db/client';
import { buildDisplayBoard } from '../views/display';
import { route, type App } from './_define';

const uuid = z.string().uuid();

export function registerDisplayRoutes(app: App): void {
  route(app, 'getDisplayBoard', ({ params, query }) => {
    const ids = (query.services ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => uuid.safeParse(s).success);
    return buildDisplayBoard(db, params.slug, ids);
  });
}
