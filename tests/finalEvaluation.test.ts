import { describe, expect, it, vi } from 'vitest';
import { ece } from '../src/metrics';
import { bootstrapCI } from '../src/bootstrap';
import { ARTICLE_CONFIG, computeFinalEvaluation, type EvaluationConversation } from '../src/finalEvaluation';
import { reportTables } from '../src/finalEvaluationReport';
import { reportCsv, reportJson, manuscript, exportRows } from '../src/articleExports';
import { groupRuns } from '../src/articleRuns';
import { FIELD_HELP } from '../src/fieldHelp';
import { evaluateCascade } from '../src/evaluation';
import { evaluateAblations } from '../src/ablation';
import { scoreFromDigits } from '../src/scoring';
import type { RowResult } from '../src/types';
import { mountFinalEvaluation } from '../src/ui/finalEvaluation';
import { evaluationGraphs, matrixFigure } from '../src/ui/evaluationFigures';
import * as csv from '../src/csv';

const cases: EvaluationConversation[] = [
  { id: 'a', human: 0, m1: 1, m2: 0, final: 0, gap: 1, step: 'softVote', margin: 0.1 },
  { id: 'b', human: 0, m1: 0, m2: 1, final: 1, gap: 1, step: 'softVote', margin: 0.1 },
  { id: 'c', human: 1, m1: 1, m2: 1, final: 1, gap: 0, step: 'agreement', margin: 0.2 },
  { id: 'd', human: 2, m1: 1, m2: 0, final: 0, gap: 1, step: 'softVote', margin: 0.1 },
  { id: 'e', human: 2, m1: 2, m2: 0, final: 'review', gap: 2, step: 'review', margin: 0.8 },
  { id: 'f', human: null, m1: 1, m2: 2, final: 1, gap: 1, step: 'margin', margin: 0.2 }
];
const result = computeFinalEvaluation(cases, ARTICLE_CONFIG);

