import config from './fusionParams.json';
import {
  CLASSES, CLASS_INDEX, type AbcResult, type ClassName, type DigitResult,
  type FusionOptions, type FusionParams, type FusionResult
} from './types';

export function isFusionParams(value: unknown): value is FusionParams {
  if (!value || typeof value !== 'object' || !('tau' in value) || !('w' in value)) return false;
  return [value.tau, value.w].every(n => typeof n === 'number' && n >= 0 && n <= 1);
}

if (!isFusionParams(config)) throw new Error('The fusion parameters tau and w must be between 0 and 1.');
export const FUSION_VALIDATED = config.validated;
export const DEFAULT_FUSION_PARAMS: Readonly<FusionParams> = Object.freeze({ tau: config.tau, w: config.w });

/** Blend the two class distributions. Prefer Method 1 when its class shares the maximum. */
export function softVote(d: DigitResult, a: AbcResult, w: number) {
  const second = { cold: a.pCold, warm: a.pWarm, hot: a.pHot };
  const fused: Record<ClassName, number> = { cold: 0, warm: 0, hot: 0 };
  for (const c of CLASSES) fused[c] = w * d.classProbs[c] + (1 - w) * second[c];
  const mass = Math.max(...CLASSES.map(c => fused[c]));
  const tied = (c: ClassName) => mass - fused[c] <= 1e-12;
  const cls = tied(d.classPredicted) ? d.classPredicted : CLASSES.find(tied)!;
  return { fused, cls, mass };
}

/** The production cascade uses both defaults. Options are for ablation comparisons only. */
export function fuseCascade(
  d: DigitResult | undefined, a: AbcResult | undefined,
  params: FusionParams = DEFAULT_FUSION_PARAMS, options: FusionOptions = {}
): FusionResult {
  if (!d || !a) {
    return { agree: false, gap: 2, finalClass: d?.classPredicted ?? a?.classPredicted ?? 'review', step: 'missing' };
  }
  const c1 = d.classPredicted;
  const gap = Math.abs(CLASS_INDEX[c1] - CLASS_INDEX[a.classPredicted]) as FusionResult['gap'];
  if (gap === 0) return { agree: true, gap, finalClass: c1, step: 'agreement' };
  if (gap === 2 && options.review !== false) {
    return { agree: false, gap, finalClass: 'review', step: 'contradiction' };
  }
  if (gap === 1 && (d.margin >= params.tau || options.softVoting === false)) {
    return { agree: false, gap, finalClass: c1, step: 'margin' };
  }
  const { cls, mass } = softVote(d, a, params.w);
  return { agree: false, gap, finalClass: cls, step: 'softVote', fusedMass: mass };
}
