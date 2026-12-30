import { addFormHelp, fieldLabel } from './help';
import { biasSummary, methodDetails } from './methodDetails';
import { PROTOCOL } from '../protocol';
import { samplePositions } from '../positionBias';
import { MAX_TOP_LOGPROBS } from '../providers';
/** « Scoring » tab: run both methods, show progress, cache results. */
import { digitDiagnostics, requestDigit } from '../digitRequest';
import { abcOutputRule, mountPromptEditors, promptEditors } from './promptEditors';
import { chatCompletion, LlmError, validateLlmSettings, type ChatResponse } from '../llm';
import { cacheGet, cacheKey, cachePut, cacheClear, sha256 } from '../cache';
import { makeController, runLimited } from '../queue';
import { DEFAULT_FUSION_PARAMS, FUSION_VALIDATED, fuseCascade } from '../fusion';
import { abcFromLogprobs, InvalidConversationError, scoreFromDigits } from '../scoring';
import type { AbcResult, DigitResult, RowResult, ScoringRunDetails } from '../types';
import { downloadBlob } from '../csv';
import { downloadDictionary, downloadResultsCsv, exportResultsJson, importResultsJson } from '../resultExport';
import { rememberResults, state } from './state';

/** The Data tab can replace the loaded rows while the Scoring form stays mounted. */
export function refreshScoringRows(host: HTMLElement, refreshDetails = true): void {
  const limit = host.querySelector<HTMLInputElement>('#s-row-limit')!;
  if (limit.disabled) return;
  const available = state.rows.length;
  if (refreshDetails) showDetails(host);
  const imported = !!state.predictions;
  host.querySelector<HTMLButtonElement>('#s-run')!.disabled = imported && !available;
  for (const button of host.querySelectorAll<HTMLButtonElement>('#s-export, #s-export-csv')) button.disabled = imported;
  limit.max = String(available);
  const count = limit.value === '' ? available : limit.valueAsNumber;
  const valid = limit.validity.valid;
  const eligible = state.rows.slice(0, valid ? count : available).filter(row => !row.inputError && row.anonymised.trim());
  host.querySelector<HTMLInputElement>('#s-bias-n')!.max = String(eligible.length);
  const hint = host.querySelector('#s-row-hint')!;
  if (!available && imported) hint.textContent = 'Your imported predictions are in Results. Load new conversations in Data to run scoring.';
  else if (!available) hint.textContent = 'Load conversations in the Data tab first.';
  else if (!valid) hint.textContent = `Enter a whole number from 1 to ${available} or leave blank for all rows.`;
  else hint.textContent = count === available
    ? `All ${available} loaded rows will be scored.`
    : `Only the first ${count} of ${available} loaded rows will be scored. Clear this field to score all rows.`;
}

