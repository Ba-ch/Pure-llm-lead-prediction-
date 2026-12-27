import { afterEach, describe, expect, it, vi } from 'vitest';
import Papa from 'papaparse';
import fixture from '../docs/article/illustration.json';
import before from '../docs/article/before-values.json';
import { importResultsJson } from '../src/resultExport';
import { computeFinalEvaluation, type IntervalAudit } from '../src/finalEvaluation';
import { checkReport } from '../src/articleChecks';
import { ablationReport, equalPredictions, groupRuns, providerComparison } from '../src/articleRuns';
import { displayCell, reportTables, sensitivitySummary, type ReportContext } from '../src/finalEvaluationReport';
import { reportCsv, reportJson, manuscript, fileName } from '../src/articleExports';
import { RARE_CLASS_N, SMALL_SAMPLE_N } from '../src/articleConfig';
import { renderResults } from '../src/ui/results';
import { state } from '../src/ui/state';
import { CLASSES, type ClassName, type RowResult } from '../src/types';
import { auc, brier, ece } from '../src/metrics';
import { scoreFromDigits } from '../src/scoring';
import { printPng } from '../src/ui/figureExport';

const saved = importResultsJson(JSON.stringify(fixture));
const original = { ...state };
afterEach(() => { Object.assign(state, original); vi.restoreAllMocks(); });

function example(id: number, human: ClassName | undefined, m1: ClassName, m2 = m1): RowResult {
  const probs = Array<number>(9).fill(0);
  probs[{ cold: 1, warm: 5, hot: 8 }[m1] - 1] = 1;
  return { ...saved[1], id: String(id), label: human,
    digit: scoreFromDigits(probs),
    abc: { pCold: Number(m2 === 'cold'), pWarm: Number(m2 === 'warm'), pHot: Number(m2 === 'hot'),
      classRangeMass: 1, classPredicted: m2 } };
}
const full = (n: number) => Array.from({length: n}, (_, i) => example(i, CLASSES[i % CLASSES.length], CLASSES[i % CLASSES.length]));
function scenario(rows: RowResult[], more: RowResult[][] = []) {
  vi.spyOn(console, 'info').mockImplementation(() => {});
  state.results = rows;
  state.resultSets = [...more, rows];
  const host = document.createElement('div');
  renderResults(host);
  const peers = groupRuns(state.resultSets);
  const group = peers.at(-1)!;
  const audit: IntervalAudit = new Map();
  const result = computeFinalEvaluation(group.rows, {}, audit);
  const context: ReportContext = { group, peers, audit };
  const tables = reportTables(result, context);
  const checks = checkReport(result, tables, context);
  expect(checks.warnings).toEqual([]);
  const find = (id: string) => host.querySelector<HTMLElement>(`[data-table="${id}"]`);
  expect(new Set(tables.map(t => t.id)).size).toBe(tables.length);
  const md = manuscript(result, tables, group, 'md');
  const tex = manuscript(result, tables, group, 'tex');
  expect(md + tex).not.toMatch(/provisional|sensitivity grid|View IDs/i);
  expect(tex).toContain('\\toprule');
  for (const t of tables) {
    expect(t.rows.length).toBeGreaterThan(0);
    const json = reportJson(result, t, group);
    const csv = reportCsv(result, t, group);
    expect(json + csv).not.toMatch(/provisional/i);
    const csvRows = Papa.parse<Record<string, string>>(csv, { header: true, skipEmptyLines: true }).data;
    const jsonRows = JSON.parse(json).rows;
    const section = find(t.id);
    if (t.section === 'download') { expect(section).toBeNull(); continue; }
    expect(section?.querySelector('.article-caption')?.textContent).toContain('n = ' + t.n);
    const selected = t.view === 'normalized' ? manuscript(result, tables, group, 'md', 'normalized') : md;
    expect(selected).toContain(t.title);
    expect(section?.querySelectorAll('tbody tr')).toHaveLength(t.rows.length);
    t.rows.forEach((row, i) => t.columns.forEach((key, j) => {
      if (key === 'ids') return;
      const value = displayCell(t, row, key);
      expect(csvRows[i][key]).toBe(value);
      expect(jsonRows[i][key]).toBe(value);
      expect(section!.querySelectorAll('tbody tr')[i].querySelectorAll('td')[j].textContent).toContain(value);
      expect(selected).toContain(value);
    }));
  }
  for (const svg of host.querySelectorAll('svg')) {
    expect(svg.textContent).toContain(group.dataset);
    expect(svg.textContent).toContain(group.provider);
    expect(svg.textContent).toContain('n = ');
    for (const text of svg.querySelectorAll('text')) expect(Number(text.getAttribute('font-size'))).toBeGreaterThanOrEqual(10 * 96 / 72);
  }
  return { host, tables, result, find, checks, context };
}

