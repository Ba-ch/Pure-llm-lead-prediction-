import { kappaQuadratic, rawAgreement } from './metrics';
import { mulberry32 } from './prng';
import { PROTOCOL } from './protocol';
import type { ClassName, RowResult } from './types';

/** Sample row positions without replacement, including repeated conversations as separate rows. */
export function samplePositions(size: number, N: number, seed: number = PROTOCOL.seed): Set<number> {
  if (!Number.isInteger(N) || N < 0 || N > size) throw new Error('Choose a sample size from zero to the number of loaded conversations.');
  const selected = new Set<number>();
  const random = mulberry32(seed);
  for (let end = size - N; end < size; end++) {
    const pick = Math.floor(random() * (end + 1));
    selected.add(selected.has(pick) ? end : pick);
  }
  return selected;
}

export function positionBias(rows: readonly RowResult[]) {
  const abc: ClassName[] = [];
  const cba: ClassName[] = [];
  let sampleCount = 0;
  for (const row of rows) {
    if (!row.biasStatus) continue;
    sampleCount++;
    if (row.biasStatus !== 'ok' || !row.abc || !row.biasClass) continue;
    const reversed = row.run?.abcOrder === 'cba';
    abc.push(reversed ? row.biasClass : row.abc.classPredicted);
    cba.push(reversed ? row.abc.classPredicted : row.biasClass);
  }
  const kappa = kappaQuadratic(abc, cba);
  return {
    sampleCount, pairCount: abc.length,
    agreementRate: abc.length ? rawAgreement(abc, cba) : null,
    kappaQuadratic: Number.isFinite(kappa) ? kappa : null
  };
}
