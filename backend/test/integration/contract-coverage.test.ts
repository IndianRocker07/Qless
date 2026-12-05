import { describe, expect, it } from 'vitest';
import { contract, type EndpointKey } from '@qless/shared';
import { createApp } from '../../src/app';
import { implementedKeys } from '../../src/routes/_define';

describe('contract coverage', () => {
  it('every contract endpoint is implemented by the API', () => {
    createApp();
    const missing = (Object.keys(contract) as EndpointKey[]).filter((k) => !implementedKeys.has(k));
    expect(missing).toEqual([]);
  });
});
