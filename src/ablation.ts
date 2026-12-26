import config from './fusionParams.json';
import { evaluateCascade, evaluatePredictions } from './evaluation';
import { DEFAULT_FUSION_PARAMS, fuseCascade, softVote } from './fusion';
import type { FusionParams, FusionResult, RowResult } from './types';

export const MU_GRID = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8] as const;
export function isMu(value: unknown): value is number {
  return MU_GRID.some(mu => mu === value);
}

export const DEFAULT_MU = config.mu;
if (!isMu(DEFAULT_MU)) throw new Error('Invalid validation cutoff mu.');

/** The extra mass requirement applies only to a margin-based Method 1 decision. */
export function withMassRequirement(row: RowResult, params: FusionParams, mu: number): FusionResult {
  const { digit, abc } = row;
  const result = fuseCascade(digit, abc, params);
  if (result.step !== 'margin' || !digit || !abc || digit.classRangeMass >= mu) return result;
  const { cls, mass } = softVote(digit, abc, params.w);
  return { ...result, finalClass: cls, step: 'softVote', fusedMass: mass };
}

/** Compare fixed alternatives without selecting parameters on the evaluated data. */
export function evaluateAblations(
  rows: readonly RowResult[], params?: FusionParams, mu?: number
) {
  return {
    method1: evaluatePredictions(rows, row => row.digit?.classPredicted ?? 'review'),
    method2: evaluatePredictions(rows, row => row.abc?.classPredicted ?? 'review'),
    withoutSoftVoting: evaluateCascade(rows, params, { softVoting: false }),
    withoutReview: evaluateCascade(rows, params, { review: false }),
    massRequirement: evaluatePredictions(rows, row =>
      withMassRequirement(row, params ?? row.run?.fusionParams ?? DEFAULT_FUSION_PARAMS, mu ?? row.run?.mu ?? DEFAULT_MU))
  };
}