describe('Article scenarios', () => {
  it('1. full coverage hides redundant analyses, review steps and the coverage column', () => {
    const { tables, find, host } = scenario(full(12));
    expect(find('standalone')).toBeNull();
    expect(tables.every(t => !t.columns.includes('coverage'))).toBe(true);
    expect(find('steps')?.querySelector('tbody')?.textContent).not.toContain('review');
    const first = host.querySelector('#report-content > :first-child');
    expect(first?.matches('details[open]')).toBe(true);
    expect(first?.querySelector('summary')?.textContent).toBe('Conversation results');
    expect(first?.querySelector('#r-table')).toBeTruthy();
    expect(host.querySelectorAll('#r-final-eval details[open]')).toHaveLength(0);
    expect(host.querySelectorAll('[data-table="sensitivity-grid"]')).toHaveLength(0);
  });
  it('2. reviews stay in coverage and change the standalone row set', () => {
    const { result, find, host } = scenario([...full(6), example(7, 'cold', 'cold', 'hot')]);
    expect(result.overall.final.coverage).toBe(6 / 7);
    expect(find('standalone')).toBeTruthy();
    expect(find('overall')?.textContent).toContain('Global coverage');
    expect(host.textContent).toContain('coverage denominator');
    expect(find('steps')?.textContent).toContain('review');
  });
  it('3. mixed labeling keeps prediction counts and labeled accuracy separate', () => {
    const { result, find, host } = scenario([...full(5), example(5, undefined, 'cold')]);
    expect(result.metadata).toMatchObject({ n: 6, compared: 5 });
    expect(host.textContent).toContain('Unlabeled conversations (n = 1)');
    expect(find('standalone')).toBeNull();
    const empty = scenario([example(1, undefined, 'hot')]);
    expect(empty.find('overall')).toBeNull();
    expect(empty.find('per-class')).toBeNull();
  });
  it('4. human support zero and a never-predicted class give distinct explanations', () => {
    const { find, host } = scenario([example(1, 'cold', 'warm'), example(2, 'warm', 'warm')]);
    expect(find('per-class')!.querySelectorAll('[title="No case in this class."]')).toHaveLength(3);
    expect(find('per-class')!.querySelector('[title="No prediction in this class."]')).toBeTruthy();
    expect(find('hot')!.querySelectorAll('[title="No case in this class."]')).toHaveLength(6);
    expect(host.textContent).toMatch(/omitted .* undefined bootstrap draws/);
  });
  it('5. rare support adds a note to each affected metric', () => {
    const { find } = scenario(full((RARE_CLASS_N - 1) * CLASSES.length));
    expect(find('per-class')!.querySelectorAll('.rare-case')).toHaveLength(9);
    expect(find('hot')!.querySelectorAll('.rare-case')).toHaveLength(6);
  });
  it('6. sample warning tracks the comparison denominator on both sides of the cutoff', () => {
    expect(scenario(full(SMALL_SAMPLE_N - 1)).host.querySelector('.status.warn')).toBeTruthy();
    expect(scenario(full(SMALL_SAMPLE_N + 1)).host.querySelector('.status.warn')).toBeNull();
  });
  it('7. compares every vector, including systems with identical aggregate scores but different decisions', () => {
    const { result, find } = scenario(full(9));
    expect(find('ablations')?.textContent).toContain('same predictions');
    const variants = ablationReport(full(9), result.metadata);
    expect(variants.notes.length).toBe(variants.rows.length * (variants.rows.length - 1) / 2);
    expect(equalPredictions({ left: ['cold','warm'], right: ['warm','cold'] })).toEqual([]);
    const mixed = [example(1, 'hot','hot','cold'), example(2,'warm','cold','warm')];
    const near = (id: number, probs: number[], m2: ClassName) =>
      ({ ...example(id, 'warm', 'warm', m2), digit: scoreFromDigits(probs) });
    mixed.push(near(3, [0.6,0,0,0.4,0,0,0,0,0], 'warm'));
    expect(scenario(mixed).find('ablations')!.textContent).not.toContain('same predictions');
  });
  it('8. majority note appears only for strictly higher accuracy', () => {
    expect(scenario(full(6)).find('overall')!.textContent).not.toContain('class imbalance');
    const { find } = scenario([example(1,'cold','warm'), example(2,'cold','hot'), example(3,'hot','cold')]);
    expect(find('overall')!.textContent).toContain('class imbalance');
    expect(find('overall')!.textContent).toContain('Majority baseline (cold)');
  });
  it('9. empty analyses and single-setting sensitivity are hidden', () => {
    const { result, find } = scenario(full(4));
    expect(find('raters')).toBeNull();
    expect(find('position-bias')).toBeNull();
    expect(sensitivitySummary({...result, sensitivity: result.sensitivity.slice(0,1)})).toEqual([]);
  });
  it('10. shows the latest run directly and compares only shared labeled IDs from its dataset', () => {
    const other = full(6).map(r => ({...r, run:{...r.run!, dataset:'Another file'}}));
    const second = full(2).map(r => ({...r, run:{...r.run!, provider:'ollama' as const}}));
    const { host, context, result } = scenario(full(4), [other,second]);
    expect(result.metadata.n).toBe(4);
    expect(providerComparison(context.peers, context.group).map(v => v.n)).toEqual([2,2]);
    expect(host.querySelector('#report-dataset, #report-provider, #report-run, .article-selectors')).toBeNull();
    expect(host.querySelector('.article-totals strong')?.textContent).toBe('4');
    expect(host.querySelectorAll('#r-table tbody tr')).toHaveLength(4);
    expect(host.querySelector('[data-table="providers"]')).not.toBeNull();
    expect(host.querySelector('#r-toggle-filters')).not.toBeNull();
    expect(fileName(context.group, 4, 'overall','csv')).toContain('_openai_overall_n4.csv');
  });
});

