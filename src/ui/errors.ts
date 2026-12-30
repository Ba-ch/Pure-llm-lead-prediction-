import { addFormHelp, fieldLabel } from './help';
import { methodDetails } from './methodDetails';
/** « Erreurs » tab: misclassified rows, with label, probs and full text. */
import type { RowResult } from '../types';
import { state } from './state';
import { renderPredictionErrors } from './predictionResults';

export function renderErrors(host: HTMLElement): void {
  if (state.predictions) return renderPredictionErrors(host, state.predictions);
  host.innerHTML = `
    <section class="tab" data-tab="errors">
      <h2 data-ui-fr="Erreurs">Errors</h2>
      <div class="panel" id="e-filters">
        <div class="row">
          <label class="shrink" style="display:flex;align-items:center;gap:6px;margin:0;">
            <input id="e-src" type="radio" name="src" value="digit" checked /> Method 1 (1-9)
          </label>
          <label class="shrink" style="display:flex;align-items:center;gap:6px;margin:0;">
            <input id="e-src-abc" type="radio" name="src" value="abc" /> Method 2 (A/B/C)
          </label>
          <label class="shrink" style="display:flex;align-items:center;gap:6px;margin:0;">
            <input id="e-src-final" type="radio" name="src" value="final" /> Final fusion
          </label>
        </div>
      </div>
      <div id="e-body"></div>
    </section>
  `;
  addFormHelp(host, { 'e-src': 'digit', 'e-src-abc': 'abc', 'e-src-final': 'fusion' });
  const body = host.querySelector('#e-body') as HTMLDivElement;
  const update = () => {
    const src = (host.querySelector('input[name=src]:checked') as HTMLInputElement).value as 'digit' | 'abc' | 'final';
    body.innerHTML = renderBody(src);
  };
  for (const inp of Array.from(host.querySelectorAll('input[name=src]'))) {
    (inp as HTMLInputElement).onchange = update;
  }
  update();
}

function renderBody(src: 'digit' | 'abc' | 'final'): string {
  const rows = state.results.filter(r => r.label && r.status === 'ok' && (src !== 'final' || (r.fusion && r.fusion.finalClass !== 'review')));
  const bad = rows.filter(r => {
    const pred = src === 'digit' ? r.digit?.classPredicted
               : src === 'abc' ? r.abc?.classPredicted
               : r.fusion?.finalClass;
    return pred && pred !== 'review' && pred !== r.label;
  });
  if (!bad.length) return `<div class="status ok">No errors on ${rows.length} labeled rows.</div>`;
  return `<div class="status warn">${bad.length} errors on ${rows.length} labeled rows.</div>` +
    bad.map(r => renderOne(r, src)).join('');
}

function renderOne(r: RowResult, src: 'digit' | 'abc' | 'final'): string {
  const pred = src === 'digit' ? r.digit?.classPredicted
             : src === 'abc' ? r.abc?.classPredicted
             : r.fusion?.finalClass;
  return `<div class="panel">
    <div class="kv">
      <div class="k">${fieldLabel('id')}</div><div>${esc(r.id)}</div>
      <div class="k">${fieldLabel('label')}</div><div><span class="chip ${r.label}">${r.label}</span></div>
      <div class="k">${fieldLabel('prediction')}</div><div><span class="chip ${pred}">${pred}</span></div>
    </div>
    ${methodDetails(r)}
    <details><summary>${fieldLabel('textAnonymised')}</summary>
      <pre>${esc(r.textAnonymised)}</pre>
    </details>
  </div>`;
}

function esc(s: string): string {
  return s.replace(/[<>&]/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;'}[c] as string));
}
