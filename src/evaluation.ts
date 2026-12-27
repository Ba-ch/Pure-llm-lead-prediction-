import { activeWeight, fuseCascade } from './fusion';
import { accuracy, kappaQuadratic, macroF1 } from './metrics';
import { CLASS_INDEX, type ClassName, type FusionOptions, type FusionParams,
  type FusionResult, type FusionStep, type RowResult } from './types';

type Predict = (row: RowResult) => FusionResult | ClassName | 'review';

/** Global coverage counts every submitted row. Quality metrics require a label and a decision. */
export function evaluatePredictions(rows: readonly RowResult[], predict: Predict) {
  const truth: ClassName[] = [];
  const predictions: ClassName[] = [];
  const stepDistribution: Record<FusionStep, number> = {
    agreement: 0, contradiction: 0, softVote: 0, missing: 0
  };
  const gapDistribution = [0, 0, 0];
  const total = rows.length;
  let successful = 0, classified = 0, pairs = 0, agreements = 0;
  for (const row of rows) {
    if (row.status !== 'ok' || !row.digit || !row.abc) continue;
    successful++;
    const result = predict(row);
    const finalClass = typeof result === 'string' ? result : result.finalClass;
    if (typeof result !== 'string') stepDistribution[result.step]++;
    const gap = Math.abs(CLASS_INDEX[row.digit.classPredicted] - CLASS_INDEX[row.abc.classPredicted]);
    pairs++;
    gapDistribution[gap]++;
    if (gap === 0) agreements++;
    if (finalClass === 'review') continue;
    classified++;
    if (row.label) {
      truth.push(row.label);
      predictions.push(finalClass);
    }
  }
  const kappa = kappaQuadratic(truth, predictions);
  return {
    total, successful, classified, labeled: truth.length,
    validCoverage: successful ? classified / successful : null,
    coverage: total ? classified / total : null,
    accuracy: truth.length ? accuracy(truth, predictions) : null,
    macroF1: truth.length ? macroF1(truth, predictions) : null,
    weightedKappa: Number.isFinite(kappa) ? kappa : null,
    agreementRate: pairs ? agreements / pairs : null,
    gapDistribution, stepDistribution
  };
}

export type Evaluation = ReturnType<typeof evaluatePredictions>;

/** Explicit parameters override the saved run for offline evaluation only. */
export function evaluateCascade(
  rows: readonly RowResult[], params?: FusionParams, options: FusionOptions = {}
): Evaluation {
  return evaluatePredictions(rows, row =>
    fuseCascade(row.digit, row.abc, params ?? { w: activeWeight(row) }, options));
}