it('preserves independent Method 2 results and intervals on the same 32 synthetic conversations', () => {
  // Supply a valid synthetic digit for the four zero-only cases so the historical cohort stays fixed.
  const cohort = saved.map(row => row.digit ? row : {
    ...row, status: 'ok' as const, error: undefined, digit: scoreFromDigits([1,0,0,0,0,0,0,0,0])
  });
  const { result } = scenario(cohort);
  expect(result.standalone.m2).toEqual(before.standalone.m2);
  expect(result.distributions.human).toEqual(before.distributions.human);
  expect(result.distributions.m2).toEqual(before.distributions.m2);
  function binaryMetrics(rows: RowResult[]) {
    const labeled = rows.filter(r => r.label);
    const values = labeled.map(r => r.abc!.pHot);
    const truth = labeled.map(r => r.label === 'hot' ? 1 : 0);
    return { n: truth.length, auc: auc(values, truth), brier: brier(values, truth), ece: ece(values, truth) };
  }
  expect(binaryMetrics(cohort)).toEqual(before.supporting.hot.m2);
  const automatic = cohort.filter(r => !(
    (r.digit!.classPredicted === 'cold' && r.abc!.classPredicted === 'hot') ||
    (r.digit!.classPredicted === 'hot' && r.abc!.classPredicted === 'cold')
  ));
  expect(result.supporting.hot.m2).toEqual(binaryMetrics(automatic));
});

it('excludes zero-only rows and replays the remaining saved digits using range sums', () => {
  const { result, checks, tables, context } = scenario(saved);
  expect(result.metadata).toMatchObject({ submitted: 32, n: 28, excluded: 4 });
  expect(result.overall.final).toMatchObject({ coverage: 28 / 32, validCoverage: 1 });
  expect(tables.find(t => t.id === 'coverage')?.rows[0]).toMatchObject({ submitted: 32, coverage: 0.875 });
  expect(tables.find(t => t.id === 'ablations')?.rows[0].coverage).toBe(0.875);
  for (const row of saved) {
    if (row.status === 'invalid') continue;
    const p = row.digit!.probs;
    const sums = [p[0]+p[1]+p[2], p[3]+p[4]+p[5], p[6]+p[7]+p[8]];
    const winner = Math.max(...sums);
    expect(row.digit!.classPredicted).toBe(CLASSES[sums.indexOf(winner)]);
    expect(row.digit!.score).toBeCloseTo(100 * winner);
    if (row.fusion!.gap === 1) expect(row.fusion!.step).toBe('softVote');
  }
  expect(result.cascade.steps.map(row => row.step)).toEqual(['agreement', 'softVote', 'review']);
  expect(checks.footnotes.some(note => note.includes('bootstrap mean'))).toBe(true);
  vi.spyOn(console,'warn').mockImplementation(() => {});
  tables.find(t => t.id === 'overall')!.rows[0].macroF1 = 'mismatched estimate';
  expect(checkReport(result, tables, context).warnings.some(message => message.includes('mismatched estimate'))).toBe(true);
  result.matrices.final.raw[0][0]++;
  result.cascade.byStep[0].correct = result.metadata.n + 1;
  result.distributions.human.cold++;
  result.cascade.steps[0].count++;
  expect(checkReport(result, tables, context).warnings.length).toBeGreaterThanOrEqual(5);
});

it('writes a single 300 dpi physical size chunk', async () => {
  const data = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgQIA60e8WQAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));
  const file = printPng(data);
  const reader = new FileReader();
  const result = new Promise<ArrayBuffer>(resolve => { reader.onload = () => resolve(reader.result as ArrayBuffer); });
  reader.readAsArrayBuffer(file);
  const bytes = new Uint8Array(await result);
  const index = String.fromCharCode(...bytes).indexOf('pHYs');
  expect(index).toBeGreaterThan(0);
  expect(new DataView(bytes.buffer).getUint32(index + 4)).toBe(Math.round(300 / 0.0254));
});
