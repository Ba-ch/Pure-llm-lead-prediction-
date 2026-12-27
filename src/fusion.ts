import { PROTOCOL as config } from './protocol';
import {
  CLASSES, CLASS_INDEX, type AbcResult, type ClassName, type DigitResult,
  type FusionOptions, type FusionParams, type FusionResult, type RowResult
} from './types';

export function isFusionParams(value: unknown): value is FusionParams {
  if (!value || typeof value !== 'object' || !('w' in value)) return false;
  return typeof value.w === 'number' && value.w >= 0 && value.w <= 1;
}

if (!isFusionParams(config)) throw new Error('The fusion weight w must be between 0 and 1.');
export const FUSION_VALIDATED = config.validated;
export const DEFAULT_FUSION_PARAMS: Readonly<FusionParams> = Object.freeze({ w: config.w });

export function activeWeight(row: RowResult): number {
  return row.fusionWeightOverride ?? row.run?.fusionParams.w ?? DEFAULT_FUSION_PARAMS.w;
}

/** Some legacy exports omit run metadata on failed rows, including the first row. */
export function runWeights(rows: readonly RowResult[]) {
  const original = rows.find(row => row.run)?.run?.fusionParams.w ?? DEFAULT_FUSION_PARAMS.w;
  return { original, applied: rows[0]?.fusionWeightOverride ?? original };
}

/** Recompute only the cascade for the displayed run. Return the number of changed decisions. */
export function applyFusionWeight(rows: readonly RowResult[], w: number): number {
  if (!isFusionParams({ w })) throw new Error('Choose a weight from 0 to 1.');
  const { original } = runWeights(rows);
  let changed = 0;
  for (const row of rows) {
    if (w === original) delete row.fusionWeightOverride;
    else row.fusionWeightOverride = w;
    if (row.status !== 'ok') continue;
    const result = fuseCascade(row.digit, row.abc, { w });
    if (row.fusion?.finalClass !== result.finalClass) changed++;
    row.fusion = result;
  }
  return changed;
}

/** Blend the two class distributions. Prefer Method 1 when its class shares the maximum. */
export function softVote(d: DigitResult, a: AbcResult, w: number) {
  const second = { cold: a.pCold, warm: a.pWarm, hot: a.pHot };
  const fused: Record<ClassName, number> = { cold: 0, warm: 0, hot: 0 };
  for (const c of CLASSES) fused[c] = w * d.classProbs[c] + (1 - w) * second[c];
  const mass = Math.max(...CLASSES.map(c => fused[c]));
  const tied = (c: ClassName) => mass - fused[c] <= config.tieTolerance;
  const cls = tied(d.classPredicted) ? d.classPredicted : CLASSES.find(tied)!;
  return { fused, cls, mass };
}

/** Keep agreement, review opposite classes, and soft vote on all neighboring predictions. */
export function fuseCascade(
  d: DigitResult | undefined, a: AbcResult | undefined,
  params: FusionParams = DEFAULT_FUSION_PARAMS, options: FusionOptions = {}
): FusionResult {
  if (!d || !a) {
    return { agree: false, gap: null, finalClass: 'review', step: 'missing' };
  }
  const c1 = d.classPredicted;
  const gap = Math.abs(CLASS_INDEX[c1] - CLASS_INDEX[a.classPredicted]) as 0 | 1 | 2;
  if (gap === 0) return { agree: true, gap, finalClass: c1, step: 'agreement' };
  if (gap === 2 && options.review !== false) {
    return { agree: false, gap, finalClass: 'review', step: 'contradiction' };
  }
  const { cls, mass } = softVote(d, a, params.w);
  return { agree: false, gap, finalClass: cls, step: 'softVote', fusedMass: mass };
}
