import Papa from 'papaparse';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { __setFakeDbForTests } from '../src/cache';
import { DEFAULT_FUSION_PARAMS } from '../src/fusion';
import { scoreDigit, abcFromLogprobs } from '../src/scoring';
import { positionBias, samplePositions } from '../src/positionBias';
import { downloadBlob } from '../src/csv';
import { exportResultsCsv, exportResultsJson, importResultsJson } from '../src/resultExport';
import type { RowResult } from '../src/types';
import { renderResults } from '../src/ui/results';
import { refreshScoringRows, renderScoring } from '../src/ui/scoring';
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
      model: 'fixture-snapshot',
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
    const host = document.createElement('div');
    renderScoring(host);
    host.querySelector<HTMLButtonElement>('#s-run')!.click();
    await vi.waitFor(() => expect(state.results[0]?.fusion).toBeDefined());

    const download = host.querySelector<HTMLButtonElement>('#s-export-csv')!;
    download.click();
    const first = readCsv(vi.mocked(downloadBlob).mock.calls[0][1])[0];
    expect(first).toMatchObject({
      model: 'test-model', w: String(DEFAULT_FUSION_PARAMS.w), abc_order: 'abc',
      label: 'warm', top_digit: '5', conversation_as_scored: scoredText
    });
    expect(first.step).toBe(state.results[0].fusion?.step);
    expect(first.digitPromptHash).toMatch(/^[a-f0-9]{64}$/);
    expect(first.abcPromptHash).toMatch(/^[a-f0-9]{64}$/);
    expect(first.biasSeed).toBe('42');
    expect(first.digitModelVersion).toBe('fixture-snapshot');
    expect(first.abcModelVersion).toBe('fixture-snapshot');
    expect(first).not.toHaveProperty('fusion_rule');
    expect(state.results[0].run?.fusionParams).toEqual(DEFAULT_FUSION_PARAMS);
    expect(host.querySelector('#s-fusion')).toBeNull();
    const rules = [
      'Return exactly one ASCII digit from 1 to 9.\nDo not include spaces, punctuation, words or an explanation.',
      'Return exactly one uppercase letter from A, B or C with no spaces or other text.'
    ];
    for (const [i, rule] of rules.entries()) {
      const requestBody = JSON.parse(fetch.mock.calls[i][1].body);
      expect(requestBody.messages[0].content.endsWith(rule)).toBe(true);
      expect(requestBody.messages[1].content).toBe(`<conversation>\n${scoredText}\n</conversation>\n\n${rule}`);
      expect(requestBody).not.toHaveProperty('response_format');
    }
    expect(host.querySelectorAll('.digit-bar')).toHaveLength(9);
    expect(first).not.toHaveProperty('p_digit_0');
    expect(Object.keys(first).filter(k => k.startsWith('p_digit_'))).toEqual(
      ['p_digit_1','p_digit_2','p_digit_3','p_digit_4','p_digit_5','p_digit_6','p_digit_7','p_digit_8','p_digit_9']
    );
    expect(Number(first.p_digit_5)).toBeGreaterThan(0.5);
    expect(Number(first.p_warm)).toBeGreaterThan(0.5);
    expect(first).not.toHaveProperty('conversation_original');

    host.querySelector<HTMLInputElement>('#s-include-original')!.checked = true;
    download.click();
    expect(vi.mocked(downloadBlob).mock.calls[1][0]).toBe('data-dictionary.csv');
    expect(readCsv(vi.mocked(downloadBlob).mock.calls[1][1]).map(row => row.name)).toContain('class_prob_cold');
    const second = readCsv(vi.mocked(downloadBlob).mock.calls[2][1])[0];
    expect(second.conversation_original).toBe(originalText);
    expect(JSON.parse(exportResultsJson(state.results, false)).results[0]).not.toHaveProperty('textOriginal');
    expect(JSON.parse(exportResultsJson(state.results, true)).results[0].textOriginal).toBe(originalText);
    expect(fetch).toHaveBeenCalledTimes(2);

    // The cached digit probabilities must go through the same calculation.
    expect(host.querySelector('#s-low')).toBeNull();
    const firstScore = state.results[0].digit;
    state.results = [];
    host.querySelector<HTMLButtonElement>('#s-run')!.click();
    await vi.waitFor(() => expect(state.results[0]?.digit).toEqual(firstScore));
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(host.querySelector('#s-status')?.textContent).toContain('0 API calls');
  });

  it('reopens a Scoring JSON export in a fresh session without model calls or the source dataset', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const digit = scoreDigit([{ token: '8', logprob: 0 }])!;
    const abc = abcFromLogprobs([{ token: 'C', logprob: 0 }]);
    state.results = [{
      id: '42', status: 'ok', label: 'warm', digit, abc,
      excerpt: 'Quote request', textAnonymised: scoredText, textOriginal: originalText
    }];
    const host = document.createElement('div');
    renderScoring(host);
    host.querySelector<HTMLButtonElement>('#s-export')!.click();
    const [name, json, type] = vi.mocked(downloadBlob).mock.calls[0];
    expect(name).toBe('results.json');
    expect(type).toBe('application/json');
    expect(json).not.toContain('lead@example.test');

    state.rows = [];
    state.results = [];
    state.resultSets = [];
    renderScoring(host);
    const input = host.querySelector<HTMLInputElement>('#s-import')!;
    Object.defineProperty(input, 'files', { value: [{ name, text: async () => json }] });
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(state.results).toHaveLength(1));
    expect(state.results[0]).toMatchObject({
      id: '42', status: 'ok', label: 'warm', digit, abc,
      textAnonymised: scoredText, fusion: { finalClass: 'hot' }
    });
    expect(host.querySelector('#s-sample [data-id]')?.textContent).toBe('42');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('shows both original prompts, reverses edited signals and caches the methods independently', async () => {
    const cache = new Map<string, unknown>();
    __setFakeDbForTests({
      get: async key => cache.get(key),
      put: async (key, value) => { cache.set(key, value); },
      clear: async () => cache.clear()
    });
    const sent: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, request: RequestInit) => {
      const prompt: string = JSON.parse(String(request.body)).messages[0].content;
      sent.push(prompt);
      const token = prompt.includes('ASCII') ? '2' : 'B';
      const top_logprobs = Array.from({ length: 10 }, (_, i) => ({ token: i ? 'other' + i : token, logprob: -i }));
      return new Response(JSON.stringify({
        choices: [{ message: { content: token }, logprobs: { content: [{ token, top_logprobs }] } }]
      }));
    }));
    state.connection = { ...state.connection, settings: { ...state.connection.settings,
      concurrency: 1, baseUrl: 'https://model.example.test/v1', model: 'test-model' } };
    state.rows = [{ id: '1', rawText: originalText, anonymised: scoredText }];
    const host = document.createElement('div');
    renderScoring(host);
    const digit = host.querySelector<HTMLTextAreaElement>('#s-custom')!;
    const abc = host.querySelector<HTMLTextAreaElement>('#s-custom-abc')!;
    const originalDigit = digit.value, originalAbc = abc.value;
    for (const editor of [digit, abc]) {
      expect(editor.lang).toBe('en');
      expect(editor.value).toContain('Infer the domain');
      expect(editor.value).toContain('Track motivation');
      expect(editor.value).toContain('each user turn');
      expect(editor.value).toContain('infer roles from the whole exchange');
      expect(editor.value).toContain('Never count a sales pitch');
    }
    expect(originalAbc).toContain('C = hot');
    const run = host.querySelector<HTMLButtonElement>('#s-run')!;
    const start = async () => {
      run.click();
      await vi.waitFor(() => expect(run.disabled).toBe(false));
      expect(state.results[0]?.status).toBe('ok');
    };
    host.querySelector<HTMLInputElement>('#s-bias-n')!.value = '1';
    digit.value += '\nCustom signal';
    abc.value = abc.value.replace('C = hot.', 'C = hot. Confirmed booking.');
    await start();
    expect(sent[0]).toMatch(/Custom signal[^]*ASCII/);
    expect(sent[0].match(/ASCII/g)).toHaveLength(1);
    expect(sent[1]).toContain('C = hot. Confirmed booking.');
    expect(sent[2]).toMatch(/A = hot\. Confirmed booking\.[^]*B = warm[^]*C = cold/);
    const edited = state.results[0].run!;
    host.querySelector<HTMLButtonElement>('#s-custom-reset')!.click();
    expect(digit.value).toBe(originalDigit);
    expect(abc.value).toContain('Confirmed booking.');
    await start();
    expect(sent).toHaveLength(4);
    expect(state.results[0].run?.abcPromptHash).toBe(edited.abcPromptHash);
    expect(state.results[0].run?.digitPromptHash).not.toBe(edited.digitPromptHash);
    abc.value = 'Missing class descriptions';
    run.click();
    expect(host.querySelector('#s-status')?.textContent).toContain('A = cold');
    host.querySelector<HTMLButtonElement>('#s-custom-abc-reset')!.click();
    expect(abc.value).toBe(originalAbc);
    await start();
    expect(sent).toHaveLength(6);
    expect(state.results[0].run?.abcPromptHash).not.toBe(edited.abcPromptHash);
  });

  it('reweights the full current run locally and keeps filters, reports and exports in sync', ({ onTestFinished }) => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const rows = importResultsJson(JSON.stringify(['B', 'C', 'A'].map((token, i) => ({
      id: String(i), label: 'warm', digit: scoreDigit([{ token: '2', logprob: 0 }]),
      abc: abcFromLogprobs([{ token, logprob: 0 }]),
      run: { provider: 'openai', model: 'fixture', abcOrder: 'abc', fusionParams: { w: 0.7 } }
    }))));
    state.results = rows;
    const host = document.createElement('div');
    document.body.append(host);
    onTestFinished(() => host.remove());
    renderResults(host);
    const input = (id: string) => host.querySelector<HTMLInputElement>('#r-weight-' + id)!;
    const final = host.querySelector<HTMLSelectElement>('#r-final')!;
    final.value = 'warm';
    final.dispatchEvent(new Event('change', { bubbles: true }));
    expect(host.querySelector('#r-table tbody')?.childElementCount).toBe(0);
    expect(input('digit').value).toBe('0.7');
    host.querySelector<HTMLButtonElement>('#r-final-eval [aria-label="Row-normalized"]')!.click();
    input('slider').value = '0.4';
    input('slider').dispatchEvent(new Event('input'));
    expect(input('abc').value).toBe('0.6');
    input('abc').value = '0.8';
    input('abc').dispatchEvent(new Event('input'));
    expect(input('digit').value).toBe('0.2');
    expect(rows[0].fusion?.finalClass).toBe('cold');
    host.querySelector<HTMLButtonElement>('#r-apply-weights')!.click();
    expect(rows.map(r => r.fusion?.finalClass)).toEqual(['warm', 'review', 'cold']);
    expect(rows[0].fusion?.fusedMass).toBeCloseTo(0.8);
    expect(host.querySelector('#r-table tbody')?.childElementCount).toBe(1);
    expect(host.querySelector('#r-final-eval')?.textContent).toContain('w = 0.2');
    expect(host.querySelector('[data-matrix="normalized"]:not([hidden])')).not.toBeNull();
    expect(host.querySelector('#r-weight-status')?.textContent).toContain('1 final class changed');
    expect(readCsv(exportResultsCsv(rows))[0]).toMatchObject({ w: '0.2', final_class: 'warm', fusionValidated: 'false' });
    const imported = importResultsJson(exportResultsJson(rows, false));
    expect(imported[0].fusion).toEqual(rows[0].fusion);
    expect(imported[0].run?.fusionParams.w).toBe(0.7);
    expect(() => importResultsJson(JSON.stringify([{ ...rows[0], fusionWeightOverride: -1 }]))).toThrow();
    state.results = [{ status: 'error', id: 'legacy', excerpt: '', textAnonymised: '' }, ...imported];
    state.results[0].fusionWeightOverride = 0.2;
    renderResults(host);
    expect(input('digit').value).toBe('0.2');
    host.querySelector<HTMLButtonElement>('#r-reset-weights')!.click();
    expect(input('digit').value).toBe('0.7');
    expect(imported[0].fusion?.finalClass).toBe('cold');
    expect(imported[0].fusionWeightOverride).toBeUndefined();
    renderResults(host);
    expect(input('digit').value).toBe('0.7');
    expect(host.querySelector('#r-count')?.textContent).toContain('3 scored, 0 invalid, 1 errors');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('scores only the requested first rows and keeps the rest loaded for the next run', async () => {
    __setFakeDbForTests({ get: async () => undefined, put: async () => {}, clear: async () => {} });
    const fetch = vi.fn(async () => {
      const top_logprobs = [...'0123456789ABC'].map((token, i) => ({ token, logprob: -i }));
      return new Response(JSON.stringify({ choices: [{
        message: { content: '0' }, logprobs: { content: [{ token: '0', top_logprobs }] }
      }] }));
    });
    vi.stubGlobal('fetch', fetch);
    state.connection = { ...state.connection, settings: { ...state.connection.settings,
      baseUrl: 'https://model.example.test/v1', model: 'test-model' } };
    const host = document.createElement('div');
    renderScoring(host);
    state.rows = ['1', '2', '3'].map(id => ({ id, rawText: id, anonymised: id }));
    refreshScoringRows(host);
    const limit = host.querySelector<HTMLInputElement>('#s-row-limit')!;
    const sample = host.querySelector<HTMLInputElement>('#s-bias-n')!;
    const run = host.querySelector<HTMLButtonElement>('#s-run')!;
    expect(limit.max).toBe('3');
    for (const invalid of ['0', '-1', '1.5', '4']) {
      limit.value = invalid;
      run.click();
      expect(host.querySelector('#s-status')?.textContent).toContain('1 to 3');
    }
    limit.value = '2';
    limit.dispatchEvent(new Event('input'));
    expect(host.querySelector('#s-row-hint')?.textContent).toContain('first 2 of 3');
    sample.value = '3';
    run.click();
    expect(host.querySelector('#s-status')?.textContent).toContain('0 to 2');
    expect(fetch).not.toHaveBeenCalled();
    sample.value = '1';
    run.click();
    await vi.waitFor(() => expect(state.results).toHaveLength(2));
    expect(state.results.map(row => row.id)).toEqual(['1', '2']);
    expect(positionBias(state.results).pairCount).toBe(1);
    expect(fetch).toHaveBeenCalledTimes(5);
    expect(state.rows).toHaveLength(3);
    expect(host.querySelector('#s-progress-txt')?.textContent).toBe('2 / 2');
    expect(readCsv(exportResultsCsv(state.results)).map(row => row.rowsToScore)).toEqual(['2', '2']);
    expect(JSON.parse(exportResultsJson(state.results, false)).results[0].run.rowsToScore).toBe(2);

    limit.value = '';
    sample.value = '0';
    run.click();
    await vi.waitFor(() => expect(state.results).toHaveLength(3));
    expect(fetch).toHaveBeenCalledTimes(11);
    expect(host.querySelector('#s-progress-txt')?.textContent).toBe('3 / 3');
  });

  it('continues after invalid conversations and compares only valid reversed pairs', async () => {
    __setFakeDbForTests({
      get: async () => undefined, put: async () => {}, clear: async () => {}
    });
    const responses = ['٠', '０', 'word', 'B', 'B', '3', 'X', '٧', 'C', 'A', '８', 'C', 'X'];
    const fetch = vi.fn(async () => {
      const token = responses.shift();
      const top_logprobs = Array.from({ length: 10 }, (_, i) => ({ token: i ? 'unused' + i : token, logprob: -i }));
      return new Response(JSON.stringify({
        choices: [{ message: { content: token }, logprobs: { content: [{ token, top_logprobs }] } }]
      }));
    });
    vi.stubGlobal('fetch', fetch);
    state.connection = { ...state.connection, settings: { ...state.connection.settings,
      concurrency: 1, baseUrl: 'https://model.example.test/v1', model: 'test-model' } };
    state.rows = ['1', '2', '3', '4'].map(id => ({ id, rawText: id, anonymised: id }));
    const host = document.createElement('div');
    renderScoring(host);
    host.querySelector<HTMLInputElement>('#s-bias-n')!.value = '4';
    host.querySelector<HTMLButtonElement>('#s-run')!.click();
    await vi.waitFor(() => expect(state.results).toHaveLength(4));
    expect(state.results.map(r => r.status)).toEqual(['invalid_output', 'invalid', 'ok', 'ok']);
    expect(state.results[0].abc?.classPredicted).toBe('warm');
    expect(host.querySelector('#s-status')?.textContent).toContain('6 API calls');
    expect(host.querySelector('#s-status')?.textContent).toContain('1 failed after retries');
    expect(host.querySelector('#s-status')?.textContent).toContain('2 scored, 2 invalid, 0 errors');
    expect(importResultsJson(exportResultsJson(state.results, false))[0]).toMatchObject({
      status: 'invalid_output', fusion: { step: 'missing', gap: null, finalClass: 'review' }
    });
    expect(state.results[0].error).toMatch(/invalid.*no digit/);
    expect(state.results[0].fusion).toMatchObject({ step: 'missing', finalClass: 'review' });
    expect(state.results[1].fusion).toMatchObject({ step: 'missing', gap: null, finalClass: 'review' });
    expect(state.results[1].error).toMatch(/invalid.*no letter A\/B\/C/);
    expect(state.results[2].digit?.topDigit).toBe(7);
    expect(state.results[3].digit?.topDigit).toBe(8);
    expect(state.results[2].biasClass).toBe('hot');
    expect(state.results[3].biasStatus).toBe('invalid');
    expect(positionBias(state.results)).toEqual({ sampleCount: 4, pairCount: 2, agreementRate: 1, kappaQuadratic: 1 });
    expect(readCsv(exportResultsCsv(state.results)).map(r => r.status)).toEqual(['invalid_output', 'invalid', 'ok', 'ok']);
    const requests = vi.mocked(globalThis.fetch).mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
    for (const body of requests) expect(body).toMatchObject({ temperature: 0, max_tokens: 1, logprobs: true, top_logprobs: 20 });
    expect(requests[8].messages[0].content).toMatch(/A = cold[^]*B = warm[^]*C = hot/);
    expect(requests[9].messages[0].content).toMatch(/A = hot[^]*B = warm[^]*C = cold/);
    expect(host.querySelector('#s-bias')?.textContent).toContain('100.0%');
  });

  it('samples exactly N distinct rows without replacement', () => {
    expect(samplePositions(8, 0).size).toBe(0);
    const sample = samplePositions(8, 3);
    expect(sample.size).toBe(3);
    expect([...sample].every(i => i >= 0 && i < 8)).toBe(true);
    expect(() => samplePositions(8, 9)).toThrow();
  });

  it('preserves older JSON rows and treats spreadsheet formulas in original text as literal text', () => {
    const row: RowResult = { status: 'error', id: '1', excerpt: 'Old result', textAnonymised: scoredText, error: 'Unavailable' };
    expect(readCsv(exportResultsCsv([row], { includeOriginal: true }))[0]).toMatchObject({
      conversation_as_scored: scoredText, conversation_original: '', top_digit: '', error: 'Unavailable'
    });
    const textOriginal = '=1+1\nUser: Hello';
    const newerRow = { ...row, textOriginal };
    expect(readCsv(exportResultsCsv([newerRow], { includeOriginal: true }))[0].conversation_original).toBe(`'${textOriginal}`);
    expect(JSON.parse(exportResultsJson([newerRow], true)).results[0].textOriginal).toBe(textOriginal);
  });

  it('paginates filtered results, opens the correct row and exports matches across pages', () => {
    const rows: RowResult[] = Array.from({ length: 28 }, (_, i) => ({
      id: String(i + 1), status: 'ok', excerpt: 'Preview',
      textAnonymised: 'user : ' + (i % 2 === 0 ? 'Request a QUOTE ' : 'Other ') + (i + 1),
      digit: { score: 50, topDigit: 4, probs: [0,0,0,0.5,0.5,0,0,0,0],
        classPredicted: 'warm', classRangeMass: 1, classProbs: { cold: 0, warm: 1, hot: 0 } },
      abc: { pCold: 0, pWarm: 0, pHot: 1, classPredicted: 'hot', classRangeMass: 1 },
      fusion: { agree: false, gap: 1, finalClass: 'warm', step: 'softVote', fusedMass: 0.5 }
    }));
    rows.push({ id: '29', status: 'invalid', excerpt: '', textAnonymised: 'user : missing', error: 'No digit', biasStatus: 'invalid' });
    state.results = rows;
    const host = document.createElement('div');
    renderResults(host);
    const button = (id: string) => host.querySelector<HTMLButtonElement>('#r-' + id)!;
    const change = (id: string, value: string) => {
      const control = host.querySelector<HTMLInputElement | HTMLSelectElement>('#r-' + id)!;
      control.value = value;
      control.dispatchEvent(new Event(control instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
    };
    const ids = () => Array.from(host.querySelectorAll('#r-table tbody td:first-child'), cell => cell.textContent);
    expect(ids()).toHaveLength(25);
    expect(button('prev').disabled).toBe(true);
    expect(host.querySelector('#r-table [data-field="biasClass"]')).not.toBeNull();
    button('last').click();
    expect(ids()).toEqual(['26', '27', '28', '29']);
    expect(button('next').disabled).toBe(true);
    change('size', '10');
    expect(ids()[0]).toBe('1');
    change('status', 'ok');
    change('digit', 'warm');
    change('abc', 'hot');
    change('final', 'warm');
    change('agree', 'no');
    change('label', 'none');
    change('min', '50');
    change('max', '50');
    change('search', 'quote');
    expect(ids()).toHaveLength(10);
    button('next').click();
    const toggle = button('toggle-filters');
    const form = host.querySelector<HTMLFormElement>('#r-filters')!;
    expect(toggle.getAttribute('aria-controls')).toBe(form.id);
    expect(toggle.textContent).toBe('Hide filters');
    toggle.click();
    expect(form.hidden).toBe(true);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.textContent).toBe('Show filters');
    expect(host.querySelector('#r-active-filters')?.textContent).toBe('9 active filters');
    expect(ids()).toEqual(['21', '23', '25', '27']);
    expect(host.querySelector('#r-page')?.textContent).toBe('Page 2 of 2');
    const dialog = host.querySelector<HTMLDialogElement>('#r-conversation')!;
    dialog.showModal = vi.fn();
    host.querySelector<HTMLButtonElement>('[data-conversation]')!.click();
    expect(dialog.querySelector('#r-conversation-title')?.textContent).toBe('Conversation for row 21');
    expect(dialog.querySelector('li p')?.textContent).toBe('Request a QUOTE 21');
    button('download').click();
    button('download-details').click();
    for (const index of [0, 2]) {
      const exported = readCsv(vi.mocked(downloadBlob).mock.calls[index][1]);
      expect(exported.map(r => r.id)).toEqual(Array.from({ length: 14 }, (_, i) => String(2*i + 1)));
    }
    toggle.click();
    expect(form.hidden).toBe(false);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(host.querySelector<HTMLInputElement>('#r-search')?.value).toBe('quote');
    expect(ids()).toEqual(['21', '23', '25', '27']);
    change('min', '55');
    expect(host.querySelector('#r-range')?.textContent).toContain('minimum');
    expect(button('download').disabled).toBe(true);
    change('min', '50');
    change('agree', 'yes');
    expect(ids()).toHaveLength(0);
    expect(host.querySelector('#r-range')?.textContent).toContain('No results');
    toggle.click();
    button('clear').click();
    expect(form.hidden).toBe(true);
    expect(host.querySelector('#r-active-filters')?.textContent).toBe('');
    expect(button('clear').disabled).toBe(true);
    toggle.click();
    expect(ids()).toHaveLength(10);
    expect(button('download').disabled).toBe(false);
    change('status', 'invalid');
    expect(ids()).toEqual(['29']);
    change('agree', 'no');
    expect(ids()).toHaveLength(0);
    expect(state.results).toHaveLength(29);
  });

  it('opens the selected transcript from the Results table even for a failed row', () => {
    const row: RowResult = {
      status: 'ok', id: '1', excerpt: 'Quote request', textAnonymised: scoredText, textOriginal: originalText,
      digit: { classProbs: { cold: 0.2, warm: 0.5, hot: 0.3 }, score: 50, topDigit: 5, probs: [0.2,0,0,0,0.5,0,0,0,0.3], classPredicted: 'warm', classRangeMass: 0.5 },
      abc: { pCold: 0.1, pWarm: 0.8, pHot: 0.1, classPredicted: 'warm', classRangeMass: 0.8 },
      fusion: { agree: true, gap: 0, finalClass: 'warm', step: 'agreement' }
    };
    state.results = [row, { status: 'error', id: '2', excerpt: 'Provider error', textAnonymised: 'user : <img src=x> Retry me', error: 'Unavailable' }];
    const host = document.createElement('div');
    renderResults(host);
    const dialog = host.querySelector<HTMLDialogElement>('#r-conversation')!;
    dialog.showModal = vi.fn();
    const buttons = host.querySelectorAll<HTMLButtonElement>('[data-conversation]');
    const original = dialog.querySelector<HTMLDetailsElement>('#r-conversation-original')!;

    buttons[0].click();
    expect(dialog.showModal).toHaveBeenCalledTimes(1);
    expect(Array.from(dialog.querySelectorAll('li strong'), element => element.textContent)).toEqual(['Agent / chatbot', 'Customer / prospect']);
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
