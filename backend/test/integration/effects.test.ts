import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeDb } from '../../src/db/client';
import { withTx } from '../../src/db/tx';
import { sentJobsLog } from '../../src/jobs/boss';
import { publishedLog, clearPublishedLog } from '../../src/realtime/publisher';
import { bumpServiceVersion, nextTokenNumber } from '../../src/repo/queue';
import { insertBranch, insertService } from '../helpers/factories';
import { resetDb } from '../helpers/pg';

describe('withTx + effects', () => {
  beforeAll(resetDb);
  afterAll(closeDb);

  it('publishes queue.updated after commit and sends jobs', async () => {
    const branch = await insertBranch();
    const svc = await insertService(branch);
    clearPublishedLog();
    const n = await withTx(async (tx, fx) => {
      const n1 = await nextTokenNumber(tx, svc.id, '2026-01-01');
      await nextTokenNumber(tx, svc.id, '2026-01-01');
      await bumpServiceVersion(tx, svc.id);
      fx.queueUpdated(branch.id, [svc.id]).queueUpdated(branch.id, [svc.id]).job('notify.evaluate', { serviceId: svc.id });
      return n1;
    });
    expect(n).toBe(1);
    const q = publishedLog.filter((m) => m.event === 'queue.updated');
    expect(q).toHaveLength(1);
    expect(q[0]!.topic).toBe(`branch:${branch.id}`);
    expect((q[0]!.payload as any).versions[svc.id]).toBe(1);
    expect(sentJobsLog.some((j) => j.name === 'notify.evaluate')).toBe(true);
  });

  it('does not publish when the tx rolls back', async () => {
    clearPublishedLog();
    await expect(withTx(async (_tx, fx) => { fx.publish('t', 'e', {}); throw new Error('boom'); })).rejects.toThrow('boom');
    expect(publishedLog).toHaveLength(0);
  });
});
