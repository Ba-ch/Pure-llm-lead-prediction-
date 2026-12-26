import { describe, expect, it } from 'vitest';
import Papa from 'papaparse';
import { evaluateAblations, withMassRequirement } from '../src/ablation';
import { evaluateCascade } from '../src/evaluation';
import { DEFAULT_FUSION_PARAMS, fuseCascade, softVote } from '../src/fusion';
import { exportResultsCsv, exportResultsJson, importResultsJson } from '../src/resultExport';
import { abcFromLogprobs, scoreDigit } from '../src/scoring';
import { selectMu, selectParams } from '../src/selection';
import type { AbcResult, ClassName, DigitResult, RowResult } from '../src/types';

const params = { tau: 0.2, w: 0.4 };
const digit = (token: string) => scoreDigit([{ token, logprob: 0 }], { low: 33, high: 66 });
const abc = (token: string) => abcFromLogprobs([{ token, logprob: 0 }]);
const cold = digit('0'), warm = digit('5'), hot = digit('9');
const a = abc('A'), b = abc('B'), c = abc('C');
function row(digit: DigitResult, abc: AbcResult, label?: ClassName): RowResult {
  return { status: 'ok', id: '1', excerpt: '', textAnonymised: '', digit, abc, label };
}

describe('fixed cascade', () => {
  it('accepts agreement even with a zero margin', () => {
    expect(fuseCascade({ ...warm, margin: 0 }, b, params)).toEqual({
      agree: true, gap: 0, finalClass: 'warm', step: 'agreement'
    });
  });
  it('sends opposite predictions to review regardless of the margin', () => {
    expect(fuseCascade(hot, a, params)).toEqual({
      agree: false, gap: 2, finalClass: 'review', step: 'contradiction'
    });
  });
  it('uses Method 1 at the margin cutoff regardless of class range probability mass', () => {
    expect(fuseCascade({ ...warm, margin: params.tau, classRangeMass: 0 }, c, params)).toEqual({
      agree: false, gap: 1, finalClass: 'warm', step: 'margin'
    });
  });
  it('blends all three probabilities for a low margin', () => {
    const d = { ...warm, margin: 0.1, classProbs: { cold: 0.1, warm: 0.8, hot: 0.1 } };
    const second = { ...c, pCold: 0.1, pWarm: 0.1, pHot: 0.8 };
    const { fused } = softVote(d, second, params.w);
    expect(fused.cold).toBeCloseTo(0.10);
    expect(fused.warm).toBeCloseTo(0.38);
    expect(fused.hot).toBeCloseTo(0.52);
    expect(fuseCascade(d, second, params)).toEqual({
      agree: false, gap: 1, finalClass: 'hot', step: 'softVote', fusedMass: 0.52
    });
  });
  it('prefers c1 within epsilon and records the actual maximum', () => {
    expect(softVote(hot, b, 0.5).cls).toBe('hot');
    const close = softVote(hot, b, 0.5 - 2e-13);
    expect(close.cls).toBe('hot');
    expect(close.mass).toBe(close.fused.warm);
    expect(softVote(hot, b, 0.5 - 2e-12).cls).toBe('warm');
  });
  it('uses the selected distribution at each weight endpoint', () => {
    expect(softVote(warm, c, 1)).toMatchObject({ cls: 'warm', mass: 1, fused: warm.classProbs });
    expect(softVote(warm, c, 0)).toMatchObject({ cls: 'hot', mass: 1, fused: hot.classProbs });
    // Digit 3 crosses the score threshold but belongs to the fixed cold digit range.
    expect(digit('3').classPredicted).toBe('warm');
    expect(softVote(digit('3'), c, 1).cls).toBe('cold');
  });
  it('uses the available method or review when predictions are missing', () => {
    expect(fuseCascade(cold, undefined, params)).toEqual({ agree: false, gap: 2, finalClass: 'cold', step: 'missing' });
    expect(fuseCascade(undefined, c, params).finalClass).toBe('hot');
    expect(fuseCascade(undefined, undefined, params).finalClass).toBe('review');
  });
});

