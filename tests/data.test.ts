import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SYNONYMS } from '../src/parse';
import { renderData } from '../src/ui/data';
import { state } from '../src/ui/state';
import { renderScoring } from '../src/ui/scoring';
import { parseConversation } from '../src/parse';

it('keeps inline turns in order without splitting ordinary references to a client', () => {
  expect(parseConversation('bot: Bonjour user: Merci bot: OK')).toEqual([
    { role: 'bot', content: 'Bonjour' }, { role: 'user', content: 'Merci' }, { role: 'bot', content: 'OK' }
  ]);
  expect(parseConversation('user: Mon numéro client: 123')).toHaveLength(1);
});

it('shows which roles need context, keeps known roles and skips sales-only rows without inference', async () => {
  const original = { ...state };
  const host = document.createElement('div');
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  try {
    renderData(host);
    const file = { name: 'calls.jsonl', text: async () => [
      'Sales: We could book you in.\nChatbot: Still there?\nCustomer:',
      'Customer: I want a visit.\nSales rep: When?',
      'Speaker A: Please send your fees.\nSpeaker B: Of course.'
    ].map(conversation => JSON.stringify({ conversation })).join('\n') };
    const input = host.querySelector<HTMLInputElement>('#d-file')!;
    Object.defineProperty(input, 'files', { value: [file] });
    await input.onchange!.call(input, new Event('change'));
    host.querySelector<HTMLButtonElement>('#d-load')!.click();
    expect(state.rows[0].inputError).toContain('Only sales or chatbot');
    expect(state.rows[1].anonymised).toBe('user : I want a visit.\nbot : When?');
    expect(state.rows[2].anonymised).toBe('speaker 1 : Please send your fees.\nspeaker 2 : Of course.');
    expect(host.querySelector('#d-speaker-note')?.textContent).toContain('(1) · 3');
    host.querySelector<HTMLInputElement>('#d-limit')!.value = '1';
    host.querySelector<HTMLButtonElement>('#d-load')!.click();
    expect(host.querySelector<HTMLElement>('#d-speaker-note')!.hidden).toBe(true);
    renderScoring(host);
    host.querySelector<HTMLButtonElement>('#s-run')!.click();
    await vi.waitFor(() => expect(state.results.map(r => r.status)).toEqual(['invalid']));
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    Object.assign(state, original);
    vi.unstubAllGlobals();
  }
});

it('validates structured messages and CSV records and keeps empty rows without provider calls', async () => {
  const original = { ...state };
  const host = document.createElement('div');
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  try {
    async function load(name: string, body: string) {
      renderData(host);
      const file = { name, text: async () => body };
      const input = host.querySelector<HTMLInputElement>('#d-file')!;
      Object.defineProperty(input, 'files', { value: [file] });
      await input.onchange!.call(input, new Event('change'));
    }
    await load('turns.jsonl', JSON.stringify({ messages: [
      { role: 'assistant', content: 'Bonjour' },
      { role: 'user', content: 'Alice Martin alice@example.test +33 6 12 34 56 78' }
    ], label: 0 }));
    host.querySelector<HTMLButtonElement>('#d-load')!.click();
    expect(state.rows[0]).toMatchObject({ label: 'cold', anonymised: 'bot : Bonjour\nuser : [NAME] [EMAIL] [TEL]' });
    await load('broken.csv', 'text,label\nHello,cold,extra');
    expect(host.querySelector('#d-errors')?.textContent).toContain('CSV');
    expect(state.rows).toHaveLength(0);
    await load('empty.jsonl', '{"text":""}\n{"text":"bot: user:"}\n{"text":[{"role":"other","content":"bad"}]}');
    host.querySelector<HTMLButtonElement>('#d-load')!.click();
    expect(state.rows.every(r => r.inputError)).toBe(true);
    renderScoring(host);
    host.querySelector<HTMLButtonElement>('#s-run')!.click();
    await vi.waitFor(() => expect(state.results.map(row => row.status)).toEqual(['invalid','invalid','invalid']));
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    Object.assign(state, original);
    vi.unstubAllGlobals();
  }
});

describe('human labels in Data', () => {
  it('maps only the selected label column and ignores extra second-rater values', async () => {
    const originalRows = state.rows;
    const originalSynonyms = state.synonyms;
    const originalAnonymization = state.anon;
    const originalLimit = state.limitN;
    try {
      state.synonyms = DEFAULT_SYNONYMS;
      const host = document.createElement('div');
      renderData(host);
      const $ = <T extends HTMLElement>(id: string) => host.querySelector<T>(`#${id}`)!;
      const file = new File([], 'leads.csv');
      Object.defineProperty(file, 'text', {
        value: async () => 'text,label,label_2\nFirst,Cold Lead,Unmapped value\nSecond,Ready to Buy,Hot lead'
      });
      const input = $<HTMLInputElement>('d-file');
      Object.defineProperty(input, 'files', { value: [file] });
      input.dispatchEvent(new Event('change'));
      await vi.waitFor(() => expect($('d-count').textContent).toContain('2 rows imported'));
      expect(host.querySelector('#d-col-label2')).toBeNull();
      const column = $<HTMLSelectElement>('d-col-label');
      expect(column.value).toBe('label');
      expect($('d-label-preview').textContent).toContain('“Cold Lead” → cold');
      column.value = 'label_2';
      column.dispatchEvent(new Event('change'));
      expect($('d-label-preview').textContent).toContain('“Unmapped value” → unmapped');
      expect($('d-label-preview').textContent).not.toContain('Cold Lead');
      column.value = 'label';
      column.dispatchEvent(new Event('change'));

      $('d-load').click();
      expect($('d-errors').textContent).toContain('Ready to Buy');
      const assignment = $<HTMLSelectElement>('d-unmapped-labels').querySelector('select')!;
      assignment.value = 'hot';
      assignment.dispatchEvent(new Event('change'));
      expect($<HTMLInputElement>('d-syn-hot').value).toContain('Ready to Buy');
      $('d-load').click();
      expect($('d-count').textContent).toContain('2 rows ready for scoring');
      expect(state.rows.map(row => row.label)).toEqual(['cold', 'hot']);
      expect(state.rows.every(row => row.label2 === undefined)).toBe(true);

      $<HTMLInputElement>('d-syn-warm').value += ', READY  TO BUY';
      $('d-load').click();
      expect($('d-syn-error').textContent).toContain('matches both warm and hot');
      expect(state.rows[1].label).toBe('hot');
    } finally {
      state.rows = originalRows;
      state.synonyms = originalSynonyms;
      state.anon = originalAnonymization;
      state.limitN = originalLimit;
    }
  });
});
