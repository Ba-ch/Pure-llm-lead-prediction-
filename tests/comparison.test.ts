import { describe, expect, it, vi } from 'vitest';
import { parseComparisonCsv } from '../src/comparisonCsv';
import { comparisonCsv, comparisonManuscript, comparisonReport } from '../src/comparisonReport';
import { compareRuns } from '../src/modelComparison';
import { FIELD_HELP } from '../src/fieldHelp';
import { exportResultsCsv } from '../src/resultExport';
import { renderComparison } from '../src/ui/comparison';
import { TABS } from '../src/ui/tabs';
import { scoreDigit, abcFromLogprobs } from '../src/scoring';
import { fuseCascade } from '../src/fusion';
import type { RowResult } from '../src/types';

const header = 'id,label,final_class,status,excerpt\n';
const a = header + '1,cold,cold,ok,A\n2,warm,warm,ok,B\n3,hot,hot,ok,C\n4,warm,warm,ok,D\n5,hot,review,ok,E\n6,,cold,ok,F\n7,cold,review,invalid_output,G\n8,hot,hot,ok,H';
const b = header + '7,cold,hot,ok,G\n6,,cold,ok,F\n5,hot,hot,ok,E\n4,warm,review,ok,D\n3,hot,cold,ok,C\n2,warm,warm,ok,B\n1,cold,cold,ok,A';
const parse = (csv: string, name = 'run') => parseComparisonCsv(name + '.csv', csv);
const comparison = () => compareRuns([parse(a, 'alpha'), parse(b, 'beta')]);

