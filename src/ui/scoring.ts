import { addFormHelp, fieldLabel } from './help';
import { biasSummary, methodDetails } from './methodDetails';
import { samplePositions } from '../positionBias';
import { MAX_TOP_LOGPROBS } from '../providers';
/** « Scoring » tab: run both methods, show progress, cache results. */
import v1Prompt from '../prompts/v1.txt?raw';
import abcPrompt from '../prompts/abc.txt?raw';
import { chatCompletion, LlmError, validateLlmSettings, type ChatMessage } from '../llm';
import { cacheGet, cacheKey, cachePut, cacheClear, sha256 } from '../cache';
import { makeController, runLimited } from '../queue';
import { DEFAULT_FUSION_PARAMS, FUSION_VALIDATED, fuseCascade } from '../fusion';
import { DEFAULT_MU } from '../ablation';
import { abcFromLogprobs, InvalidConversationError, scoreDigit, scoreFromDigits } from '../scoring';
import type { AbcResult, DigitResult, RowResult, ScoringRunDetails } from '../types';
import { downloadBlob } from '../csv';
import { downloadDictionary, downloadResultsCsv, exportResultsJson, importResultsJson } from '../resultExport';
import { rememberResults, state } from './state';

/** The Data tab can replace the loaded rows while the Scoring form stays mounted. */
export function refreshScoringRows(host: HTMLElement): void {
  const limit = host.querySelector<HTMLInputElement>('#s-row-limit')!;
  if (limit.disabled) return;
  const available = state.rows.length;
  limit.max = String(available);
  const count = limit.value === '' ? available : limit.valueAsNumber;
  const valid = limit.validity.valid;
  host.querySelector<HTMLInputElement>('#s-bias-n')!.max = String(valid ? count : available);
  const hint = host.querySelector('#s-row-hint')!;
  if (!available) hint.textContent = 'Load conversations in the Data tab first.';
  else if (!valid) hint.textContent = `Enter a whole number from 1 to ${available} or leave blank for all rows.`;
  else hint.textContent = count === available
    ? `All ${available} loaded rows will be scored.`
    : `Only the first ${count} of ${available} loaded rows will be scored. Clear this field to score all rows.`;
}

