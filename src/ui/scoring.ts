/** « Scoring » tab: run both methods, show progress, cache results. */
import v1Prompt from '../prompts/v1.txt?raw';
import abcPrompt from '../prompts/abc.txt?raw';
import { chatCompletion, validateLlmSettings, type ChatMessage } from '../llm';
import { cacheGet, cacheKey, cachePut, cacheClear, sha256 } from '../cache';
import { makeController, runLimited } from '../queue';
import { abcFromLogprobs, fuse, scoreDigit } from '../scoring';
import type { AbcResult, DigitResult, FusionRule, RowResult, ScoringRunDetails } from '../types';
import { downloadBlob } from '../csv';
import { exportResultsCsv, exportResultsJson } from '../resultExport';
import { state } from './state';

export function renderScoring(host: HTMLElement): void {
  host.innerHTML = `
    <section class="tab" data-tab="scoring">
      <h2>Scoring</h2>

      <div class="panel">
        <h3>Prompts and options</h3>
        <div class="grid">
          <div>
            <label>Class thresholds (score 0-100)</label>
            <div class="row">
              <input id="s-low" type="number" min="0" max="100" style="width:70px" />
              <span style="align-self:center;color:var(--muted)">cold &lt;</span>
              <input id="s-high" type="number" min="0" max="100" style="width:70px" />
              <span style="align-self:center;color:var(--muted)">&lt; hot</span>
            </div>
            <small style="color:var(--muted)">Confidence ranges (0-3, 4-6, 7-9) may differ from thresholds.</small>
          </div>
          <div>
            <label>Fusion rule</label>
            <select id="s-fusion">
              <option value="digit">Reference method (0-9)</option>
              <option value="mostConfident">Most confident method</option>
              <option value="agreement">Agreement required (else review)</option>
            </select>
          </div>
          <div>
            <label>A/B/C order</label>
            <select id="s-order">
              <option value="abc">A=cold, B=warm, C=hot (default)</option>
              <option value="cba">C=cold, B=warm, A=hot (bias test)</option>
            </select>
          </div>
        </div>
        <details>
          <summary>Custom system prompt (method 0-9)</summary>
          <label>Leave empty to use v1 prompt. A new prompt creates a new cache version.</label>
          <textarea id="s-custom" rows="10" placeholder="System prompt..."></textarea>
        </details>
      </div>

      <div class="panel">
        <h3>Execution</h3>
        <div class="row">
          <button id="s-run">Start scoring</button>
          <button id="s-cancel" class="secondary" disabled>Cancel</button>
          <button id="s-clear-cache" class="secondary">Clear cache</button>
          <button id="s-export-csv" class="secondary">Export detailed CSV</button>
          <button id="s-export" class="secondary">Export JSON</button>
          <label class="shrink" style="margin:0;">
            <input id="s-import" type="file" accept=".json" style="display:none" />
            <button id="s-import-btn" class="secondary" type="button">Import JSON</button>
          </label>
        </div>
        <label class="checkbox-label">
          <input id="s-include-original" type="checkbox" /> Include original conversation text in exports
        </label>
        <div style="margin-top:12px">
          <div class="progress"><div id="s-progress-bar" style="width:0%"></div></div>
          <div id="s-progress-txt" style="font-size:12px;color:var(--muted);margin-top:4px"></div>
        </div>
        <div id="s-status"></div>
      </div>

      <div id="s-sample" class="panel" style="display:none">
        <h3>Detail — first row</h3>
        <div id="s-sample-body"></div>
      </div>
    </section>
  `;

  const $ = <T extends HTMLElement>(id: string) => host.querySelector('#' + id) as T;
  const lowI = $<HTMLInputElement>('s-low');
  const highI = $<HTMLInputElement>('s-high');
  const fus = $<HTMLSelectElement>('s-fusion');
  const orderSel = $<HTMLSelectElement>('s-order');
  const custom = $<HTMLTextAreaElement>('s-custom');
  const runB = $<HTMLButtonElement>('s-run');
  const cancelB = $<HTMLButtonElement>('s-cancel');
  const bar = $<HTMLDivElement>('s-progress-bar');
  const txt = $<HTMLDivElement>('s-progress-txt');
  const status = $<HTMLDivElement>('s-status');
  const sample = $<HTMLDivElement>('s-sample');
  const sampleBody = $<HTMLDivElement>('s-sample-body');

  lowI.value = String(state.thresholds.low);
  highI.value = String(state.thresholds.high);
  fus.value = state.fusionRule;
  orderSel.value = state.invertAbc ? 'cba' : 'abc';
  custom.value = state.customSystem ?? '';

  $('s-import-btn').onclick = () => ($<HTMLInputElement>('s-import')).click();
  $('s-import').onchange = async (ev) => {
    const f = (ev.target as HTMLInputElement).files?.[0];
    if (!f) return;
    const json = JSON.parse(await f.text()) as RowResult[];
    state.results = json;
    status.innerHTML = `<div class="status ok">${json.length} results imported.</div>`;
  };
  function downloadResults(format: 'csv' | 'json'): void {
    if (!state.results.length) {
      status.innerHTML = '<div class="status warn">Run scoring or import results before exporting.</div>';
      return;
    }
    const includeOriginal = $<HTMLInputElement>('s-include-original').checked;
    if (format === 'csv') {
      downloadBlob('results-detailed.csv', exportResultsCsv(state.results, { includeOriginal }));
    } else {
      downloadBlob('results.json', exportResultsJson(state.results, includeOriginal), 'application/json');
    }
  }
  $('s-export-csv').onclick = () => downloadResults('csv');
  $('s-export').onclick = () => downloadResults('json');
  $('s-clear-cache').onclick = async () => {
    await cacheClear();
    status.innerHTML = `<div class="status ok">Cache cleared.</div>`;
  };

  let ctrl: ReturnType<typeof makeController> | null = null;
  cancelB.onclick = () => ctrl?.cancel();

  runB.onclick = async () => {
    const low = Math.max(0, Math.min(100, parseInt(lowI.value, 10) || 33));
    const high = Math.max(low, Math.min(100, parseInt(highI.value, 10) || 66));
    state.thresholds = { low, high };
    state.fusionRule = fus.value as FusionRule;
    state.invertAbc = orderSel.value === 'cba';
    const customText = custom.value.trim();
    state.customSystem = customText || null;
    if (customText) {
      const h = (await sha256(customText)).slice(0, 10);
      state.customSystemVersion = `v1-custom-${h}`;
    } else {
      state.customSystemVersion = 'v1';
    }
    if (!state.rows.length) {
      status.innerHTML = `<div class="status err">No data. Import a file in the Data tab.</div>`;
      return;
    }
    const settings = { ...state.connection.settings };
    try {
      validateLlmSettings(settings);
    } catch (e) {
      const message = document.createElement('div');
      message.className = 'status err';
      message.textContent = (e as Error).message;
      status.replaceChildren(message);
      return;
    }
    runB.disabled = true; cancelB.disabled = false;
    ctrl = makeController();
    status.innerHTML = '';
    const total = state.rows.length;
    bar.style.width = '0%'; txt.textContent = `0 / ${total}`;
    const promptDigit = state.customSystem ?? v1Prompt;
    const promptAbc = abcPrompt;
    const order: 'abc' | 'cba' = state.invertAbc ? 'cba' : 'abc';
    const run: ScoringRunDetails = {
      provider: settings.provider ?? 'openai',
      model: settings.model,
      thresholds: { low, high },
      fusionRule: state.fusionRule,
      abcOrder: order
    };

    const tasks: (() => Promise<RowResult>)[] = state.rows.map(r => async () => {
      const result: RowResult = {
        id: r.id,
        excerpt: r.anonymised.slice(0, 80).replace(/\s+/g, ' '),
        textAnonymised: r.anonymised,
        textOriginal: r.rawText,
        run,
        label: r.label,
        label2: r.label2
      };
      try {
        // Digit method
        const dk = await cacheKey({
          text: r.anonymised, model: settings.model, baseUrl: settings.baseUrl, topLogprobs: settings.topLogprobs,
          promptVersion: state.customSystemVersion, method: 'digit'
        });
        let dResult = await cacheGet<DigitResult>(dk);
        if (!dResult) {
          const msgs: ChatMessage[] = [
            { role: 'system', content: promptDigit },
            { role: 'user', content: `<conversation>\n${r.anonymised}\n</conversation>` }
          ];
          const resp = await chatCompletion(settings, msgs);
          dResult = scoreDigit(resp.topLogprobs, run.thresholds);
          await cachePut(dk, dResult);
        } else {
          // Re-apply thresholds (cheap): if thresholds changed, re-compute class/confidence
          dResult = scoreDigitFromProbs(dResult, run.thresholds);
        }
        result.digit = dResult;

        // ABC method
        const abcPromptText = buildAbcPrompt(promptAbc, order);
        const ak = await cacheKey({
          text: r.anonymised, model: settings.model, baseUrl: settings.baseUrl, topLogprobs: settings.topLogprobs,
          promptVersion: order === 'abc' ? 'abc' : 'abc-rev', method: 'abc', order
        });
        let aResult = await cacheGet<AbcResult>(ak);
        if (!aResult) {
          const msgs: ChatMessage[] = [
            { role: 'system', content: abcPromptText },
            { role: 'user', content: `<conversation>\n${r.anonymised}\n</conversation>` }
          ];
          const resp = await chatCompletion(settings, msgs);
          aResult = abcFromLogprobs(resp.topLogprobs, order);
          await cachePut(ak, aResult);
        }
        result.abc = aResult;

        result.fusion = fuse(result.digit, result.abc, run.fusionRule);
      } catch (e) {
        result.error = (e as Error).message;
      }
      return result;
    });

    const out = await runLimited(tasks, settings.concurrency, (done, t) => {
      const pct = Math.round((100 * done) / t);
      bar.style.width = pct + '%'; txt.textContent = `${done} / ${t}`;
    }, ctrl);

    state.results = out.filter((r): r is RowResult => !(r instanceof Error));
    const errCount = state.results.filter(r => r.error).length;
    console.log('[Scoring] Results saved to state:', state.results.length, 'rows');
    status.innerHTML = `<div class="status ${errCount ? 'warn' : 'ok'}">
      Done: ${state.results.length - errCount} success, ${errCount} errors.
    </div>`;
    runB.disabled = false; cancelB.disabled = true;

    // Sample view
    const first = state.results[0];
    if (first) {
      sample.style.display = '';
      if (first.error) {
        const message = document.createElement('div');
        message.className = 'status err';
        message.textContent = first.error;
        sampleBody.replaceChildren(message);
      } else {
        sampleBody.innerHTML = renderSample(first);
        sampleBody.querySelector('[data-excerpt]')!.textContent = first.excerpt;
      }
    }
  };
}

