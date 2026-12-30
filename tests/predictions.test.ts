import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';
import { DEFAULT_SYNONYMS } from '../src/parse';
import { exportResultsCsv, exportResultsJson } from '../src/resultExport';
import { abcFromProbabilities, scoreFromDigits } from '../src/scoring';
import { fuseCascade } from '../src/fusion';
import { renderData } from '../src/ui/data';
import { renderErrors } from '../src/ui/errors';
import { renderResults } from '../src/ui/results';
import { refreshScoringRows, renderScoring } from '../src/ui/scoring';
import { state } from '../src/ui/state';

const initial = { ...state };
const data = document.createElement('div');
const report = document.createElement('div');
const scoring = document.createElement('div');
const open = vi.fn(() => renderResults(report));
const input = (id: string) => data.querySelector<HTMLInputElement>('#d-' + id)!;
const digit = scoreFromDigits([0,0,0,0,0,0,0,0,1]);
const abc = abcFromProbabilities(0,0,1);
const saved = { id: '101', status: 'ok', digit, abc, label: 'hot', fusion: fuseCascade(digit, abc),
  excerpt: 'Hi', textAnonymised: 'user: Hi' } as const;

async function load(name: string, content: string | ArrayBuffer) {
  const file = { name, text: async () => content, arrayBuffer: async () => content };
  const element = input('file');
  Object.defineProperty(element, 'files', { configurable: true, value: [file] });
  await element.onchange!.call(element, new Event('change'));
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn());
  open.mockClear();
  // Radio buttons only dispatch change events while connected to the document.
  document.body.append(data);
  renderData(data, open);
});

afterEach(() => {
  data.remove();
  expect(fetch).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
  Object.assign(state, initial);
  report.replaceChildren();
});

it('opens a single LLM label column without scoring, inventing evidence or evaluating it against itself', async () => {
  state.results = [saved];
  renderScoring(scoring);
  await load('decisions.csv', 'id,label\n001,Cold\n002,B\n003,chaud\n004,review\n005,');
  input('offline').click();
  expect(input('col-prediction').value).toBe('label');
  expect(input('col-label').value).toBe('');
  expect(input('col-text').value).toBe('');
  expect(input('anon').hidden).toBe(true);
  input('load').click();
  expect(open).toHaveBeenCalledOnce();
  expect(state.predictions?.rows.map(row => row.prediction)).toEqual(['cold','warm','hot','review',null]);
  expect(state.rows).toEqual([]);
  expect(state.results).toEqual([]);
  expect(report.querySelector('.article-totals')?.textContent).toContain('Coverage60.0%');
  expect(report.querySelectorAll('#r-table tbody tr')).toHaveLength(5);
  expect(report.querySelector('#r-table tbody td')?.textContent).toBe('001');
  expect(report.querySelector('#r-weights, [data-table=overall]')).toBeNull();
  expect(report.textContent).not.toMatch(/Method 1|Method 2|AUC|Macro-F1/);
  renderErrors(report);
  expect(report.textContent).toContain('separate human label');
  refreshScoringRows(scoring);
  expect(scoring.querySelector<HTMLButtonElement>('#s-run')?.disabled).toBe(true);
  expect(scoring.querySelector('#s-sample-body')?.textContent).toBe('');
});

it('evaluates saved decisions only on pairs, keeps missing rows, and shows the true mismatches in Errors', async () => {
  input('offline').click();
  await load('decisions.csv', [
    'id,conversation,llm_label,human_label', '1,first,C,hot', '2,<img src=x>,cold,warm', '3,third,review,cold',
    '4,fourth,warm,', '5,fifth,,warm', '6,sixth,0,0'
  ].join('\n'));
  input('load').click();
  expect(report.querySelector('[data-table=overall] h3')?.textContent).toContain('3 of 6');
  expect(report.querySelector('[data-table=overall] tbody tr:nth-child(2) td:nth-child(2)')?.textContent).toBe('0.667');
  expect(report.querySelector('[data-table=matrix] tbody tr:nth-child(2) td:nth-child(2)')?.textContent).toBe('1');
  expect(report.querySelectorAll('[data-table=per-class] tbody tr')).toHaveLength(3);
  expect(report.querySelector('img')).toBeNull();
  renderErrors(report);
  expect(report.textContent).toContain('Mismatches on 1 of 3');
  expect(report.querySelectorAll('#e-table tbody tr')).toHaveLength(1);
  expect(report.querySelector('#e-table tbody td')?.textContent).toBe('2');
  expect(report.querySelector('img')).toBeNull();
});

