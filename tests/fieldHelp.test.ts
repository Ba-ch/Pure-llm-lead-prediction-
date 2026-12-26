import Papa from 'papaparse';
import { afterEach, expect, it, vi } from 'vitest';
import { FIELD_HELP, dataDictionary } from '../src/fieldHelp';
import { abcFromLogprobs, fuse, scoreDigit } from '../src/scoring';
import { exportResultsCsv, exportResultsJson, importResultsJson } from '../src/resultExport';
import type { RowResult } from '../src/types';
import { renderData } from '../src/ui/data';
import { renderErrors } from '../src/ui/errors';
import { renderResults } from '../src/ui/results';
import { renderScoring } from '../src/ui/scoring';
import { renderSettings } from '../src/ui/settings';
import { state } from '../src/ui/state';

vi.mock('chart.js', () => ({ Chart: class { static register() {} }, registerables: [] }));

const thresholds = { low: 33, high: 66 };
const digit = scoreDigit([{ token: '8', logprob: -1 }], thresholds);
const abc = abcFromLogprobs([{ token: 'B', logprob: -2 }]);
const row: RowResult = {
  id: '1', excerpt: 'Hello', textAnonymised: 'user: Hello', textOriginal: 'Hello',
  status: 'ok', label: 'cold', label2: 'warm', biasStatus: 'ok', biasClass: 'hot',
  digit, abc, fusion: fuse(digit, abc, 'highestClassRangeMass'),
  run: { provider: 'openai', model: 'test', thresholds, fusionRule: 'highestClassRangeMass',
    abcOrder: 'abc', N: 2, temperature: 0, max_tokens: 1, top_logprobs: 20, logprobs: true }
};
const invalid: RowResult = {
  id: '2', excerpt: '', textAnonymised: '', status: 'invalid', error: 'No digit',
  biasStatus: 'invalid', biasError: 'No digit'
};
const initial = { ...state };
afterEach(() => {
  Object.assign(state, initial);
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

function documented(name: string) {
  expect(FIELD_HELP[name]?.label, name).toBeTruthy();
  expect(FIELD_HELP[name]?.description, name).toBeTruthy();
}

it('documents every CSV and JSON field, including nested results and dictionary columns', () => {
  const rows = [row, invalid];
  for (const options of [undefined, { includeOriginal: false }, { includeOriginal: true }]) {
    const csv = Papa.parse(exportResultsCsv(rows, options), { header: true });
    expect(csv.meta.fields?.length).toBeGreaterThan(0);
    csv.meta.fields!.forEach(documented);
  }
  const json = exportResultsJson(rows, true);
  const payload = JSON.parse(json);
  function inspect(value: unknown): void {
    if (Array.isArray(value)) return value.forEach(inspect);
    if (value && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) {
        documented(key);
        inspect(child);
      }
    }
  }
  inspect(payload);
  expect(payload.dataDictionary).toEqual(dataDictionary());
  expect(dataDictionary().map(entry => entry.name)).toEqual(Object.keys(FIELD_HELP));
  expect(Object.keys(dataDictionary()[0])).toEqual(['name', 'label', 'description', 'range', 'example']);
  expect(importResultsJson(json)).toEqual(rows);
});

it('rebuilds older distributions and rejects malformed predictions before displaying them', () => {
  const legacy = {
    id: row.id, excerpt: row.excerpt, textAnonymised: row.textAnonymised,
    digit: { probs: digit.probs, classPredicted: 'hot' },
    abc: { pCold: 0, pWarm: 1, pHot: 0, classPredicted: 'warm' }, fusion: row.fusion
  };
  expect(importResultsJson(JSON.stringify([legacy]))[0]).toMatchObject({ status: 'ok', digit, abc });
  expect(() => importResultsJson(JSON.stringify([{ ...legacy, label: 'unknown' }]))).toThrow(/invalid/);
});

it('shows help on all result columns and selectively elsewhere', () => {
  vi.stubGlobal('localStorage', { getItem: () => null });
  vi.stubGlobal('sessionStorage', { getItem: () => null });
  state.results = [row, invalid];
  const host = document.createElement('div');
  document.body.append(host);
  for (const render of [renderSettings, renderData, renderScoring, renderErrors, renderResults]) {
    render(host);
    const explainedControls = ['top_logprobs', 'maxTokensParam', 'customPatterns', 'low', 'high', 'fusionRule', 'N', 'includeOriginal'];
    for (const control of host.querySelectorAll<HTMLElement>('input, select, textarea')) {
      const name = control.dataset.helpKey!;
      documented(name);
      const ids = control.getAttribute('aria-describedby')?.split(' ') ?? [];
      const hasTip = ids.some(id => document.getElementById(id)?.getAttribute('role') === 'tooltip');
      expect(hasTip, control.id).toBe(explainedControls.includes(name));
    }
    expect(host.querySelector('.digit-bars .help-icon, .cm-table .help-icon, summary .help-icon')).toBeNull();
    for (const name of ['id', 'excerpt', 'status', 'label', 'label2', 'classCounts', 'importResults', 'topDigit']) {
      expect(host.querySelector(`:not(th) > [data-field="${name}"]`)).toBeNull();
    }
    for (const icon of host.querySelectorAll<HTMLButtonElement>('.help-icon')) {
      const name = icon.dataset.field!;
      documented(name);
      expect(icon.textContent).toBe('i');
      const tip = document.getElementById(icon.getAttribute('aria-describedby')!);
      expect(tip?.getAttribute('role')).toBe('tooltip');
      expect(tip?.textContent).toContain(FIELD_HELP[name].description);
    }
  }
  const columns = host.querySelectorAll('#r-table th');
  expect(columns).toHaveLength(20);
  for (const column of host.querySelectorAll('#r-table th, #r-eval .table-wrap th')) {
    expect(column.querySelectorAll('.help-icon')).toHaveLength(1);
    expect(column.getAttribute('scope')).toBe('col');
  }
  for (const name of ['auc', 'interval', 'confusionMatrix', 'kappaQuadratic', 'digit.classRangeMass', 'abc.classRangeMass']) {
    expect(host.querySelectorAll(`[data-field="${name}"]`)).toHaveLength(1);
  }
  const button = host.querySelector<HTMLButtonElement>('[data-field="margin"]')!;
  const tip = document.getElementById(button.getAttribute('aria-describedby')!)!;
  button.focus();
  expect(tip.hidden).toBe(false);
  button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(tip.hidden).toBe(true);
});
