import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SYNONYMS } from '../src/parse';
import { renderData } from '../src/ui/data';
import { state } from '../src/ui/state';

describe('human labels in Data', () => {
  it('imports lead labels and allows a user to remap labels in both rater columns', async () => {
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
        value: async () => 'text,label,label_2\nFirst,Cold Lead,WARM LEAD\nSecond,Ready to Buy,Hot lead'
      });
      const input = $<HTMLInputElement>('d-file');
      Object.defineProperty(input, 'files', { value: [file] });
      input.dispatchEvent(new Event('change'));
      await vi.waitFor(() => expect($('d-count').textContent).toContain('2 rows imported'));

      $('d-load').click();
      expect($('d-errors').textContent).toContain('Ready to Buy');
      $<HTMLInputElement>('d-syn-hot').value = 'hot lead, Ready to Buy';
      $('d-load').click();
      expect($('d-count').textContent).toContain('2 rows ready for scoring');
      expect(state.rows.map(row => [row.label, row.label2])).toEqual([['cold', 'warm'], ['hot', 'hot']]);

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
