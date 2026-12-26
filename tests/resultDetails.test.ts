import Papa from 'papaparse';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { __setFakeDbForTests } from '../src/cache';
import { downloadBlob } from '../src/csv';
import { exportResultsCsv, exportResultsJson } from '../src/resultExport';
import type { RowResult } from '../src/types';
import { renderResults } from '../src/ui/results';
import { renderScoring } from '../src/ui/scoring';
import { state } from '../src/ui/state';

vi.mock('chart.js', () => ({
  Chart: class { static register() {} },
  registerables: []
}));

vi.mock('../src/csv', async importOriginal => ({
  ...await importOriginal<typeof import('../src/csv')>(),
  downloadBlob: vi.fn()
}));

const scoredText = 'bot : What can I help with?\nuser : Please send a quote to [EMAIL].\nI need "two", please.';
const originalText = 'Bot: What can I help with?\nUser: Please send a quote to lead@example.test.\nI need "two", please.';

function readCsv(text: string): Record<string, string>[] {
  return Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: true }).data;
}

describe('detailed scoring results', () => {
  const initialState = { ...state };

  afterEach(() => {
    Object.assign(state, initialState);
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it('exports the scored and original transcripts with the calculation from a scoring run', async () => {
    const cache = new Map<string, unknown>();
    __setFakeDbForTests({
      get: async key => cache.get(key),
      put: async (key, result) => { cache.set(key, result); },
      clear: async () => { cache.clear(); }
    });
    const completion = (tokens: string[]) => new Response(JSON.stringify({
      choices: [{ message: { content: tokens[0] }, logprobs: { content: [{
        token: tokens[0], top_logprobs: tokens.map((token, index) => ({ token, logprob: -index - 1 }))
      }] } }]
    }));
    const fetch = vi.fn()
      .mockResolvedValueOnce(completion(['5', '0', '1', '2', '3', '4', '6', '7', '8', '9']))
      .mockResolvedValueOnce(completion(['B', 'A', 'C', '0', '1', '2', '3', '4', '5', '6']));
    vi.stubGlobal('fetch', fetch);
    state.rows = [{ id: '1', rawText: originalText, anonymised: scoredText, label: 'warm' }];
    state.connection = { ...state.connection, settings: { ...state.connection.settings, baseUrl: 'https://model.example.test/v1', model: 'test-model' } };
    state.thresholds = { low: 30, high: 70 };
    const host = document.createElement('div');
    renderScoring(host);
    host.querySelector<HTMLButtonElement>('#s-run')!.click();
    await vi.waitFor(() => expect(state.results[0]?.fusion).toBeDefined());

    const download = host.querySelector<HTMLButtonElement>('#s-export-csv')!;
    download.click();
    const first = readCsv(vi.mocked(downloadBlob).mock.calls[0][1])[0];
    expect(first).toMatchObject({
      model: 'test-model', threshold_low: '30', threshold_high: '70', fusion_rule: 'digit', abc_order: 'abc',
      label: 'warm', top_digit: '5', conversation_as_scored: scoredText
    });
    expect(Number(first.p_digit_5)).toBeGreaterThan(0.5);
    expect(Number(first.p_warm)).toBeGreaterThan(0.5);
    expect(first).not.toHaveProperty('conversation_original');

    host.querySelector<HTMLInputElement>('#s-include-original')!.checked = true;
    download.click();
    const second = readCsv(vi.mocked(downloadBlob).mock.calls[1][1])[0];
    expect(second.conversation_original).toBe(originalText);
    expect(JSON.parse(exportResultsJson(state.results, false))[0]).not.toHaveProperty('textOriginal');
    expect(JSON.parse(exportResultsJson(state.results, true))[0].textOriginal).toBe(originalText);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('preserves older JSON rows and treats spreadsheet formulas in original text as literal text', () => {
    const row: RowResult = { id: '1', excerpt: 'Old result', textAnonymised: scoredText, error: 'Unavailable' };
    expect(readCsv(exportResultsCsv([row], { includeOriginal: true }))[0]).toMatchObject({
      conversation_as_scored: scoredText, conversation_original: '', digit_expectation: '', error: 'Unavailable'
    });
    const textOriginal = '=1+1\nUser: Hello';
    const newerRow = { ...row, textOriginal };
    expect(readCsv(exportResultsCsv([newerRow], { includeOriginal: true }))[0].conversation_original).toBe(`'${textOriginal}`);
    expect(JSON.parse(exportResultsJson([newerRow], true))[0].textOriginal).toBe(textOriginal);
  });

  it('opens the selected transcript from the Results table even for a failed row', () => {
    const row: RowResult = {
      id: '1', excerpt: 'Quote request', textAnonymised: scoredText, textOriginal: originalText,
      digit: { score: 60, expectation: 5.4, topDigit: 5, probs: Array(10).fill(0.1), classPredicted: 'warm', confidence: 0.5 },
      abc: { pCold: 0.1, pWarm: 0.8, pHot: 0.1, classPredicted: 'warm', confidence: 0.8 },
      fusion: { agree: true, gap: 0, finalClass: 'warm' }
    };
    state.results = [row, { id: '2', excerpt: 'Provider error', textAnonymised: 'user : <img src=x> Retry me', error: 'Unavailable' }];
    const host = document.createElement('div');
    renderResults(host);
    const dialog = host.querySelector<HTMLDialogElement>('#r-conversation')!;
    dialog.showModal = vi.fn();
    const buttons = host.querySelectorAll<HTMLButtonElement>('[data-conversation]');
    const original = dialog.querySelector<HTMLDetailsElement>('#r-conversation-original')!;

    buttons[0].click();
    expect(dialog.showModal).toHaveBeenCalledTimes(1);
    expect(Array.from(dialog.querySelectorAll('li strong'), element => element.textContent)).toEqual(['Bot', 'User']);
    expect(dialog.querySelector('li:last-child p')?.textContent).toBe('Please send a quote to [EMAIL].\nI need "two", please.');
    expect(original.hidden).toBe(false);
    expect(original.querySelector('pre')?.textContent).toBe(originalText);

    buttons[1].click();
    expect(dialog.querySelector('h3')?.textContent).toBe('Conversation for row 2');
    expect(dialog.querySelector('li p')?.textContent).toBe('<img src=x> Retry me');
    expect(dialog.querySelector('img')).toBeNull();
    expect(original.hidden).toBe(true);
  });
});
