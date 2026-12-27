import { PROTOCOL } from './protocol';
import { mulberry32 } from './prng';

export interface CI { mean: number; lo: number; hi: number; }

/**
 * Non-parametric bootstrap for a scalar statistic over row indices.
 * `n` rows, `B` resamples (default 1000), 95% percentile interval.
 * `seed` is forwarded to a mulberry32 PRNG for reproducibility.
 */
export function bootstrapCI(
  n: number,
  stat: (indices: Uint32Array) => number,
  B: number = PROTOCOL.resamples,
  seed: number = PROTOCOL.seed,
  alpha: number = PROTOCOL.alpha,
  onOmitted?: (count: number) => void
): CI {
  if (n === 0) return { mean: NaN, lo: NaN, hi: NaN };
  const rnd = mulberry32(seed);
  const vals = new Float64Array(B);
  const idx = new Uint32Array(n);
  for (let b = 0; b < B; b++) {
    for (let i = 0; i < n; i++) idx[i] = Math.floor(rnd() * n);
    vals[b] = stat(idx);
  }
  const sorted = Array.from(vals).filter(v => !isNaN(v)).sort((a, b) => a - b);
  onOmitted?.(B - sorted.length);
  if (!sorted.length) return { mean: NaN, lo: NaN, hi: NaN };
  const lo = sorted[Math.max(0, Math.floor((alpha / 2) * sorted.length))];
  const hi = sorted[Math.min(sorted.length - 1, Math.ceil((1 - alpha / 2) * sorted.length) - 1)];
  const mean = sorted.reduce((a, b) => a + b, 0) / sorted.length;
  return { mean, lo, hi };
}

/**
 * Paired bootstrap for the difference between two statistics computed on the
 * SAME resampled indices. Returns the mean difference and its 95% CI.
 */
export function pairedBootstrapDiff(
  n: number,
  statA: (idx: Uint32Array) => number,
  statB: (idx: Uint32Array) => number,
  B: number = PROTOCOL.resamples,
  seed: number = PROTOCOL.seed,
  alpha: number = PROTOCOL.alpha,
  onOmitted?: (count: number) => void
): CI {
  if (n === 0) return { mean: NaN, lo: NaN, hi: NaN };
  const rnd = mulberry32(seed);
  const diffs = new Float64Array(B);
  const idx = new Uint32Array(n);
  for (let b = 0; b < B; b++) {
    for (let i = 0; i < n; i++) idx[i] = Math.floor(rnd() * n);
    diffs[b] = statA(idx) - statB(idx);
  }
  const sorted = Array.from(diffs).filter(v => !isNaN(v)).sort((a, b) => a - b);
  onOmitted?.(B - sorted.length);
  if (!sorted.length) return { mean: NaN, lo: NaN, hi: NaN };
  const lo = sorted[Math.max(0, Math.floor((alpha / 2) * sorted.length))];
  const hi = sorted[Math.min(sorted.length - 1, Math.ceil((1 - alpha / 2) * sorted.length) - 1)];
  const mean = sorted.reduce((a, b) => a + b, 0) / sorted.length;
  return { mean, lo, hi };
}