it('validates the mapping before switching tabs, honors limits, and keeps live scoring independent', async () => {
  input('offline').click();
  await load('custom.jsonl', '{"messages":[{"role":"user","content":"Hi"}],"out":"Interested","label":2}\n{"out":"Other"}');
  // Clear the suggested "label" column to exercise the missing-selection error.
  input('col-prediction').value = '';
  input('load').click();
  expect(input('syn-error').textContent).toContain('LLM predictions');
  input('col-prediction').value = 'out';
  input('col-label').value = 'out';
  input('load').click();
  expect(input('syn-error').textContent).toContain('separate human label');
  input('col-label').value = 'label';
  input('load').click();
  expect(input('syn-error').textContent).toContain('row 1 “Interested”');
  expect(open).not.toHaveBeenCalled();
  input('syn-hot').value += ', Interested';
  input('limit').value = '1';
  input('load').click();
  expect(state.predictions?.rows).toEqual([{ id: '1', prediction: 'hot', label: 'hot', text: 'user : Hi' }]);
  input('score').click();
  expect(input('syn-hot').value).toBe(DEFAULT_SYNONYMS.hot.join(', '));
  input('load').click();
  expect(state.rows[0]).toMatchObject({ label: 'hot', anonymised: 'user : Hi' });
  expect(open).toHaveBeenCalledOnce();
  renderScoring(scoring);
  expect(scoring.querySelector<HTMLButtonElement>('#s-run')?.disabled).toBe(false);
});

it('handles Excel predictions, pagination, and filtering without a transcript or reference', async () => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(
    Array.from({ length: 26 }, (_, i) => ({ prediction: i % 3 }))
  ));
  input('offline').click();
  await load('saved.xlsx', XLSX.write(book, { bookType: 'xlsx', type: 'array' }));
  input('load').click();
  expect(report.querySelectorAll('#r-table tbody tr')).toHaveLength(25);
  report.querySelector<HTMLButtonElement>('#r-next')!.click();
  expect(report.querySelector('#r-table tbody td')?.textContent).toBe('26');
  const filter = report.querySelector<HTMLSelectElement>('#r-prediction')!;
  filter.value = 'hot';
  filter.dispatchEvent(new Event('change'));
  expect(report.querySelectorAll('#r-table tbody tr')).toHaveLength(8);
  expect(report.querySelector('#r-page')?.textContent).toBe('Page 1 of 1');
});

it('reads recorded final classes from the app CSV and restores full scoring exports from Data', async () => {
  const failed = { id: '102', status: 'error', textAnonymised: '', excerpt: '', fusion: fuseCascade(undefined, undefined) } as const;
  input('offline').click();
  await load('saved.csv', exportResultsCsv([saved, failed]));
  input('load').click();
  expect(state.predictions?.rows.map(row => row.prediction)).toEqual(['hot', null]);
  expect(input('col-label').value).toBe('label');
  await load('saved.json', exportResultsJson([saved], false));
  expect(input('json-hint').hidden).toBe(false);
  input('load').click();
  expect(state.predictions).toBeUndefined();
  expect(state.results[0].digit).toEqual(digit);
  expect(report.querySelector('#r-weights')).not.toBeNull();
  expect(report.querySelector('[data-table=overall]')?.textContent).toContain('Method 1');
  await load('bad.json', '{}');
  expect(input('errors').textContent).toContain('File read error');
  expect(state.results[0].digit).toEqual(digit);
});