describe('Final class evaluation', () => {
  it('uses the same labeled classifications for every comparison and counts reviews in coverage', () => {
    expect(result.metadata).toMatchObject({ n: 6, labeledCount: 5, compared: 4, reviews: 1, majority: 'cold' });
    expect(result.distributions).toEqual({
      human: { cold: 2, warm: 1, hot: 2 }, m1: { cold: 1, warm: 4, hot: 1 },
      m2: { cold: 3, warm: 2, hot: 1 }, final: { cold: 2, warm: 3, hot: 0 }
    });
    expect(result.overall.final.coverage).toBe(5 / 6);
    expect(result.overall.m1.coverage).toBe(1);
    for (const system of Object.values(result.overall)) expect(system.n).toBe(4);
    expect(result.standalone.m1.n).toBe(5);
    expect(result.overall.majority.accuracy.point).toBe(0.5);
    expect(result.overall.majority.macroF1.point).toBeCloseTo(2 / 9);
    expect(result.overall.majority.weightedKappa.point).toBe(0);
  });

  it('orients human rows against predicted columns and normalizes by human support', () => {
    expect(result.matrices.final.raw).toEqual([[1, 1, 0], [0, 1, 0], [1, 0, 0]]);
    expect(result.matrices.final.normalized).toEqual([[0.5, 0.5, 0], [0, 1, 0], [1, 0, 0]]);
    expect(result.matrices.m2).toEqual(result.matrices.final);
    expect(result.matrices.m1.raw).toEqual([[1, 1, 0], [0, 1, 0], [0, 1, 0]]);
  });

  it('counts missing predictions as zero F1 and computes quadratic kappa from squared distances', () => {
    expect(result.perClass).toEqual([
      { label: 'cold', precision: 0.5, recall: 0.5, f1: 0.5, support: 2 },
      { label: 'warm', precision: 0.5, recall: 1, f1: 2 / 3, support: 1 },
      { label: 'hot', precision: null, recall: 0, f1: 0, support: 1 }
    ]);
    expect(result.overall.final.macroF1.point).toBeCloseTo((0.5 + 2 / 3) / 3);
    // Squared error totals are 5 observed and 4 under independent marginals.
    expect(result.overall.final.weightedKappa.point).toBeCloseTo(1 - 5 / 4);
    expect(result.distance).toEqual([
      { distance: 'exact', count: 2, share: 0.5 }, { distance: 'adjacent', count: 1, share: 0.25 },
      { distance: 'distant', count: 1, share: 0.25 }
    ]);
  });

  it('partitions changes by correctness and preserves row IDs', () => {
    expect(result.changes.m1).toEqual({
      changed: { count: 3, ids: ['a', 'b', 'd'] }, corrected: { count: 1, ids: ['a'] },
      degraded: { count: 1, ids: ['b'] }, stillWrong: { count: 1, ids: ['d'] }
    });
    expect(result.changes.m2.changed).toEqual({ count: 0, ids: [] });
  });

  it('uses identical paired draws and observed point differences', () => {
    // Identical, imperfect systems would give a nonzero interval with independent draws.
    for (const metric of ['accuracy', 'macroF1', 'weightedKappa'] as const) {
      expect(result.paired.m2[metric]).toEqual({ point: 0, lo: 0, hi: 0, excludesZero: false });
      expect(result.paired.m1[metric].point).toBeCloseTo(result.overall.final[metric].point! - result.overall.m1[metric].point!);
    }
    const differences = [1, -1, 0, 0];
    const { lo, hi } = bootstrapCI(4, idx => idx.reduce((s, i) => s + differences[i], 0) / 4, 1000, 42);
    expect(result.paired.m1.accuracy).toEqual({ point: 0, lo, hi, excludesZero: false });
    expect(computeFinalEvaluation([cases[0]]).paired.m1.accuracy.excludesZero).toBe(true);
  });

  it('separates descriptive decision counts from labeled accuracy and handles equality with tau', () => {
    expect(result.cascade.agreementRate).toBe(1 / 6);
    expect(result.cascade.gaps.map(x => x.count)).toEqual([1, 4, 1]);
    expect(result.cascade.steps.map(x => x.count)).toEqual([1, 1, 3, 1]);
    expect(result.cascade.byStep.map(x => x.accuracy)).toEqual([1, null, 1 / 3]);
    expect(result.cascade.byGap.map(x => x.correct)).toEqual([1, 1]);
    expect(result.marginReliability.map(x => [x.n, x.correct])).toEqual([[3, 1], [2, 2], [3, 1], [0, 0]]);
    expect(result.sensitivity.find(x => x.tau === 0.2 && x.w === 0.3)).toMatchObject({
      changed: null, missingVotes: 3, accuracy: null, coverage: 5 / 6
    });
    expect(result.sensitivity.find(x => x.tau === 0.2 && x.w === 0.5)).toMatchObject({ changed: 0, accuracy: 0.5 });
  });

  it('leaves undefined statistics empty with no labeled decisions or no variation', () => {
    const empty = computeFinalEvaluation([cases[4]]);
    expect(empty.overall.final.coverage).toBe(0);
    expect(empty.overall.m1.accuracy.point).toBeNull();
    expect(empty.paired.m1.accuracy.excludesZero).toBeNull();
    expect(empty.matrices.final.normalized[0]).toEqual([null, null, null]);
    expect(empty.perClass[0].f1).toBe(0);
    expect(computeFinalEvaluation([cases[2]]).overall.final.weightedKappa.point).toBeNull();
    expect(computeFinalEvaluation([]).overall.final.coverage).toBeNull();
  });
});