describe('scoring CSVs for the paper', () => {
  it('reads the actual summary and detailed exports without replaying votes or leaking transcripts', () => {
    const digit = scoreDigit([{ token: '1', logprob: 0 }])!;
    const abc = abcFromLogprobs([{ token: 'B', logprob: 0 }]);
    const row: RowResult = {
      id: '001', label: 'warm', digit, abc, status: 'ok', fusionWeightOverride: 0.2,
      fusion: fuseCascade(digit, abc, { w: 0.2 }),
      excerpt: 'private excerpt', textAnonymised: 'bot: Hi, "Hello"\nuser: Private message', textOriginal: 'private original',
      run: { model: 'model-1', provider: 'openai', abcOrder: 'abc', fusionParams: { w: 0.5 },
        digitPromptHash: 'abc123', abcPromptHash: 'def456', N: 0, temperature: 0, max_tokens: 1, logprobs: true, top_logprobs: 20 }
    };
    const summary = parse('\uFEFF' + exportResultsCsv([row]));
    const detailed = parse(exportResultsCsv([row], { includeOriginal: true }));
    expect(summary.model).toBe('model-1');
    expect(detailed).toMatchObject({ model: 'model-1', w: 0.2, provider: 'openai', digitPromptHash: 'abc123' });
    expect(detailed.rows.get('001')?.conversation).toBe(row.textAnonymised);
    const result = compareRuns([summary, detailed]);
    expect(result.counts).toMatchObject({ compared: 1, partialText: 1 });
    expect(result.results[0].methods.map(m => m.accuracy)).toEqual([0, 1]);
    expect(result.results[0].shared.accuracy.point).toBe(1);
    expect(result.results[0].shared.weightedKappa.point).toBeNull();
    expect(JSON.stringify(comparisonReport(result))).not.toMatch(/private/i);
  });

  it('rejects duplicate IDs, malformed files, mixed runs and unsupported classes', () => {
    expect(() => parse('name,label,description\nx,y,z')).toThrow(/conversation results/);
    expect(() => parse(header + '1,hot,hot,ok,A\n1,cold,cold,ok,B')).toThrow(/Duplicate/);
    expect(() => parse(header + '1,hot,unknown,ok,A')).toThrow(/final_class/);
    expect(() => parse(header + '1,frozen,hot,ok,A')).toThrow(/label/);
    expect(() => parse(header + '1,hot')).toThrow(/Column count/);
    expect(() => parse('id,model,final_class\n1,A,cold\n2,B,cold')).toThrow(/Mixed model/);
    expect(() => compareRuns([parse(a)])).toThrow(/two/);
  });

  it('separates coverage and per-run scores from the intersection, aligning by ID across different sort orders', () => {
    const result = comparison();
    expect(result.counts).toMatchObject({ uniqueIds: 8, matched: 7, unmatched: 1, compared: 3, unlabeled: 1, notClassified: 3 });
    const [first, second] = result.results;
    expect(first).toMatchObject({ submitted: 8, reviews: 1, classified: 6, excluded: 1, coverage: 6/8, validCoverage: 6/7,
      matchedCoverage: 5/7, standalone: { n: 5, accuracy: 1 } });
    expect(first.shared.macroF1.point).toBe(1);
    expect(second.shared.macroF1.point).toBeCloseTo(5/9);
    expect(second.shared.accuracy.point).toBeCloseTo(2/3);
    expect(second.shared.weightedKappa.point).toBeCloseTo(0);
    expect(second.matrix.raw).toEqual([[1,0,0],[0,1,0],[1,0,0]]);
    expect(second.classes[2]).toMatchObject({ label: 'hot', f1: 0, support: 1 });
    expect(result.comparisons[0].differences.accuracy.point).toBeCloseTo(1/3);
    expect(result.comparisons[0].modelAgreement).toBe(3/4);
    expect(result.warnings.join(' ')).toMatch(/Small shared sample/);
  });

  it('uses identical resampled IDs and a single shared subset for all pairs', () => {
    const reversed = header + b.trim().split('\n').slice(1).reverse().join('\n');
    const result = compareRuns([parse(a), parse(b), parse(reversed)]);
    expect(result.comparisons).toHaveLength(3);
    expect(result.comparisons.every(pair => pair.differences.n === 3)).toBe(true);
    expect(result.comparisons[2].differences.accuracy).toEqual({ point: 0, lo: 0, hi: 0, excludesZero: false });
    expect(result.comparisons[0].differences).toEqual(comparison().comparisons[0].differences);
  });

  it('skips mismatches and reports an empty comparison without inventing scores', () => {
    const result = compareRuns([parse(a), parse(header + '1,cold,cold,ok,Z\n2,hot,hot,ok,B')]);
    expect(result.counts).toMatchObject({ textConflict: 1, labelConflict: 1, compared: 0 });
    expect(result.results[0].shared.accuracy.point).toBeNull();
    expect(comparisonReport(result).tables.some(t => t.id === 'performance')).toBe(false);
    const unlabeled = compareRuns([parse('id,final_class\n1,cold'), parse('id,final_class\n1,hot')]);
    expect(unlabeled.comparisons[0].modelAgreement).toBe(0);
    expect(unlabeled.warnings.join(' ')).toMatch(/human label/);
  });

  it('documents all columns, includes reproducibility settings and escapes uploaded names', () => {
    const report = comparisonReport(compareRuns([parse(a, '=bad|file'), parse(b)]));
    for (const t of report.tables) for (const key of t.columns) expect(FIELD_HELP[key], key).toBeDefined();
    const md = comparisonManuscript(report, 'md');
    expect(md).toContain('1000 bootstrap resamples with seed 42');
    expect(md).toContain('=bad\\|file');
    expect(comparisonManuscript(report, 'tex')).toContain('\\begin{tabular}');
    expect(comparisonCsv(report, report.tables.find(t => t.id === 'sources')!)).toContain("'=bad|file.csv");
  });

  it('accepts multiple files, lets users rename runs and updates matrix views without model calls', async () => {
    expect(TABS.some(t => t.id === 'comparison')).toBe(true);
    const host = document.createElement('div');
    renderComparison(host);
    const input = host.querySelector<HTMLInputElement>('#c-files')!;
    const compare = host.querySelector<HTMLButtonElement>('#c-compare')!;
    const uploads = [a, b, 'bad'].map((csv, i) => ({ name: i + '.csv', text: async () => csv }));
    Object.defineProperty(input, 'files', { value: uploads });
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(compare.disabled).toBe(false));
    expect(host.querySelector('#c-files-errors')?.textContent).toContain('2.csv');
    const name = host.querySelector<HTMLInputElement>('#c-name-0')!;
    name.value = 'Custom <img src=x>';
    name.dispatchEvent(new Event('input'));
    compare.click();
    expect(host.querySelector('#c-report')?.textContent).toContain('Custom <img src=x>');
    expect(host.querySelector('img')).toBeNull();
    expect(host.querySelectorAll('[data-table="pairs"] tbody tr')).toHaveLength(3);
    expect(host.querySelector<HTMLElement>('#c-visuals')?.hidden).toBe(false);
    expect(host.querySelector<HTMLElement>('#c-tables')?.hidden).toBe(true);
    expect(host.querySelectorAll('.comparison-figures svg')).toHaveLength(3);
    expect(host.querySelector('[data-figure="comparison-coverage"] svg')?.getAttribute('aria-label')).toBe('Coverage by run');
    expect(host.querySelector('[data-figure="comparison-class-f1"] button')?.getAttribute('aria-label')).toBe('Download F1 by human label SVG');
    expect(host.querySelectorAll('.comparison-matrices svg')).toHaveLength(2);
    host.querySelector<HTMLButtonElement>('[aria-label="Row-normalized"]')!.click();
    expect(host.querySelectorAll('[data-figure="matrix-final-normalized"]')).toHaveLength(2);
    expect(host.querySelector('[data-matrix="normalized"]')?.hasAttribute('hidden')).toBe(false);
    host.querySelector<HTMLButtonElement>('button[aria-label="Tables"]')!.click();
    expect(host.querySelector<HTMLElement>('#c-visuals')?.hidden).toBe(true);
    expect(host.querySelector<HTMLElement>('#c-tables')?.hidden).toBe(false);
    host.querySelector<HTMLButtonElement>('[data-matrix="normalized"] [data-normalize]')!.click();
    expect(host.querySelector('[data-matrix="raw"]')?.hasAttribute('hidden')).toBe(false);
    expect(host.querySelectorAll('[data-figure="matrix-final-raw"]')).toHaveLength(2);
    host.querySelector<HTMLButtonElement>('#c-runs button')!.click();
    expect(compare.disabled).toBe(true);
    expect(host.querySelector('#c-report')?.childElementCount).toBe(0);
  });
});
