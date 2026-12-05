import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { contract, type EndpointDef } from '../src/contract';

const defs = Object.entries(contract) as [string, EndpointDef][];

function pathParams(path: string): string[] {
  return [...path.matchAll(/:([A-Za-z0-9_]+)/g)].map((m) => m[1]!);
}

describe('contract', () => {
  it('has endpoints', () => expect(defs.length).toBeGreaterThan(50));

  it.each(defs)('%s path starts with /v1', (_k, def) => {
    expect(def.path.startsWith('/v1/')).toBe(true);
  });

  it.each(defs)('%s path params match params schema', (_k, def) => {
    const fromPath = pathParams(def.path).sort();
    const fromSchema = def.params instanceof z.ZodObject ? Object.keys(def.params.shape).sort() : [];
    if (fromPath.length > 0) expect(def.params).toBeInstanceOf(z.ZodObject);
    expect(fromSchema).toEqual(fromPath);
  });

  it('method+path unique', () => {
    const seen = new Set<string>();
    for (const [, def] of defs) {
      const id = `${def.method} ${def.path}`;
      expect(seen.has(id), id).toBe(false);
      seen.add(id);
    }
  });

  it('204 iff res is null; 201 only for POST', () => {
    for (const [k, def] of defs) {
      expect(def.res === null, k).toBe((def.status ?? (def.res === null ? 204 : 200)) === 204);
      if (def.status === 201) expect(def.method, k).toBe('POST');
    }
  });

  it('dev endpoints are flagged', () => {
    for (const k of ['devInbox', 'devSimulate', 'devTimeTravel'] as const) expect(contract[k].dev).toBe(true);
    expect(defs.filter(([, d]) => d.dev).length).toBe(3);
  });
});