const base: RowResult = {
  id: 'x', status: 'ok', excerpt: '', textAnonymised: '', label: 'cold', label2: 'cold',
  // E = 2.53 gives cold, margin ≈ 0.148. Only τ = 0.10 bypasses the soft vote.
  digit: scoreFromDigits([0, 0, 0.47, 0.53, 0, 0, 0, 0, 0, 0], { low: 33, high: 66 }),
  abc: { pCold: 0.1, pWarm: 0.9, pHot: 0, classPredicted: 'warm', classRangeMass: 0.9 },
  biasStatus: 'ok', biasClass: 'warm'
};
const rows: RowResult[] = [
  base, { ...base, id: 'y', label: 'hot', label2: 'hot', biasClass: 'hot',
    digit: scoreFromDigits([0, 0, 0, 0, 0, 0, 0, 0, 0, 1], { low: 33, high: 66 }),
    abc: { pCold: 0, pWarm: 0, pHot: 1, classPredicted: 'hot', classRangeMass: 1 } },
  { id: 'z', excerpt: '', textAnonymised: '', status: 'invalid' }
];

it('replays all 25 settings without mutation and preserves existing point estimates', () => {
  const before = JSON.stringify(rows);
  const r = computeFinalEvaluation(rows);
  expect(r.metadata).toMatchObject({ n: 2, excluded: 1, tau: 0.2, w: 0.5, mu: 0.5, resamples: 1000, seed: 42 });
  expect(r.sensitivity).toHaveLength(25);
  for (const cell of r.sensitivity) {
    const existing = evaluateCascade(rows, cell);
    expect(cell).toMatchObject({ accuracy: existing.accuracy, macroF1: existing.macroF1, weightedKappa: existing.weightedKappa,
      coverage: existing.coverage, changed: cell.tau > 0.1 && cell.w < 0.5 ? 1 : 0, missingVotes: 0 });
  }
  expect(r.standalone.m1.macroF1.point).toBe(evaluateAblations(rows).method1.macroF1);
  expect(r.standalone.m2.accuracy.point).toBe(evaluateAblations(rows).method2.accuracy);
  expect(r.supporting.interAnnotator).toEqual({ n: 2, agreementRate: 1, weightedKappa: 1 });
  expect(r.supporting.positionBias).toMatchObject({ n: 2, sampleCount: 2, agreementRate: 1 });
  expect(r.supporting.hot.m1.auc).toBe(1);
  // Keep the existing ECE convention, which caps the last bin just below 1.
  expect(r.supporting.hot.m2).toEqual({ n: 2, auc: 1, brier: 0, ece: ece([0, 1], [0, 1]) });
  expect(JSON.stringify(rows)).toBe(before);
});

it('keeps fixed report settings independent of stored settings and preserves zero-valued compact labels', () => {
  const r = computeFinalEvaluation([{ ...cases[0], human2: 0, biasClass: 0, score: 34, pHot: 0 }]);
  expect(r.supporting.interAnnotator.agreementRate).toBe(1);
  expect(r.supporting.positionBias.agreementRate).toBe(1);
  expect(r.supporting.hot.m1.brier).toBeCloseTo(0.34 ** 2);
  expect(r.supporting.hot.m2.brier).toBe(0);
  expect(() => computeFinalEvaluation([], JSON.parse('{"tau":0.3}'))).toThrow(/Fixed evaluation/);
});

it('exports documented tables with protocol information, both matrix views and escaped IDs', () => {
  const r = computeFinalEvaluation([{ ...cases[0], id: '<id>|1' }]);
  const tables = reportTables(r);
  const group = groupRuns([rows])[0];
  const markdown = manuscript(r, tables, group, 'md');
  expect(markdown).not.toContain('&lt;id');
  expect(reportJson(r, tables.find(t => t.id === 'changes')!, group)).toContain('<id>|1');
  expect(markdown).toContain('seed 42');
  for (const table of tables) {
    if (table.section !== 'download' && table.view !== 'normalized') expect(markdown).toContain('### ' + table.title);
    const json = JSON.parse(reportJson(r, table, group));
    expect(json.metadata).toEqual(r.metadata);
    expect(json.rows).toEqual(exportRows(table));
    const header = reportCsv(r, table, group).split('\n')[0].split(',');
    for (const key of header) expect(FIELD_HELP[key]?.description, key).toBeTruthy();
    expect(header).toContain('report_resamples');
  }
});

