import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeDb, db } from '../../../src/db/client';
import { announcements } from '../../../src/db/schema';
import { createApp } from '../../../src/app';
import { env } from '../../../src/env';
import { resetDb } from '../../helpers/pg';
import { insertBranch, insertCounter, insertService } from '../../helpers/factories';
import { DisplayBoard } from '@qless/shared';
import * as q from '../../../src/usecases/queue';
import { insertTicket, setup } from './util';

describe('display board', () => {
  beforeAll(resetDb);
  afterAll(closeDb);

  it('shape, name formatting, now serving, up next, announcement, joinUrl', async () => {
    const s = await setup({ branch: { slug: 'disp-1', settings: { display: { nameFormat: 'first_name_initial', upNextCount: 2 } } as any } });
    const c2 = await insertCounter(s.branch.id, { name: 'Idle', serviceIds: [s.service.id] });
    await insertTicket(s.branch, s.service, { key: 1, name: 'Ravi Kumar Sharma', label: 'A-001' });
    await insertTicket(s.branch, s.service, { key: 2, name: 'Priya', label: 'A-002' });
    await insertTicket(s.branch, s.service, { key: 3, name: 'Anil Gupta', label: 'A-003' });
    await insertTicket(s.branch, s.service, { key: 4, name: 'Zed Z', label: 'A-004' });
    await q.openCounter(s.minion, s.counter.id);
    await q.callNext(s.minion, s.counter.id, { expectedCurrentTicketId: null });
    await db.insert(announcements).values({ branchId: s.branch.id, message: 'Lunch 1-2pm' });

    const res = await createApp().request(`/v1/public/branches/disp-1/display`);
    expect(res.status).toBe(200);
    const body = DisplayBoard.parse(await res.json());
    expect(body.branch.slug).toBe('disp-1');
    expect(body.joinUrl).toBe(`${env.APP_URL}/b/disp-1`);
    expect(body.nameFormat).toBe('first_name_initial');
    const active = body.counters.find((c) => c.id === s.counter.id)!;
    expect(active.status).toBe('open');
    expect(active.nowServing).toMatchObject({ tokenLabel: 'A-001', displayName: 'Ravi S.', serviceName: s.service.name });
    expect(body.counters.find((c) => c.id === c2.id)!.nowServing).toBeNull();
    expect(body.upNext).toHaveLength(1);
    expect(body.upNext[0]!.tokens).toEqual([
      { tokenLabel: 'A-002', displayName: 'Priya' },
      { tokenLabel: 'A-003', displayName: 'Anil G.' },
    ]);
    expect(body.announcement).toEqual({ message: 'Lunch 1-2pm' });
    expect(body.realtime.branchTopic).toBe(`branch:${s.branch.id}`);
    expect(JSON.stringify(body)).not.toMatch(/\+91/);
  });

  it('masked / token_only formats, services filter, 404', async () => {
    const branch = await insertBranch({ slug: 'disp-2', settings: { display: { nameFormat: 'masked', upNextCount: 5 } } as any });
    const sa = await insertService(branch, { tokenPrefix: 'A' });
    const sb = await insertService(branch, { tokenPrefix: 'B' });
    await insertCounter(branch.id, { serviceIds: [sa.id] });
    await insertCounter(branch.id, { serviceIds: [sb.id] });
    await insertTicket(branch, sa, { key: 1, name: 'Ravi Kumar' });
    await insertTicket(branch, sb, { key: 2, name: 'Meena' });
    const app = createApp();
    let body = DisplayBoard.parse(await (await app.request('/v1/public/branches/disp-2/display')).json());
    expect(body.upNext.flatMap((u) => u.tokens.map((t) => t.displayName)).sort()).toEqual(['M***', 'R*** K***']);
    body = DisplayBoard.parse(await (await app.request(`/v1/public/branches/disp-2/display?services=${sb.id},not-a-uuid`)).json());
    expect(body.upNext.map((u) => u.serviceId)).toEqual([sb.id]);
    expect(body.counters).toHaveLength(1);

    const branch3 = await insertBranch({ slug: 'disp-3', settings: { display: { nameFormat: 'token_only' } } as any });
    const s3 = await insertService(branch3);
    await insertTicket(branch3, s3, { key: 1, name: 'Hidden Person' });
    body = DisplayBoard.parse(await (await app.request('/v1/public/branches/disp-3/display')).json());
    expect(body.upNext[0]!.tokens[0]!.displayName).toBe('');

    expect((await app.request('/v1/public/branches/nope/display')).status).toBe(404);
  });
});