export function renderScoring(host: HTMLElement): void {
  host.innerHTML = `
    <section class="tab" data-tab="scoring">
      <h2>Scoring</h2>

      <div class="panel">
        <h3>Prompts and options</h3>
        <div class="grid">
          <div>
            <label for="s-low">Lower intent score threshold</label>
            <input id="s-low" type="number" min="0" max="100" step="any" required />
          </div>
          <div>
            <label for="s-high">Upper intent score threshold</label>
            <input id="s-high" type="number" min="0" max="100" step="any" required />
          </div>
          <div>
            <label>A/B/C order</label>
            <select id="s-order">
              <option value="abc">A=cold, B=warm, C=hot (default)</option>
              <option value="cba">C=cold, B=warm, A=hot (bias test)</option>
            </select>
          </div>
          <div>
            <label for="s-bias-n">Position bias sample size (N)</label>
            <input id="s-bias-n" type="number" min="0" step="1" value="0" required />
            <small>Use 0 to skip the check. Each sampled row may need one extra call.</small>
          </div>
        </div>
        <p>${fieldLabel('fusion', 'Fixed cascade')} · ${fieldLabel('tau')} ${DEFAULT_FUSION_PARAMS.tau} · ${fieldLabel('w')} ${DEFAULT_FUSION_PARAMS.w}
          ${!FUSION_VALIDATED ? ' · Provisional settings pending validation' : ''}
        </p>
        <details>
          <summary>Custom system prompt (method 0-9)</summary>
          <label for="s-custom">Method 1 instructions</label>
          <textarea id="s-custom" rows="10" placeholder="System prompt..."></textarea>
        </details>
      </div>

      <div class="panel">
        <h3>Execution</h3>
        <div class="row">
          <div class="shrink">
            <label for="s-row-limit">Rows to score</label>
            <input id="s-row-limit" type="number" min="1" step="1" placeholder="All loaded rows" aria-describedby="s-row-hint" />
          </div>
          <small id="s-row-hint" role="status"></small>
        </div>
        <div class="row">
          <button id="s-run">Start scoring</button>
          <button id="s-cancel" class="secondary" disabled>Cancel</button>
          <button id="s-clear-cache" class="secondary">Clear cache</button>
          <button id="s-export-csv" class="secondary">Export detailed CSV</button>
          <button id="s-dictionary" class="secondary">Data dictionary CSV</button>
          <button id="s-export" class="secondary">Export JSON</button>
          <input id="s-import" data-help-key="importResults" type="file" accept=".json" hidden />
          <button id="s-import-btn" class="secondary" type="button">Import JSON</button>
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

      <div id="s-bias"></div>
      <div id="s-sample" class="panel" style="display:none">
        <h3>Detail — first row</h3>
        <div id="s-sample-body"></div>
      </div>
    </section>
  `;

  const $ = <T extends HTMLElement>(id: string) => host.querySelector('#' + id) as T;
  const lowI = $<HTMLInputElement>('s-low');
  const highI = $<HTMLInputElement>('s-high');
  const orderSel = $<HTMLSelectElement>('s-order');
  const custom = $<HTMLTextAreaElement>('s-custom');
  const runB = $<HTMLButtonElement>('s-run');
  const cancelB = $<HTMLButtonElement>('s-cancel');
  const bar = $<HTMLDivElement>('s-progress-bar');
  const txt = $<HTMLDivElement>('s-progress-txt');
  const status = $<HTMLDivElement>('s-status');
  const sample = $<HTMLDivElement>('s-sample');
  const sampleBody = $<HTMLDivElement>('s-sample-body');

  const rowLimit = $<HTMLInputElement>('s-row-limit');
  const sampleSize = $<HTMLInputElement>('s-bias-n');
  addFormHelp(host, {
    's-low': 'low', 's-high': 'high', 's-order': 'order',
    's-row-limit': 'rowsToScore', 's-bias-n': 'N', 's-custom': 'customSystem', 's-include-original': 'includeOriginal'
  });
  sampleSize.value = String(state.N);
  rowLimit.oninput = () => refreshScoringRows(host);
  refreshScoringRows(host);
  lowI.value = String(state.thresholds.low);
  highI.value = String(state.thresholds.high);
  orderSel.value = state.invertAbc ? 'cba' : 'abc';
  custom.value = state.customSystem ?? '';

  $('s-import-btn').onclick = () => ($<HTMLInputElement>('s-import')).click();
  $('s-import').onchange = async (ev) => {
    const f = (ev.target as HTMLInputElement).files?.[0];
    if (!f) return;
    try {
      rememberResults(importResultsJson(await f.text(), f.name));
      status.textContent = `${state.results.length} results imported.`;
      showDetails();
    } catch (error) {
      status.textContent = (error as Error).message;
    } finally {
      (ev.target as HTMLInputElement).value = '';
    }
  };
  function downloadResults(format: 'csv' | 'json'): void {
    if (!state.results.length) {
      status.innerHTML = '<div class="status warn">Run scoring or import results before exporting.</div>';
      return;
    }
    const includeOriginal = $<HTMLInputElement>('s-include-original').checked;
    if (format === 'csv') {
      downloadResultsCsv(state.results, { includeOriginal });
    } else {
      downloadBlob('results.json', exportResultsJson(state.results, includeOriginal), 'application/json');
    }
  }
  $('s-dictionary').onclick = () => downloadDictionary();
  $('s-export-csv').onclick = () => downloadResults('csv');
  $('s-export').onclick = () => downloadResults('json');
  $('s-clear-cache').onclick = async () => {
    await cacheClear();
    status.innerHTML = `<div class="status ok">Cache cleared.</div>`;
  };

  let ctrl: ReturnType<typeof makeController> | null = null;
  cancelB.onclick = () => ctrl?.cancel();

  runB.onclick = async () => {
    refreshScoringRows(host);
    if (!state.rows.length || !rowLimit.checkValidity()) {
      status.textContent = $('s-row-hint').textContent;
      rowLimit.focus();
      return;
    }
    const total = rowLimit.value === '' ? state.rows.length : rowLimit.valueAsNumber;
    const low = lowI.valueAsNumber;
    const high = highI.valueAsNumber;
    const N = sampleSize.valueAsNumber;
    if (!lowI.checkValidity() || !highI.checkValidity() || low > high) {
      status.textContent = 'Choose intent score thresholds from 0 to 100 with the lower threshold at or below the upper threshold.';
      return;
    }
    if (!sampleSize.checkValidity()) {
      status.textContent = `Choose a whole number from 0 to ${total} for the position bias sample size.`;
      return;
    }
    const selectedRows = state.rows.slice(0, total);
    state.N = N;
    state.thresholds = { low, high };
    state.invertAbc = orderSel.value === 'cba';
    const customText = custom.value.trim();
    state.customSystem = customText || null;
    if (customText) {
      const h = (await sha256(customText)).slice(0, 10);
      state.customSystemVersion = `v1-custom-${h}`;
    } else {
      state.customSystemVersion = 'v1';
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
    rowLimit.disabled = true;
    const sampled = samplePositions(total, N);
    bar.style.width = '0%'; txt.textContent = `0 / ${total}`;
    const promptDigit = state.customSystem ?? v1Prompt;
    const promptAbc = abcPrompt;
    const order: 'abc' | 'cba' = state.invertAbc ? 'cba' : 'abc';
    const run: ScoringRunDetails = {
      dataset: state.dataset,
      provider: settings.provider ?? 'openai',
      model: settings.model,
      thresholds: { low, high },
      fusionParams: { ...DEFAULT_FUSION_PARAMS }, mu: DEFAULT_MU, fusionValidated: FUSION_VALIDATED,
      abcOrder: order, rowsToScore: total, N, top_logprobs: settings.topLogprobs ?? MAX_TOP_LOGPROBS,
      logprobs: true, max_tokens: 1,
      temperature: 0
    };

    const tasks: (() => Promise<RowResult>)[] = selectedRows.map((r, index) => async () => {
      const result: RowResult = {
        status: 'ok',
        id: r.id,
        excerpt: r.anonymised.slice(0, 80).replace(/\s+/g, ' '),
        textAnonymised: r.anonymised,
        textOriginal: r.rawText,
        run,
        label: r.label,
        label2: r.label2
      };
      async function scoreLetters(letterOrder: 'abc' | 'cba'): Promise<AbcResult> {
        const key = await cacheKey({
          text: r.anonymised, model: settings.model, baseUrl: settings.baseUrl, topLogprobs: run.top_logprobs,
          promptVersion: 'abc', method: 'abc', order: letterOrder
        });
        const cached = await cacheGet<AbcResult>(key);
        if (cached) return cached;
        const response = await chatCompletion(settings, [
          { role: 'system', content: buildAbcPrompt(promptAbc, letterOrder) },
          { role: 'user', content: `<conversation>\n${r.anonymised}\n</conversation>` }
        ]);
        const prediction = abcFromLogprobs(response.topLogprobs, letterOrder);
        await cachePut(key, prediction);
        return prediction;
      }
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
          dResult = scoreFromDigits(dResult.probs, run.thresholds);
        }
        result.digit = dResult;
        result.abc = await scoreLetters(order);
      } catch (e) {
        result.status = failureStatus(e);
        result.error = (e as Error).message;
      }

      result.fusion = fuseCascade(result.digit, result.abc, run.fusionParams);

      if (sampled.has(index)) {
        if (!result.abc || ctrl?.cancelled()) {
          result.biasStatus = result.status === 'invalid' ? 'invalid' : 'error';
          result.biasError = result.error ?? 'Position bias check cancelled.';
        } else {
          try {
            const opposite = await scoreLetters(order === 'abc' ? 'cba' : 'abc');
            result.biasClass = opposite.classPredicted;
            result.biasStatus = 'ok';
          } catch (e) {
            result.biasStatus = failureStatus(e);
            result.biasError = (e as Error).message;
          }
        }
      }
      return result;
    });

    const out = await runLimited(tasks, settings.concurrency, (done, t) => {
      const pct = Math.round((100 * done) / t);
      bar.style.width = pct + '%'; txt.textContent = `${done} / ${t}`;
    }, ctrl);

    rememberResults(out.filter((r): r is RowResult => !(r instanceof Error)));
    const invalid = state.results.filter(row => row.status === 'invalid').length;
    const errors = state.results.filter(row => row.status === 'error').length;
    status.innerHTML = `<div class="status ${invalid || errors ? 'warn' : 'ok'}">
      ${state.results.length - invalid - errors} scored, ${invalid} invalid, ${errors} errors.
    </div>`;
    runB.disabled = false; cancelB.disabled = true;
    rowLimit.disabled = false;
    refreshScoringRows(host);
    showDetails();
  };

  showDetails();
  function showDetails(): void {
    $('s-bias').innerHTML = biasSummary(state.results);
    const first = state.results[0];
    sample.style.display = first ? '' : 'none';
    if (first) {
      if (first.status !== 'ok') {
        const message = document.createElement('div');
        message.className = 'status err';
        message.textContent = first.error ?? first.status;
        sampleBody.innerHTML = fieldLabel('error');
        sampleBody.append(message);
      } else {
        sampleBody.innerHTML = `<div class="kv">
          <div class="k">${fieldLabel('id')}</div><div data-id></div>
          <div class="k">${fieldLabel('status')}</div><div>${first.status}</div>
          <div class="k">${fieldLabel('excerpt')}</div><div data-excerpt></div>
        </div>${methodDetails(first)}`;
        sampleBody.querySelector('[data-id]')!.textContent = first.id;
        sampleBody.querySelector('[data-excerpt]')!.textContent = first.excerpt;
      }
    }
  }
}

function failureStatus(error: unknown): 'invalid' | 'error' {
  if (error instanceof InvalidConversationError) return 'invalid';
  if (error instanceof LlmError && error.kind === 'nologprobs' && !error.status) return 'invalid';
  return 'error';
}

function buildAbcPrompt(base: string, order: 'abc' | 'cba'): string {
  if (order === 'abc') return base;
  // Keep the same descriptions and instructions, with the hot option first and cold last.
  return base.replace(/^(A = cold[^]*?)^(B = warm[^]*?)^(C = hot[^]*?)(?=\r?\n\r?\n)/m,
    (_, cold: string, warm: string, hot: string) =>
      hot.replace('C = hot', 'A = hot') + '\n' + warm + cold.trimEnd().replace('A = cold', 'C = cold'));
}