it('opens the Results report once, toggles all matrices and downloads the displayed tables', () => {
  const download = vi.spyOn(csv, 'downloadBlob').mockImplementation(() => {});
  const host = document.createElement('details');
  mountFinalEvaluation(host, rows);
  host.open = true;
  host.dispatchEvent(new Event('toggle'));
  expect(host.querySelector('.warn')?.textContent).toContain('n = 2');
  expect(host.querySelectorAll('[data-matrix="raw"]:not([hidden])')).toHaveLength(3);
  host.querySelector<HTMLButtonElement>('[aria-pressed]')!.click();
  expect(host.querySelectorAll('[data-matrix="normalized"]:not([hidden])')).toHaveLength(3);
  expect(host.querySelectorAll('[data-matrix="raw"]:not([hidden])')).toHaveLength(0);
  host.querySelector<HTMLButtonElement>('button')!.click();
  expect(download.mock.calls[0][0]).toMatch(/_tables_n2\.md$/);
  for (const button of host.querySelectorAll<HTMLButtonElement>('[data-table="matrix-final-normalized"] .report-actions button')) button.click();
  expect(download.mock.calls.slice(1).map(call => call[0])).toEqual([expect.stringMatching(/matrix-final-normalized_n2\.json$/), expect.stringMatching(/matrix-final-normalized_n2\.csv$/)]);
  expect(host.querySelectorAll(':scope > .article-table:not([data-matrix]) svg')).toHaveLength(4);
  const normalized = host.querySelector<HTMLElement>('[data-figure="matrix-final-normalized"]')!;
  expect(normalized.querySelector('svg')!.textContent).toContain('100.0%');
  expect(normalized.querySelector('svg')!.textContent).toContain('—');
  normalized.querySelector('button')!.click();
  expect(download.mock.calls.at(-1)).toEqual([expect.stringMatching(/matrix-final-normalized_n2\.svg$/), expect.stringContaining('100.0%'), 'image/svg+xml;charset=utf-8']);
  host.querySelector<HTMLButtonElement>('[data-figure="performance"] button')!.click();
  expect(download.mock.calls.at(-1)?.[0]).toMatch(/performance_n2\.svg$/);
  download.mockRestore();
});

it('renders the three matrices with shared scaling, human rows and row percentages', () => {
  const parse = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml');
  const counts = parse(matrixFigure(result, 'final', 'raw').svg);
  const shares = parse(matrixFigure(result, 'final', 'normalized').svg);
  const other = parse(matrixFigure(result, 'm1', 'raw').svg);
  const cells = (doc: Document) => [...doc.querySelectorAll('g > g > text')].map(t => t.textContent);
  expect(cells(counts)).toEqual(['1', '1', '0', '0', '1', '0', '1', '0', '0']);
  expect(cells(shares)).toEqual(['50.0%', '50.0%', '0.0%', '0.0%', '100.0%', '0.0%', '100.0%', '0.0%', '0.0%']);
  expect(counts.querySelector('g > g > rect')!.getAttribute('fill')).toBe(other.querySelector('g > g > rect')!.getAttribute('fill'));
  for (const graph of evaluationGraphs(result)) {
    const svg = parse(graph.svg);
    expect(svg.documentElement.tagName).toBe('svg');
    expect(graph.svg).not.toMatch(/NaN|Infinity|="undefined"|>undefined</);
    if (graph.id === 'performance') {
      expect(graph.svg).toContain('-0.250');
      expect(graph.svg).toContain('95% CI');
    }
  }
});

it('shows descriptive graphs and an explanation when there are no shared labeled decisions', () => {
  const host = document.createElement('details');
  mountFinalEvaluation(host, [{ ...base, label: undefined }]);
  host.open = true;
  host.dispatchEvent(new Event('toggle'));
  expect(host.textContent).toContain('Unlabeled conversations');
  expect(host.querySelectorAll('[data-matrix]')).toHaveLength(0);
  expect(host.querySelectorAll(':scope > .article-table:not([data-matrix]) svg')).toHaveLength(2);
  expect(host.querySelector('[data-figure="performance"]')).toBeNull();
});
