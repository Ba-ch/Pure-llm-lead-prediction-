import abcOriginal from '../prompts/abc.txt?raw';
import { digitPrompt } from '../digitRequest';
import { state } from './state';

const abcDefault = abcOriginal.trimEnd().replaceAll('\r\n', '\n');
export const abcOutputRule = abcDefault.split('\n').at(-1)!;

function editor(id: string, method: string, hint: string) {
  return `<details class="prompt-editor">
    <summary>${method} <span id="${id}-badge">Original</span></summary>
    <div class="prompt-toolbar">
      <label for="${id}" data-ui-fr="Prompt système">System prompt</label>
      <button type="button" class="secondary" id="${id}-reset" data-ui-fr="Rétablir le prompt initial">Restore original</button>
    </div>
    <textarea id="${id}" lang="en" rows="16" aria-describedby="${id}-hint"></textarea>
    <small id="${id}-hint">${hint}</small>
  </details>`;
}

export const promptEditors = `<div class="prompt-editors">
  ${editor('s-custom', 'Method 1 · Digits 1–9', 'Edit how the model tracks changes in motivation and rates the final decision. The single-digit output instruction stays in effect.')}
  ${editor('s-custom-abc', 'Method 2 · A/B/C', 'Edit the class descriptions and rules in ABC order. Keep the A = cold, B = warm and C = hot headings for the reversed order and bias check.')}
</div>
<small>Edits apply to the next scoring run in this session. Restoring one prompt leaves the other unchanged.</small>`;

export function mountPromptEditors(host: HTMLElement) {
  function bind(id: string, original: string, key: 'customSystem' | 'customAbc') {
    const area = host.querySelector<HTMLTextAreaElement>('#' + id)!;
    const reset = host.querySelector<HTMLButtonElement>('#' + id + '-reset')!;
    const badge = host.querySelector('#' + id + '-badge')!;
    area.value = state[key] ?? original;
    function update() {
      const value = area.value.trim();
      state[key] = value && value !== original ? value : null;
      badge.textContent = state[key] ? 'Edited' : 'Original';
      reset.disabled = area.value === original;
    }
    area.oninput = update;
    area.onblur = () => { if (!area.value.trim()) { area.value = original; update(); } };
    reset.onclick = () => { area.value = original; update(); area.focus(); };
    update();
    return update;
  }
  const syncDigit = bind('s-custom', digitPrompt(null), 'customSystem');
  const syncAbc = bind('s-custom-abc', abcDefault, 'customAbc');
  return (needReverse: boolean) => {
    syncDigit();
    syncAbc();
    const abc = state.customAbc
      ? state.customAbc.replace(abcOutputRule, '').trimEnd() + '\n\n' + abcOutputRule
      : abcDefault;
    const cba = reverseAbc(abc);
    if (needReverse && !cba) {
      const area = host.querySelector<HTMLTextAreaElement>('#s-custom-abc')!;
      area.closest('details')!.open = true;
      area.focus();
      throw new Error('To reverse the classes, start each description on a separate line with A = cold, B = warm and C = hot, in that order.');
    }
    return { digit: digitPrompt(state.customSystem), abc, cba: cba ?? abc };
  };
}

/** Swap the complete descriptions, keeping the surrounding instructions intact. */
function reverseAbc(prompt: string): string | null {
  const blocks = /^(A[ \t]*=[ \t]*cold\b[^]*?)^(B[ \t]*=[ \t]*warm\b[^]*?)^(C[ \t]*=[ \t]*hot\b[^]*?)(?=\r?\n\r?\n)/im;
  if (!blocks.test(prompt)) return null;
  return prompt.replace(blocks, (_, cold: string, warm: string, hot: string) =>
    hot.replace(/^C/i, 'A') + '\n' + warm + cold.trimEnd().replace(/^A/i, 'C'));
}
