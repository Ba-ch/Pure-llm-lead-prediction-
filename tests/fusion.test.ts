import { describe, expect, it } from 'vitest';
import Papa from 'papaparse';
import { evaluateAblations } from '../src/ablation';
import { evaluateCascade } from '../src/evaluation';
import { DEFAULT_FUSION_PARAMS, fuseCascade, softVote } from '../src/fusion';
import { exportResultsCsv, exportResultsJson, importResultsJson } from '../src/resultExport';
import { abcFromLogprobs, scoreDigit } from '../src/scoring';
import { selectParams } from '../src/selection';
import type { AbcResult, ClassName, DigitResult, RowResult } from '../src/types';

const params = { w: 0.4 };
const digit = (token: string) => scoreDigit([{ token, logprob: 0 }])!;
const abc = (token: string) => abcFromLogprobs([{ token, logprob: 0 }]);
const cold = digit('1'), warm = digit('5'), hot = digit('9');
const a = abc('A'), b = abc('B'), c = abc('C');
function row(digit: DigitResult, abc: AbcResult, label?: ClassName): RowResult {
  return { status: 'ok', id: '1', excerpt: '', textAnonymised: '', digit, abc, label };
}

describe('fixed cascade', () => {
  it('keeps agreement', () => {
    expect(fuseCascade(warm, b, params)).toEqual({
      agree: true, gap: 0, finalClass: 'warm', step: 'agreement'
    });
  });
  it('sends opposite predictions to review without voting', () => {
    expect(fuseCascade(hot, a, params)).toEqual({
      agree: false, gap: 2, finalClass: 'review', step: 'contradiction'
    });
  });
  it('always votes on neighboring classes even with all digit probability in one class', () => {
    expect(fuseCascade(warm, c, params)).toEqual({
      agree: false, gap: 1, finalClass: 'hot', step: 'softVote', fusedMass: 0.6
    });
  });
  it('blends all three class probabilities', () => {
    const d = { ...warm, classProbs: { cold: 0.1, warm: 0.8, hot: 0.1 } };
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
    expect(digit('3').classPredicted).toBe('cold');
    expect(softVote(digit('3'), c, 1).cls).toBe('cold');
  });
  it('requires review without inventing a gap when predictions are missing', () => {
    expect(fuseCascade(cold, undefined, params)).toEqual({ agree: false, gap: null, finalClass: 'review', step: 'missing' });
    expect(fuseCascade(undefined, c, params).finalClass).toBe('review');
    expect(fuseCascade(undefined, undefined, params).finalClass).toBe('review');
  });
});

describe('evaluation and validation', () => {
  const valid = [row(cold, a, 'cold'), row(warm, b, 'warm'), row(hot, c, 'hot')];
  const review = row(hot, a, 'warm');
  const invalid: RowResult = { ...row(hot, c, 'cold'), status: 'invalid' };
  it('excludes review from F1 and accuracy, counts all submitted rows in global coverage', () => {
    expect(evaluateCascade([...valid, review, invalid], params)).toEqual({
      total: 5, successful: 4, classified: 3, labeled: 3, coverage: 0.6, validCoverage: 0.75, accuracy: 1, macroF1: 1,
      weightedKappa: 1, agreementRate: 0.75, gapDistribution: [3, 0, 1],
      stepDistribution: { agreement: 3, contradiction: 1, softVote: 0, missing: 0 }
    });
    expect(evaluateCascade([row(warm, b), review], params)).toMatchObject({
      coverage: 0.5, accuracy: null, macroF1: null, weightedKappa: null
    });
    expect(evaluateCascade([invalid], params)).toMatchObject({ coverage: 0, validCoverage: null });
  });
  it('selects on labeled validation rows, resolving remaining ties deterministically', () => {
    expect(selectParams([...valid, review])).toEqual({ w: 0.5 });
    const validation = [...valid, row(warm, c, 'hot'), { ...row(warm, c, 'warm'), status: 'error' as const }];
    expect(selectParams(validation)).toEqual({ w: 0.4 });
    expect(() => selectParams([invalid, review, row(warm, b)])).toThrow(/Validation/);
  });
  it('compares standalone methods with the no-review ablation', () => {
    const rows = [...valid, review, row(warm, c, 'hot')];
    const comparison = evaluateAblations(rows, params);
    expect(comparison.method1.coverage).toBe(1);
    expect(comparison.method2.coverage).toBe(1);
    expect(comparison.withoutReview.coverage).toBe(1);
    expect(comparison.withoutReview.stepDistribution.softVote).toBe(2);
    expect(evaluateCascade(rows, params).coverage).toBe(0.8);
  });
});

it('replays a legacy export and exports the step, soft vote mass and frozen parameters', () => {
  const legacy = {
    ...row(digit('6'), b, 'warm'),
    digit: { ...digit('6'), score: 60, margin: 0.7, classPredicted: 'hot' },
    fusion: { agree: false, gap: 1, finalClass: 'review' },
    run: { fusionRule: 'agreement', provider: 'openai', model: 'test', abcOrder: 'abc', thresholds: { low: 33, high: 66 } }
  };
  const [upgraded] = importResultsJson(JSON.stringify([legacy]));
  expect(upgraded.run?.fusionParams).toEqual(DEFAULT_FUSION_PARAMS);
  expect(upgraded.fusion).toEqual(fuseCascade(warm, legacy.abc, DEFAULT_FUSION_PARAMS));
  const [saved] = importResultsJson(JSON.stringify({ results: [{
    ...legacy, run: { ...legacy.run, fusionParams: { ...params, tau: 0.2 }, mu: 0.5 }
  }] }));
  expect(saved.digit).toMatchObject({ score: 100, classPredicted: 'warm' });
  expect(saved.fusion).toMatchObject({ step: 'agreement', finalClass: 'warm' });
  const json = exportResultsJson([saved], false);
  expect(json).not.toContain('fusionRule');
  expect(importResultsJson(json)[0].fusion).toEqual(saved.fusion);
  const csv = Papa.parse<Record<string, string>>(exportResultsCsv([saved]), { header: true });
  expect(csv.data[0]).toMatchObject({ step: 'agreement', class_digit: 'warm', score: '100.00', w: '0.4' });
  for (const key of ['tau', 'mu', 'margin', 'threshold_low', 'threshold_high']) {
    expect(csv.meta.fields).not.toContain(key);
    expect(json).not.toContain('"' + key + '"');
  }
});