export function renderScoring(host: HTMLElement): void {
  host.innerHTML = `
    <section class="tab" data-tab="scoring">
      <h2 data-ui-fr="Évaluation">Scoring</h2>

      <div class="panel">
        <h3 data-ui-fr="Prompts et options">Prompts and options</h3>
        <div class="grid">
          <div>
            <label data-ui-fr="Ordre A/B/C">A/B/C order</label>
            <select id="s-order">
              <option value="abc">A=cold, B=warm, C=hot (default)</option>
              <option value="cba">C=cold, B=warm, A=hot (bias test)</option>
            </select>
          </div>
          <div>
            <label for="s-bias-n" data-ui-fr="Taille de l’échantillon pour le biais de position (N)">Position bias sample size (N)</label>
            <input id="s-bias-n" type="number" min="0" step="1" value="0" required />
            <small>Use 0 to skip the check. Each sampled row may need one extra call.</small>
          </div>
        </div>
        <p>Method 1 adds the probabilities of digits 1–3 for cold, 4–6 for warm and 7–9 for hot.
          The largest total determines the class and its percentage is the score. Neighboring classes use soft voting. Opposite classes go to review.</p>
        <p>${fieldLabel('fusion', 'Fusion for new runs')} · ${fieldLabel('w')} ${DEFAULT_FUSION_PARAMS.w}
          ${!FUSION_VALIDATED ? ' · Provisional settings pending validation' : ''}
          · Adjust weights on the Results page.
        </p>
        <p data-ui-fr="Les deux prompts déduisent le domaine et les rôles ambigus du contexte. Ils suivent la motivation du client au fil de l’échange et évaluent sa disposition à agir à la fin. Les offres du conseiller ou du chatbot servent de contexte.">Both prompts use context to identify the domain and resolve unclear speaker roles. They track the customer’s motivation throughout the conversation and rate their readiness to act at the end. Sales and chatbot messages provide context.</p>
        ${promptEditors}
      </div>

      <div class="panel">
        <h3 data-ui-fr="Exécution">Execution</h3>
        <div class="row">
          <div class="shrink">
            <label for="s-row-limit" data-ui-fr="Lignes à évaluer">Rows to score</label>
            <input id="s-row-limit" type="number" min="1" step="1" placeholder="All loaded rows" aria-describedby="s-row-hint" />
          </div>
          <small id="s-row-hint" role="status"></small>
        </div>
        <div class="row">
          <button id="s-run" data-ui-fr="Lancer l’évaluation">Start scoring</button>
          <button id="s-cancel" class="secondary" disabled data-ui-fr="Annuler">Cancel</button>
          <button id="s-clear-cache" class="secondary" data-ui-fr="Vider le cache">Clear cache</button>
          <button id="s-export-csv" class="secondary" data-ui-fr="Exporter le CSV détaillé">Export detailed CSV</button>
          <button id="s-dictionary" class="secondary" data-ui-fr="Dictionnaire des données (CSV)">Data dictionary CSV</button>
          <button id="s-export" class="secondary" data-ui-fr="Exporter le JSON">Export JSON</button>
          <input id="s-import" data-help-key="importResults" type="file" accept=".json" hidden />
          <button id="s-import-btn" class="secondary" type="button" data-ui-fr="Importer un JSON">Import JSON</button>
        </div>
        <p class="guide-note" data-ui-fr="Après l’évaluation, enregistrez les résultats avec « Exporter le JSON ». Pour les consulter sans nouvel appel au modèle, cliquez sur « Importer un JSON », puis ouvrez « Résultats ».">After scoring, save the run with Export JSON. To reopen it without calling the model, use Import JSON and open Results.</p>
        <label class="checkbox-label">
          <input id="s-include-original" type="checkbox" /> <span data-ui-fr="Inclure le texte original des conversations dans les exports">Include original conversation text in exports</span>
        </label>
        <div style="margin-top:12px">
          <div class="progress"><div id="s-progress-bar" style="width:0%"></div></div>
          <div id="s-progress-txt" style="font-size:12px;color:var(--muted);margin-top:4px"></div>
        </div>
        <div id="s-status"></div>
      </div>

      <div id="s-bias"></div>
      <div id="s-sample" class="panel" style="display:none">
        <h3 data-ui-fr="Détail de la première ligne">Detail — first row</h3>
        <div id="s-sample-body"></div>
      </div>
    </section>
  `;

  const $ = <T extends HTMLElement>(id: string) => host.querySelector('#' + id) as T;
  const orderSel = $<HTMLSelectElement>('s-order');
  const readPrompts = mountPromptEditors(host);
  const runB = $<HTMLButtonElement>('s-run');
  const cancelB = $<HTMLButtonElement>('s-cancel');
  const bar = $<HTMLDivElement>('s-progress-bar');
  const txt = $<HTMLDivElement>('s-progress-txt');
  const status = $<HTMLDivElement>('s-status');

  const rowLimit = $<HTMLInputElement>('s-row-limit');
  const sampleSize = $<HTMLInputElement>('s-bias-n');
  addFormHelp(host, {
    's-order': 'order',
    's-row-limit': 'rowsToScore', 's-bias-n': 'N', 's-custom': 'customSystem', 's-custom-abc': 'customAbc', 's-include-original': 'includeOriginal'
  });
  sampleSize.value = String(state.N);
  rowLimit.oninput = () => refreshScoringRows(host, false);
  refreshScoringRows(host);
  orderSel.value = state.invertAbc ? 'cba' : 'abc';

  $('s-import-btn').onclick = () => ($<HTMLInputElement>('s-import')).click();
  $('s-import').onchange = async (ev) => {
    const f = (ev.target as HTMLInputElement).files?.[0];
    if (!f) return;
    try {
      rememberResults(importResultsJson(await f.text(), f.name));
      const invalid = state.results.filter(row => row.status === 'invalid' || row.status === 'invalid_output').length;
      status.textContent = `${state.results.length} results imported. Method 1 and fusion were recalculated using saved probabilities for digits 1–9.` +
        (invalid ? ` Invalid rows: ${invalid}. See Results for details.` : '');
      refreshScoringRows(host);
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
    const N = sampleSize.valueAsNumber;
    if (!sampleSize.checkValidity()) {
      status.textContent = `Choose a whole number from 0 to ${sampleSize.max} for the position bias sample size.`;
      return;
    }
    const selectedRows = state.rows.slice(0, total);
    state.N = N;
    state.invertAbc = orderSel.value === 'cba';
    let prompts: ReturnType<typeof readPrompts>;
    const settings = { ...state.connection.settings };
    try {
      prompts = readPrompts(state.invertAbc || N > 0);
      if (selectedRows.some(r => !r.inputError && r.anonymised.trim())) validateLlmSettings(settings);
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
    bar.style.width = '0%'; txt.textContent = `0 / ${total}`;
    const promptDigit = prompts.digit;
    const diagnostics = digitDiagnostics();
    const order = state.invertAbc ? 'cba' : 'abc';
    const opposite = order === 'abc' ? 'cba' : 'abc';
    const fingerprints = await Promise.all([promptDigit, prompts.abc, prompts.cba].map(sha256)).catch(() => null);
    if (!fingerprints) {
      runB.disabled = false; cancelB.disabled = true; rowLimit.disabled = false;
      status.textContent = 'Could not fingerprint prompts. Use HTTPS or localhost and try again.';
      return;
    }
    const [digitPromptHash, abcHash, cbaHash] = fingerprints;
    const hashes = { abc: abcHash, cba: cbaHash };
    const run: ScoringRunDetails = {
      scoringVersion: PROTOCOL.scoringVersion, digitPromptHash, abcPromptHash: hashes[order], biasSeed: PROTOCOL.seed,
      dataset: state.dataset,
      provider: settings.provider ?? 'openai',
      model: settings.model,
      fusionParams: { ...DEFAULT_FUSION_PARAMS }, fusionValidated: FUSION_VALIDATED,
      abcOrder: order, rowsToScore: total, N, top_logprobs: MAX_TOP_LOGPROBS,
      abcTopLogprobs: settings.topLogprobs ?? MAX_TOP_LOGPROBS,
      logprobs: true, max_tokens: 1,
      temperature: 0
    };

    // One queue slot per provider request. A failed method cannot prevent the other from running.
    const results = selectedRows.map((r): RowResult => {
      const error = r.inputError || (!r.anonymised.trim() ? 'Empty conversation.' : undefined);
      return {
        id: r.id, status: error ? 'invalid' : 'ok', error,
        excerpt: r.anonymised.slice(0, 80).replace(/\s+/g, ' '),
        textAnonymised: r.anonymised, textOriginal: r.rawText,
        run, label: r.label, label2: r.label2
      };
    });
    const eligible = results.filter(r => r.status === 'ok');
    const sampled = samplePositions(eligible.length, Math.min(eligible.length, N), run.biasSeed);
    let done = total - eligible.length;
    const tasks: (() => Promise<void>)[] = [];
    for (const [index, row] of eligible.entries()) {
      const common = { text: row.textAnonymised, model: settings.model, baseUrl: settings.baseUrl, topLogprobs: run.top_logprobs };
      const request = (prompt: string) => chatCompletion(settings, [
        { role: 'system', content: prompt },
        { role: 'user', content: `<conversation>\n${row.textAnonymised}\n</conversation>\n\n${abcOutputRule}` }
      ]);
      async function digits() {
        const key = await cacheKey({ ...common, method: 'digit', promptVersion: PROTOCOL.scoringVersion + digitPromptHash });
        const cached = await cacheGet<{ result: DigitResult; version?: string }>(key);
        if (cached) {
          row.digit = scoreFromDigits(cached.result.probs);
          row.digitModelVersion = cached.version;
          return;
        }
        const prediction = await requestDigit(settings, promptDigit, row.textAnonymised, diagnostics, () => !!ctrl?.cancelled());
        if (!prediction) {
          row.status = 'invalid_output';
          row.error = ['Method 1 — invalid_output: no digit 1–9 with a usable log probability after 3 attempts. Manual review required.', row.error].filter(Boolean).join(' ');
          return;
        }
        row.digitModelVersion = modelVersion(prediction.response);
        row.digit = prediction.result;
        await cachePut(key, { result: row.digit, version: row.digitModelVersion });
      }
      async function letters(letterOrder: 'abc' | 'cba') {
        const key = await cacheKey({ ...common, topLogprobs: run.abcTopLogprobs, method: 'abc', promptVersion: hashes[letterOrder], order: letterOrder });
        const cached = await cacheGet<{ result: AbcResult; version?: string }>(key);
        if (cached) return cached;
        const response = await request(prompts[letterOrder]);
        const value = { result: abcFromLogprobs(response.topLogprobs, letterOrder), version: modelVersion(response) };
        await cachePut(key, value);
        return value;
      }
      let finished = 0;
      function schedule(method: string, execute: () => Promise<void>) {
        tasks.push(async () => {
          try {
            await execute();
          } catch (error) {
            if (row.status !== 'error' && row.status !== 'invalid_output') row.status = failureStatus(error);
            row.error = [row.error, `${method} — ${(error as Error).message}`].filter(Boolean).join(' ');
          } finally {
            if (++finished === 2) done++;
          }
        });
      }
      schedule('Method 1', digits);
      schedule('Method 2', async () => {
        try {
          const main = await letters(order);
          row.abc = main.result;
          row.abcModelVersion = main.version;
        } catch (error) {
          if (sampled.has(index)) {
            row.biasStatus = failureStatus(error);
            row.biasError = (error as Error).message;
          }
          throw error;
        }
        if (!sampled.has(index) || ctrl?.cancelled()) return;
        try {
          row.biasClass = (await letters(opposite)).result.classPredicted;
          row.biasStatus = 'ok';
        } catch (error) {
          row.biasStatus = failureStatus(error);
          row.biasError = (error as Error).message;
        }
      });
    }
    const progress = () => {
      bar.style.width = `${Math.round(100 * done / total)}%`;
      txt.textContent = `${done} / ${total}`;
    };
    progress();
    await runLimited(tasks, settings.concurrency, progress, ctrl);
    for (const row of results) {
      if (row.status === 'ok' && (!row.digit || !row.abc)) {
        row.status = 'error';
        row.error = 'Scoring cancelled before both methods completed.';
      }
      row.fusion = fuseCascade(row.digit, row.abc, run.fusionParams);
    }
    const { totalCalls, invalidTop1WithValidDigits, totalFailures } = diagnostics.counts;
    console.info('[Method 1] Run totals', diagnostics.counts);
    rememberResults(results);
    const invalid = state.results.filter(row => row.status === 'invalid' || row.status === 'invalid_output').length;
    const errors = state.results.filter(row => row.status === 'error').length;
    status.innerHTML = `<div class="status ${invalid || errors ? 'warn' : 'ok'}">
      ${state.results.length - invalid - errors} scored, ${invalid} invalid, ${errors} errors.
      <br>Method 1 · ${totalCalls} API calls · ${invalidTop1WithValidDigits} non-digit first choices with usable digits · ${totalFailures} failed after retries.
    </div>`;
    runB.disabled = false; cancelB.disabled = true;
    rowLimit.disabled = false;
    refreshScoringRows(host);
  };
}

function showDetails(host: HTMLElement): void {
  const sample = host.querySelector<HTMLElement>('#s-sample')!;
  const sampleBody = host.querySelector<HTMLElement>('#s-sample-body')!;
  host.querySelector('#s-bias')!.innerHTML = biasSummary(state.results);
  const first = state.results[0];
  sample.style.display = first ? '' : 'none';
  if (!first) {
    sampleBody.replaceChildren();
    return;
  }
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
    </div><div id="s-calculation">${methodDetails(first)}</div>`;
    sampleBody.querySelector('[data-id]')!.textContent = first.id;
    sampleBody.querySelector('[data-excerpt]')!.textContent = first.excerpt;
  }
}

function modelVersion(response: ChatResponse): string | undefined {
  const raw = response.raw;
  if (!raw || typeof raw !== 'object') return;
  const version = 'modelVersion' in raw ? raw.modelVersion : 'model' in raw ? raw.model : undefined;
  return typeof version === 'string' ? version : undefined;
}

function failureStatus(error: unknown): 'invalid' | 'error' {
  if (error instanceof InvalidConversationError) return 'invalid';
  if (error instanceof LlmError && error.kind === 'nologprobs' && !error.status) return 'invalid';
  return 'error';
}
