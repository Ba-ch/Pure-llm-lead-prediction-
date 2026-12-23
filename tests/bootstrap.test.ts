import { describe, it, expect } from 'vitest';
import { bootstrapCI, pairedBootstrapDiff } from '../src/bootstrap';
import { mulberry32 } from '../src/prng';

describe('mulberry32 PRNG', () => {
  it('is deterministic for a given seed', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 10; i++) expect(a()).toBe(b());
  });
});

describe('bootstrapCI', () => {
  it('converges to the sample mean on a trivial statistic', () => {
    const xs = [1, 2, 3, 4, 5];
    const ci = bootstrapCI(xs.length, idx => {
      let s = 0;
      for (let i = 0; i < idx.length; i++) s += xs[idx[i]];
      return s / idx.length;
    }, 2000, 7);
    expect(ci.mean).toBeCloseTo(3, 1);
    expect(ci.lo).toBeLessThanOrEqual(ci.mean);
    expect(ci.hi).toBeGreaterThanOrEqual(ci.mean);
  });
  it('is reproducible for a given seed', () => {
    const xs = [0.1, 0.4, 0.9];
    const ci1 = bootstrapCI(xs.length, idx => xs[idx[0]], 500, 12);
    const ci2 = bootstrapCI(xs.length, idx => xs[idx[0]], 500, 12);
    expect(ci1).toEqual(ci2);
  });
});

describe('pairedBootstrapDiff', () => {
  it('is centred near zero when two statistics match', () => {
    const xs = [0.1, 0.5, 0.9];
    const ci = pairedBootstrapDiff(xs.length, idx => xs[idx[0]], idx => xs[idx[0]], 500, 3);
    expect(Math.abs(ci.mean)).toBeLessThan(1e-9);
  });
});
