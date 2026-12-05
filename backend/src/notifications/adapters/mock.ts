import type { NotifChannel } from '@qless/shared';
import { logger } from '../../lib/logger';
import type { ChannelAdapter, SendInput, SendResult } from '../dispatcher';

/** Phase 1 adapter for sms / voice / whatsapp: records the message as `simulated` and logs it. */
export class MockAdapter implements ChannelAdapter {
  readonly provider = 'mock';
  constructor(readonly channel: NotifChannel) {}

  async send(n: SendInput): Promise<SendResult> {
    logger.info({ channel: this.channel, trigger: n.trigger, ticketId: n.ticketId, title: n.title, body: n.body }, 'mock notification');
    return { status: 'simulated', providerRef: `mock-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}` };
  }
}