function scoreDigitFromProbs(prev: DigitResult, t: { low: number; high: number }): DigitResult {
  const cls = prev.score < t.low ? 'cold' : prev.score <= t.high ? 'warm' : 'hot';
  const range = cls === 'cold' ? [0, 3] : cls === 'warm' ? [4, 6] : [7, 9];
  let conf = 0;
  for (let d = range[0]; d <= range[1]; d++) conf += prev.probs[d];
  return { ...prev, classPredicted: cls, confidence: conf };
}

function buildAbcPrompt(base: string, order: 'abc' | 'cba'): string {
  if (order === 'abc') return base;
  return base
    .replace(/A = cold/g, 'TMP_A = cold')
    .replace(/C = hot/g, 'A = hot')
    .replace(/TMP_A = cold/g, 'C = cold')
    .replace(/Réponds uniquement par une lettre : A, B ou C/g,
             'Réponds uniquement par une lettre : A, B ou C (A=hot, B=warm, C=cold)');
}

function renderSample(r: RowResult): string {
  const d = r.digit!, a = r.abc!, f = r.fusion!;
  const probsBar = d.probs.map((p, i) =>
    `<div style="display:inline-block;width:9%;text-align:center;font-size:10px;color:var(--muted)">
       ${i}<br><div style="height:${Math.max(2, p * 60)}px;background:var(--accent);margin:2px auto;width:10px"></div>
       ${(p * 100).toFixed(1)}%
     </div>`).join('');
  return `
    <div class="kv">
      <div class="k">id</div><div>${r.id}</div>
      <div class="k">extrait</div><div data-excerpt></div>
      <div class="k">score 0-9 (méthode 1)</div><div>${d.score.toFixed(1)} / 100 — classe
        <span class="chip ${d.classPredicted}">${d.classPredicted}</span> — conf. ${(d.confidence * 100).toFixed(1)}%</div>
      <div class="k">chiffre top</div><div>${d.topDigit}</div>
      <div class="k">probabilités 0-9</div><div style="white-space:nowrap;overflow-x:auto">${probsBar}</div>
      <div class="k">A/B/C (méthode 2)</div><div>
        cold=${(a.pCold * 100).toFixed(1)}% warm=${(a.pWarm * 100).toFixed(1)}% hot=${(a.pHot * 100).toFixed(1)}%
        — <span class="chip ${a.classPredicted}">${a.classPredicted}</span> conf. ${(a.confidence * 100).toFixed(1)}%
      </div>
      <div class="k">fusion</div><div>
        <span class="chip ${f.agree ? 'agree' : 'disagree'}">${f.agree ? 'accord' : 'désaccord'}</span>
        écart ${f.gap} — finale <span class="chip ${f.finalClass === 'review' ? 'review' : f.finalClass}">${f.finalClass}</span>
      </div>
    </div>`;
}
