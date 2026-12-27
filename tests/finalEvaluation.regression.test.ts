import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { evaluateAblations } from '../src/ablation';
import { evaluateCascade } from '../src/evaluation';
import { ARTICLE_CONFIG, computeFinalEvaluation, type EvaluationConversation } from '../src/finalEvaluation';
import { importResultsJson } from '../src/resultExport';

// Keep private conversation exports outside source control. An explicit path must exist.
const file = process.env.FINAL_EVALUATION_61 ?? 'tests/fixtures/results-61.json';
const absent = !process.env.FINAL_EVALUATION_61 && !existsSync(file);
it.skipIf(absent)('verifies the stored Method 2 figures and independently checks the recalculated 61 conversations (FINAL_EVALUATION_61)', () => {
  const text = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  const data: unknown = JSON.parse(text);
  const records = data && typeof data === 'object' && 'results' in data ? data.results : data;
  if (!Array.isArray(records) || records.length !== 61) throw new Error('Expected 61 scored conversations.');
  const compact = records.every((row: unknown) => row && typeof row === 'object' && 'm1' in row && 'human' in row);
  const appRows = compact ? null : importResultsJson(text);
  const r = computeFinalEvaluation(appRows ?? records as EvaluationConversation[]);
  expect(r.metadata.labeledCount).toBe(61);
  const expectedMethod2 = ['0.239', '0.279', '0.147'];
  const rounded = (values: (number | null)[]) => values.map(v => v?.toFixed(3));
  const method2 = r.standalone.m2;
  expect(rounded([method2.macroF1.point, method2.accuracy.point, method2.weightedKappa.point])).toEqual(expectedMethod2);
  if (appRows) {
    const ablations = evaluateAblations(appRows, ARTICLE_CONFIG);
    const existing = { final: evaluateCascade(appRows, ARTICLE_CONFIG), m1: ablations.method1, m2: ablations.method2 };
    for (const system of ['final', 'm1', 'm2'] as const) {
      const s = existing[system];
      const calculated = r.standalone[system];
      expect([s.macroF1, s.accuracy, s.weightedKappa], system).toEqual([
        calculated.macroF1.point, calculated.accuracy.point, calculated.weightedKappa.point
      ]);
    }
  }
});
