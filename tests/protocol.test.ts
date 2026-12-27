import { mountFinalEvaluation } from '../src/ui/finalEvaluation';
import { describe, expect, it } from 'vitest';
import { scoreDigit, abcFromLogprobs, InvalidConversationError } from '../src/scoring';
import { fuseCascade, softVote } from '../src/fusion';
import { computeFinalEvaluation } from '../src/finalEvaluation';
import { ablationReport } from '../src/articleRuns';
import { importResultsJson, exportResultsJson } from '../src/resultExport';
import { samplePositions } from '../src/positionBias';

const digits = (weights: number[]) => scoreDigit(weights.map((p, i) => ({
  token: String(i + 1), logprob: Math.log(p)
})))!;
const letters = (...values: number[]) => abcFromLogprobs(values.map((logprob, i) => ({
  token: 'ABC'[i], logprob
})));
const m1 = digits([0.03, 0.05, 0.12, 0.15, 0.20, 0.10, 0.04, 0.04, 0.02]);
const digit = digits([0.5, 0, 0, 0.452, 0, 0, 0.048]);
const abc = letters(...[0.3, 0.55, 0.15].map(Math.log));
const row = { id: 'x', label: 'cold', digit, abc,
  run: { provider: 'openai', model: 'fixture', abcOrder: 'abc', fusionParams: { w: 0.9 } } };

describe('Scientific protocol examples', () => {
  it('A. normalizing before or after summing gives the same range probabilities', () => {
    const expected = [0.2, 0.45, 0.1].map(x => x / 0.75);
    Object.values(m1.classProbs).forEach((p, i) => expect(Math.abs(p - expected[i])).toBeLessThan(1e-9));
    expect(m1.classPredicted).toBe('warm');
    expect(m1.score).toBeCloseTo(60);
  });
  it('B. maps renormalized ABC probabilities', () => {
    const r = letters(-0.22, -1.8, -3.5);
    expect(r.pCold).toBeCloseTo(0.804, 3);
    expect(r.pWarm).toBeCloseTo(0.166, 3);
    expect(r.pHot).toBeCloseTo(0.030, 3);
    expect(r.classPredicted).toBe('cold');
  });
  it('C. preserves agreement', () => {
    expect(fuseCascade(m1, abc)).toMatchObject({ gap: 0, finalClass: 'warm', step: 'agreement' });
  });
  it('D. votes directly on adjacent classes', () => {
    const vote = softVote(digit, abc, 0.5);
    expect(vote.fused.cold).toBeCloseTo(0.4);
    expect(vote.fused.warm).toBeCloseTo(0.501);
    expect(vote.fused.hot).toBeCloseTo(0.099);
    expect(fuseCascade(digit, abc)).toMatchObject({ gap: 1, finalClass: 'warm', step: 'softVote' });
  });
  it('E. sends opposite predictions to review', () => {
    expect(fuseCascade(digit, letters(-3, -2, 0))).toMatchObject({ gap: 2, finalClass: 'review' });
  });
  it('F. rejects unusable candidates and breaks exact ties toward Method 1', () => {
    expect(scoreDigit([{ token: '1', logprob: -Infinity }])).toBeNull();
    expect(() => letters(-Infinity)).toThrow(InvalidConversationError);
    expect(softVote(digits([1]), letters(-Infinity, 0), 0.5)).toMatchObject({ cls: 'cold', mass: 0.5 });
  });
});

it('uses one evaluation weight and counts invalid rows, errors and reviews in global coverage', () => {
  const rows = importResultsJson(JSON.stringify([
    row, { ...row, id: 'y', abc: letters(-3, -2, 0) },
    { id: 'z', status: 'invalid' }, { id: 'w', status: 'error' }
  ]));
  expect(rows[0].fusion?.finalClass).toBe('cold');
  const r = computeFinalEvaluation(rows);
  expect(r.overall.final).toMatchObject({ n: 1, accuracy: { point: 0 }, coverage: 0.25, validCoverage: 0.5 });
  expect(r.supporting.hot.m1.n).toBe(1);
  expect(ablationReport(rows, r.metadata).rows[0]).toMatchObject({ accuracy: 0, coverage: 0.25 });
  expect(r.sensitivity.every(cell => cell.coverage === 0.25)).toBe(true);
});

it('repairs stale ABC predictions, rejects impossible compact decisions and repeats the bias sample', () => {
  const results = importResultsJson(JSON.stringify([{ ...row, abc: { ...abc, classPredicted: 'cold' } }]));
  expect(results[0].abc?.classPredicted).toBe('warm');
  expect(importResultsJson(exportResultsJson(results, false))).toEqual(results);
  expect(() => computeFinalEvaluation([{ id: 0, m1: 0, m2: 2, gap: 2, step: 'softVote', human: 0, final: 0 }])).toThrow();
  expect(() => computeFinalEvaluation([{ id: 1, m1: 0, m2: 0, gap: 0, step: 'agreement', human: 0, final: 1 }])).toThrow();
  expect(samplePositions(100, 20)).toEqual(samplePositions(100, 20, 42));
  expect(samplePositions(100, 20)).not.toEqual(samplePositions(100, 20, 43));
});

it('offers coverage exports without displaying a 0/0 ratio when all submissions failed', () => {
  const host = document.createElement('div');
  mountFinalEvaluation(host, [{ id: '1', status: 'invalid', textAnonymised: '', excerpt: '' }]);
  expect(host.textContent).toContain('Global coverage 0.0% (0/1)');
  expect(host.textContent).not.toContain('0/0');
  expect(host.querySelectorAll('[data-table="coverage"] button').length).toBeGreaterThanOrEqual(2);
  expect(host.querySelector('[data-table="overall"]')).toBeNull();
});