describe('evaluation and validation', () => {
  const valid = [row(cold, a, 'cold'), row(warm, b, 'warm'), row(hot, c, 'hot')];
  const review = row(hot, a, 'warm');
  const invalid: RowResult = { ...row(hot, c, 'cold'), status: 'invalid' };
  it('excludes review from F1 and accuracy, includes it in coverage, and skips invalid rows', () => {
    expect(evaluateCascade([...valid, review, invalid], params)).toEqual({
      total: 4, classified: 3, labeled: 3, coverage: 0.75, accuracy: 1, macroF1: 1,
      weightedKappa: 1, agreementRate: 0.75, gapDistribution: [3, 0, 1],
      stepDistribution: { agreement: 3, contradiction: 1, margin: 0, softVote: 0, missing: 0 }
    });
    expect(evaluateCascade([row(warm, b), review], params)).toMatchObject({
      coverage: 0.5, accuracy: null, macroF1: null, weightedKappa: null
    });
    expect(evaluateCascade([invalid], params).coverage).toBeNull();
  });
  it('selects on labeled validation rows, resolving remaining ties deterministically', () => {
    expect(selectParams([...valid, review])).toEqual({ tau: 0, w: 0.5 });
    const low = { ...warm, margin: 0.45 };
    const validation = [...valid, row(low, c, 'hot'), { ...row(low, c, 'warm'), status: 'error' as const }];
    expect(selectParams(validation)).toEqual({ tau: 0.5, w: 0.4 });
    expect(() => selectParams([invalid, review, row(warm, b)])).toThrow(/Validation/);
  });
  it('validates the mass requirement separately and compares the four other alternatives', () => {
    const uncertain = row({ ...warm, classRangeMass: 0.45 }, c, 'hot');
    expect(selectMu([...valid, uncertain], params)).toBe(0.5);
    expect(withMassRequirement(uncertain, params, 0.4).step).toBe('margin');
    expect(withMassRequirement(uncertain, params, 0.5).step).toBe('softVote');
    const rows = [...valid, review, row({ ...warm, margin: 0 }, c, 'hot'), uncertain];
    const comparison = evaluateAblations(rows, params, 0.5);
    expect(comparison.method1.coverage).toBe(1);
    expect(comparison.method2.coverage).toBe(1);
    expect(comparison.withoutSoftVoting.stepDistribution.softVote).toBe(0);
    expect(comparison.withoutReview.coverage).toBe(1);
    expect(comparison.withoutReview.stepDistribution.softVote).toBe(2);
    expect(comparison.massRequirement.accuracy).toBe(1);
    expect(evaluateCascade(rows, params).accuracy).toBe(0.8);
  });
});

it('replays a legacy export and exports the step, soft vote mass and frozen parameters', () => {
  const legacy = {
    ...row(digit('6'), b, 'warm'),
    fusion: { agree: false, gap: 1, finalClass: 'review' },
    run: { fusionRule: 'agreement', provider: 'openai', model: 'test', abcOrder: 'abc', thresholds: { low: 33, high: 66 } }
  };
  const [upgraded] = importResultsJson(JSON.stringify([legacy]));
  expect(upgraded.run?.fusionParams).toEqual(DEFAULT_FUSION_PARAMS);
  expect(upgraded.fusion).toEqual(fuseCascade(legacy.digit, legacy.abc, DEFAULT_FUSION_PARAMS));
  const [saved] = importResultsJson(JSON.stringify({ results: [{
    ...legacy, run: { ...legacy.run, fusionParams: params }
  }] }));
  expect(saved.fusion).toMatchObject({ step: 'softVote', fusedMass: 1, finalClass: 'warm' });
  const json = exportResultsJson([saved], false);
  expect(json).not.toContain('fusionRule');
  expect(importResultsJson(json)[0].fusion).toEqual(saved.fusion);
  const csv = Papa.parse<Record<string, string>>(exportResultsCsv([saved]), { header: true });
  expect(csv.data[0]).toMatchObject({ step: 'softVote', fusedMass: '1', tau: '0.2', w: '0.4' });
});
