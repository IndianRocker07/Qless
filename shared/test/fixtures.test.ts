import { describe, expect, it } from 'vitest';
import { contract, type EndpointKey } from '../src/contract';
import { fixtures } from '../src/fixtures';
import { createApiClient, ApiError } from '../src/client';

const keys = Object.keys(contract) as EndpointKey[];

describe('fixtures', () => {
  it('cover every endpoint', () => {
    expect(Object.keys(fixtures).sort()).toEqual([...keys].sort());
  });

  it.each(keys)('%s fixture parses with its response schema', (key) => {
    const res = contract[key].res;
    if (res === null) {
      expect(fixtures[key]).toBeUndefined();
      return;
    }
    const parsed = res.safeParse(fixtures[key]);
    expect(parsed.success ? null : parsed.error.issues).toBeNull();
  });
});

describe('client', () => {
  it('builds request and parses errors', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const api = createApiClient({
      baseUrl: 'http://x.test/',
      getToken: () => 'tok',
      branchId: () => 'b1',
      fetch: (async (url: string, init: RequestInit) => {
        calls.push({ url, init });
        if (url.includes('/cancel')) {
          return new Response(JSON.stringify({ error: { code: 'VERSION_CONFLICT', message: 'x', details: { a: 1 } } }), {
            status: 409,
            headers: { 'X-Request-Id': 'r1' },
          });
        }
        if (url.endsWith('/close')) return new Response(null, { status: 204 });
        return new Response(JSON.stringify(fixtures.listTickets), { status: 200 });
      }) as unknown as typeof fetch,
    });
    await api.listTickets({ query: { scope: 'recent' } });
    expect(calls[0]!.url).toBe('http://x.test/v1/tickets?scope=recent');
    expect((calls[0]!.init.headers as Record<string, string>)['Authorization']).toBe('Bearer tok');
    expect((calls[0]!.init.headers as Record<string, string>)['X-Branch-Id']).toBe('b1');
    await expect(api.call('closeCounter', { params: { counterId: 'c/1' } })).resolves.toBeUndefined();
    expect(calls[1]!.url).toBe('http://x.test/v1/minion/counters/c%2F1/close');
    const err = await api.cancelTicket({ params: { id: 'abc' }, body: {} }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 409, code: 'VERSION_CONFLICT', requestId: 'r1', details: { a: 1 } });
  });
});
