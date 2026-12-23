import { describe, it, expect, beforeEach } from 'vitest';
import { __setFakeDbForTests, cacheGet, cacheKey, cachePut, sha256 } from '../src/cache';

describe('sha256', () => {
  it('returns 64 hex chars', async () => {
    const h = await sha256('hello');
    expect(h).toMatch(/^[0-9a-f]{64}$/);
  });
  it('same input → same hash', async () => {
    expect(await sha256('x')).toBe(await sha256('x'));
  });
});

describe('cacheKey', () => {
  it('differs on any part change', async () => {
    const base = { text: 'a', model: 'm', baseUrl: 'u', promptVersion: 'v1', method: 'digit' as const };
    const k1 = await cacheKey(base);
    const k2 = await cacheKey({ ...base, model: 'm2' });
    const k3 = await cacheKey({ ...base, method: 'abc' as const });
    expect(k1).not.toBe(k2);
    expect(k1).not.toBe(k3);
  });
});

describe('cache round-trip and single-call behaviour', () => {
  let calls = 0;
  const store = new Map<string, unknown>();
  beforeEach(() => {
    calls = 0;
    store.clear();
    __setFakeDbForTests({
      get: async (k) => store.get(k),
      put: async (k, v) => { store.set(k, v); },
      clear: async () => { store.clear(); }
    });
  });

  async function compute(k: string): Promise<number> {
    const hit = await cacheGet<number>(k);
    if (hit !== undefined) return hit;
    calls++;
    const v = 42;
    await cachePut(k, v);
    return v;
  }

  it('second call for same key does not hit compute', async () => {
    const k = await cacheKey({ text: 't', model: 'm', baseUrl: 'u', promptVersion: 'v1', method: 'digit' });
    expect(await compute(k)).toBe(42);
    expect(await compute(k)).toBe(42);
    expect(calls).toBe(1);
  });
});
