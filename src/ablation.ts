import { evaluateCascade, evaluatePredictions } from './evaluation';
import type { FusionParams, RowResult } from './types';

/** Compare the individual methods and the effect of voting on opposite predictions. */
export function evaluateAblations(rows: readonly RowResult[], params?: FusionParams) {
  return {
    method1: evaluatePredictions(rows, row => row.digit?.classPredicted ?? 'review'),
    method2: evaluatePredictions(rows, row => row.abc?.classPredicted ?? 'review'),
    withoutReview: evaluateCascade(rows, params, { review: false })
  };
}
