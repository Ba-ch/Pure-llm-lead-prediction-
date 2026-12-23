/** « Erreurs » tab: misclassified rows, with label, probs and full text. */
import type { RowResult } from '../types';
import { state } from './state';

export function renderErrors(host: HTMLElement): void {
  host.innerHTML = `
    <section class="tab" data-tab="errors">
      <h2>Errors</h2>
      <div class="panel" id="e-filters">
        <div class="row">
          <label class="shrink" style="display:flex;align-items:center;gap:6px;margin:0;">
            <input id="e-src" type="radio" name="src" value="digit" checked /> Method 1 (0-9)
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
  const rows = state.results.filter(r => r.label && !r.error);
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
  const d = r.digit, a = r.abc;
  return `<div class="panel">
    <div class="kv">
      <div class="k">id</div><div>${r.id}</div>
      <div class="k">label</div><div><span class="chip ${r.label}">${r.label}</span></div>
      <div class="k">prédiction</div><div><span class="chip ${pred === 'review' ? 'review' : pred}">${pred}</span></div>
      ${d ? `<div class="k">score 0-9</div><div>${d.score.toFixed(1)} / 100 (chiffre top ${d.topDigit}, conf. ${(d.confidence*100).toFixed(1)}%)</div>` : ''}
      ${d ? `<div class="k">probs 0-9</div><div>${d.probs.map((p,i)=>`${i}:${(p*100).toFixed(1)}`).join(' | ')}</div>` : ''}
      ${a ? `<div class="k">A/B/C</div><div>cold ${(a.pCold*100).toFixed(1)}% warm ${(a.pWarm*100).toFixed(1)}% hot ${(a.pHot*100).toFixed(1)}%</div>` : ''}
    </div>
    <details><summary>Conversation (anonymisée)</summary>
      <pre>${esc(r.textAnonymised)}</pre>
    </details>
  </div>`;
}

function esc(s: string): string {
  return s.replace(/[<>&]/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;'}[c] as string));
}
