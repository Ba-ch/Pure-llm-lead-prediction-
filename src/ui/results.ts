/** « Résultats » tab: table, histogram, metrics with bootstrap CI, comparisons. */
import { Chart, registerables } from 'chart.js';
import { bootstrapCI, pairedBootstrapDiff } from '../bootstrap';
import { accuracy, auc, brier, confusionMatrix, ece, kappaQuadratic, macroF1, rawAgreement, reliability } from '../metrics';
import type { ClassName, FusionRule, RowResult } from '../types';
import { CLASSES } from '../types';
import { fuse } from '../scoring';
import { downloadBlob } from '../csv';
import { parseConversation } from '../parse';
import { exportResultsCsv } from '../resultExport';
import { state } from './state';

Chart.register(...registerables);

export function renderResults(host: HTMLElement): void {
  console.log('[Results] render called, state.results.length =', state.results.length);
  if (!state.results.length) {
    host.innerHTML = `
      <section class="tab" data-tab="results">
        <h2>Results</h2>
        <div class="panel">
          <div class="status warn">No results yet. Run scoring first in the Scoring tab.</div>
        </div>
      </section>
    `;
    return;
  }

  console.log('[Results] rendering', state.results.length, 'results');

  host.innerHTML = `
    <section class="tab" data-tab="results">
      <h2>Results</h2>

      <div class="panel">
        <div class="status warn">
          Exploratory evaluation: sample typically small, intervals via bootstrap.
          Do not tune prompts then re-evaluate on same data. No threshold is auto-optimized (33/66 reference).
        </div>
      </div>

      <div class="panel">
        <h3>Results table</h3>
        <div class="row">
          <button id="r-download">Download CSV</button>
          <button id="r-download-details" class="secondary">Download detailed CSV</button>
          <span id="r-count" class="shrink" style="align-self:center;color:var(--muted)"></span>
        </div>
        <label class="checkbox-label">
          <input id="r-include-original" type="checkbox" /> Include original conversation text in the detailed CSV
        </label>
        <div class="table-wrap" id="r-table"></div>
      </div>

      <div class="panel">
        <h3>Distributions</h3>
        <div class="grid">
          <div><div class="chart-wrap"><canvas id="r-hist"></canvas></div></div>
          <div><div class="chart-wrap"><canvas id="r-classes"></canvas></div></div>
        </div>
      </div>

      <div id="r-eval"></div>
      <dialog id="r-conversation" class="conversation-dialog" aria-labelledby="r-conversation-title">
        <div class="conversation-heading">
          <h3 id="r-conversation-title"></h3>
          <form method="dialog"><button class="secondary" autofocus>Close</button></form>
        </div>
        <h4>Conversation as scored</h4>
        <div id="r-conversation-body"></div>
        <details id="r-conversation-original" hidden>
          <summary>Original conversation</summary>
          <pre></pre>
        </details>
      </dialog>
    </section>
  `;

  const $ = <T extends HTMLElement>(id: string) => host.querySelector('#' + id) as T;
  const rows = state.results;
  const results = rows.filter(r => !r.error);
  const count = $<HTMLSpanElement>('r-count');
  count.textContent = `${results.length} scored, ${state.results.length - results.length} errors`;

  // Table
  const table = $<HTMLDivElement>('r-table');
  table.innerHTML = renderTable(rows);
  table.onclick = event => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>('button[data-conversation]');
    if (!button) return;
    const row = rows[Number(button.dataset.conversation)];
    if (row) showConversation($<HTMLDialogElement>('r-conversation'), row);
  };

  // Download
  $('r-download').onclick = () => downloadBlob('results.csv', exportResultsCsv(rows));
  $('r-download-details').onclick = () => {
    const includeOriginal = $<HTMLInputElement>('r-include-original').checked;
    downloadBlob('results-detailed.csv', exportResultsCsv(rows, { includeOriginal }));
  };

  try {
    console.log('[Results] Starting chart rendering');
    // Histogram of digit scores
    const scores = results.filter(r => r.digit).map(r => r.digit!.score);
    console.log('[Results] Histogram: ', scores.length, 'scores found');
    const bins = new Array(10).fill(0);
    for (const s of scores) {
      const b = Math.min(9, Math.floor(s / 10));
      bins[b]++;
    }
    const histCanvas = $<HTMLCanvasElement>('r-hist');
    console.log('[Results] histCanvas found:', !!histCanvas);
    if (histCanvas) {
      new Chart(histCanvas, {
        type: 'bar',
        data: {
          labels: bins.map((_, i) => `${i*10}-${i*10+10}`),
          datasets: [{ label: 'Scores 0-100', data: bins, backgroundColor: '#58a6ff' }]
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { title: { display: true, text: 'Score histogram' } } }
      });
    }

    // Class distribution
    const counts: Record<ClassName, number> = { cold: 0, warm: 0, hot: 0 };
    const countsAbc: Record<ClassName, number> = { cold: 0, warm: 0, hot: 0 };
    for (const r of results) {
      if (r.digit) counts[r.digit.classPredicted]++;
      if (r.abc)   countsAbc[r.abc.classPredicted]++;
    }
    const classCanvas = $<HTMLCanvasElement>('r-classes');
    console.log('[Results] classCanvas found:', !!classCanvas);
    if (classCanvas) {
      new Chart(classCanvas, {
        type: 'bar',
        data: {
          labels: ['cold', 'warm', 'hot'],
          datasets: [
            { label: 'Method 1 (0-9)', data: CLASSES.map(c => counts[c]), backgroundColor: '#58a6ff' },
            { label: 'Method 2 (A/B/C)', data: CLASSES.map(c => countsAbc[c]), backgroundColor: '#e3b341' }
          ]
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { title: { display: true, text: 'Predicted classes' } } }
      });
    }
  } catch (err) {
    console.error('[Results] Chart rendering error:', err);
    const statusDiv = host.querySelector('div[id="r-eval"]');
    if (statusDiv) {
      statusDiv.innerHTML = `<div class="panel"><div class="status err">Chart error: ${(err as Error).message}. Check browser console.</div></div>`;
    }
  }

  // Evaluation panel if labels present
  const withLabels = results.filter(r => r.label);
  console.log('[Results] Labels found in', withLabels.length, 'of', results.length, 'results');
  if (!withLabels.length) {
    console.log('[Results] No labels - skipping evaluation metrics');
    return;
  }

  const evalHost = $<HTMLDivElement>('r-eval');
  console.log('[Results] evalHost found:', !!evalHost);
  try {
    evalHost.appendChild(buildEvalPanel(withLabels));
    console.log('[Results] Evaluation panel rendered successfully');
  } catch (err) {
    console.error('[Results] Error building eval panel:', err);
    evalHost.innerHTML = `<div class="panel"><div class="status err">Evaluation error: ${(err as Error).message}</div></div>`;
  }
}

function renderTable(results: readonly RowResult[]): string {
  const head = `<table><thead><tr>
    <th>id</th><th>Conversation</th>
    <th class="num">score</th><th>class</th><th class="num">conf.</th>
    <th class="num">p_cold</th><th class="num">p_warm</th><th class="num">p_hot</th>
    <th>A/B/C</th><th>agree</th><th class="num">gap</th><th>final</th><th>label</th>
  </tr></thead><tbody>`;
  const rows = results.map((r, index) => {
    const id = esc(r.id);
    const conversation = `<td>
      <div class="excerpt">${esc(r.excerpt ?? '')}</div>
      <button type="button" class="conversation-button" data-conversation="${index}" aria-haspopup="dialog" aria-label="View conversation for row ${id}">View conversation</button>
    </td>`;
    if (r.error) return `<tr><td>${id}</td>${conversation}<td colspan="11" class="status err">${esc(r.error)}</td></tr>`;
    const d = r.digit!, a = r.abc!, f = r.fusion!;
    return `<tr>
      <td>${id}</td>
      ${conversation}
      <td class="num">${d.score.toFixed(1)}</td>
      <td><span class="chip ${d.classPredicted}">${d.classPredicted}</span></td>
      <td class="num">${(d.confidence * 100).toFixed(0)}%</td>
      <td class="num">${(a.pCold * 100).toFixed(0)}%</td>
      <td class="num">${(a.pWarm * 100).toFixed(0)}%</td>
      <td class="num">${(a.pHot * 100).toFixed(0)}%</td>
      <td><span class="chip ${a.classPredicted}">${a.classPredicted}</span></td>
      <td><span class="chip ${f.agree ? 'agree' : 'disagree'}">${f.agree ? 'yes' : 'no'}</span></td>
      <td class="num">${f.gap}</td>
      <td><span class="chip ${f.finalClass === 'review' ? 'review' : f.finalClass}">${f.finalClass}</span></td>
      <td>${r.label ? `<span class="chip ${r.label}">${r.label}</span>` : ''}</td>
    </tr>`;
  }).join('');
  return head + rows + '</tbody></table>';
}

function showConversation(dialog: HTMLDialogElement, row: RowResult): void {
  dialog.querySelector('#r-conversation-title')!.textContent = `Conversation for row ${row.id}`;
  const body = dialog.querySelector('#r-conversation-body')!;
  const turns = parseConversation(row.textAnonymised ?? '');
  if (turns.length) {
    const transcript = document.createElement('ol');
    transcript.className = 'conversation-turns';
    for (const turn of turns) {
      const item = document.createElement('li');
      const role = document.createElement('strong');
      role.textContent = turn.role === 'bot' ? 'Bot' : 'User';
      const message = document.createElement('p');
      message.textContent = turn.content;
      item.append(role, message);
      transcript.append(item);
    }
    body.replaceChildren(transcript);
  } else {
    body.textContent = 'No transcript used for scoring is available for this row.';
  }
  const original = dialog.querySelector<HTMLDetailsElement>('#r-conversation-original')!;
  original.open = false;
  original.hidden = !row.textOriginal || row.textOriginal === row.textAnonymised;
  original.querySelector('pre')!.textContent = original.hidden ? '' : row.textOriginal ?? '';
  dialog.showModal();
}

function esc(s: string): string {
  return s.replace(/[<>&"]/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c] as string));
}

function buildEvalPanel(results: RowResult[]): HTMLElement {
  const panel = document.createElement('div');
  panel.className = 'panel';
  const n = results.length;

  // Primary target: hot vs non-hot
  const y: (0 | 1)[] = results.map(r => r.label === 'hot' ? 1 : 0);
  const sDigit = results.map(r => r.digit!.score / 100);
  const sAbc = results.map(r => r.abc!.pHot);

  // Per-method predicted classes
  const predD = results.map(r => r.digit!.classPredicted);
  const predA = results.map(r => r.abc!.classPredicted);
  const truth = results.map(r => r.label!);

  // Bootstrap CIs
  const aucDigit = bootstrapCI(n, idx => auc(indexed(sDigit, idx), indexed(y, idx) as (0|1)[]));
  const aucAbc = bootstrapCI(n, idx => auc(indexed(sAbc, idx), indexed(y, idx) as (0|1)[]));
  const brierDigit = bootstrapCI(n, idx => brier(indexed(sDigit, idx), indexed(y, idx) as (0|1)[]));
  const brierAbc = bootstrapCI(n, idx => brier(indexed(sAbc, idx), indexed(y, idx) as (0|1)[]));
  const eceDigit = bootstrapCI(n, idx => ece(indexed(sDigit, idx), indexed(y, idx) as (0|1)[]));
  const eceAbc = bootstrapCI(n, idx => ece(indexed(sAbc, idx), indexed(y, idx) as (0|1)[]));
  const accD = bootstrapCI(n, idx => accuracy(indexed(truth, idx), indexed(predD, idx)));
  const accA = bootstrapCI(n, idx => accuracy(indexed(truth, idx), indexed(predA, idx)));
  const f1D = bootstrapCI(n, idx => macroF1(indexed(truth, idx), indexed(predD, idx)));
  const f1A = bootstrapCI(n, idx => macroF1(indexed(truth, idx), indexed(predA, idx)));

  // Paired diffs
  const diffAuc = pairedBootstrapDiff(n,
    idx => auc(indexed(sDigit, idx), indexed(y, idx) as (0|1)[]),
    idx => auc(indexed(sAbc, idx), indexed(y, idx) as (0|1)[]));
  const diffF1 = pairedBootstrapDiff(n,
    idx => macroF1(indexed(truth, idx), indexed(predD, idx)),
    idx => macroF1(indexed(truth, idx), indexed(predA, idx)));

  // Fusion rules
  const rules: FusionRule[] = ['digit', 'mostConfident', 'agreement'];
  const fusionRows = rules.map(rule => {
    const preds = results.map(r => fuse(r.digit, r.abc, rule).finalClass);
    const kept = preds.map((p, i) => ({ p, i })).filter(x => x.p !== 'review');
    const subTruth = kept.map(x => truth[x.i]);
    const subPred = kept.map(x => x.p as ClassName);
    const nKept = kept.length;
    const reviewRate = (n - nKept) / n;
    const accCI = nKept ? bootstrapCI(nKept, idx => accuracy(indexed(subTruth, idx), indexed(subPred, idx))) : { mean: NaN, lo: NaN, hi: NaN };
    const f1CI = nKept ? bootstrapCI(nKept, idx => macroF1(indexed(subTruth, idx), indexed(subPred, idx))) : { mean: NaN, lo: NaN, hi: NaN };
    return { rule, nKept, reviewRate, accCI, f1CI };
  });

  // Confusion matrices
  const cmD = confusionMatrix(truth, predD);
  const cmA = confusionMatrix(truth, predA);

  // Reliability
  const relD = reliability(sDigit, y, 10);
  const relA = reliability(sAbc, y, 10);

  // Dual-annotator agreement
  const withLabel2 = results.filter(r => r.label2) as (RowResult & { label2: ClassName; label: ClassName })[];
  let dualPanel = '';
  if (withLabel2.length) {
    const t1 = withLabel2.map(r => r.label);
    const t2 = withLabel2.map(r => r.label2);
    const kappa = kappaQuadratic(t1, t2);
    const agree = rawAgreement(t1, t2);
    dualPanel = `
      <div class="panel">
        <h3>Inter-rater agreement (${withLabel2.length} rows with label_2)</h3>
        <div class="metrics-grid">
          <div class="metric-card"><div class="label">weighted kappa (quadratic)</div><div class="value">${kappa.toFixed(3)}</div></div>
          <div class="metric-card"><div class="label">raw agreement</div><div class="value">${(agree * 100).toFixed(1)}%</div></div>
        </div>
      </div>`;
  }

  panel.innerHTML = `
    <h3>Evaluation vs. label — primary target hot vs non-hot</h3>
    <div class="metrics-grid">
      ${metric('AUC (method 1)', aucDigit)}
      ${metric('AUC (method 2)', aucAbc)}
      ${metric('Brier (method 1)', brierDigit)}
      ${metric('Brier (method 2)', brierAbc)}
      ${metric('ECE (method 1)', eceDigit)}
      ${metric('ECE (method 2)', eceAbc)}
      ${metric('Accuracy 3 classes (method 1)', accD)}
      ${metric('Accuracy 3 classes (method 2)', accA)}
      ${metric('Macro-F1 3 classes (method 1)', f1D)}
      ${metric('Macro-F1 3 classes (method 2)', f1A)}
    </div>

    <h3 style="margin-top:20px">Paired comparison (method 1 − method 2)</h3>
    <div class="metrics-grid">
      ${metric('ΔAUC (1 − 2)', diffAuc)}
      ${metric('ΔMacro-F1 (1 − 2)', diffF1)}
    </div>

    <h3 style="margin-top:20px">Fusion rules</h3>
    <div class="table-wrap"><table><thead><tr>
      <th>rule</th><th class="num">"review" cases</th><th class="num">accuracy (3 cl., 95% CI)</th><th class="num">macro-F1 (3 cl., 95% CI)</th>
    </tr></thead><tbody>
      ${fusionRows.map(f => `<tr>
        <td>${ruleLabel(f.rule)}</td>
        <td class="num">${(f.reviewRate * 100).toFixed(1)}%</td>
        <td class="num">${isNaN(f.accCI.mean) ? '—' : `${(f.accCI.mean * 100).toFixed(1)}% [${(f.accCI.lo * 100).toFixed(1)}, ${(f.accCI.hi * 100).toFixed(1)}]`}</td>
        <td class="num">${isNaN(f.f1CI.mean) ? '—' : `${f.f1CI.mean.toFixed(3)} [${f.f1CI.lo.toFixed(3)}, ${f.f1CI.hi.toFixed(3)}]`}</td>
      </tr>`).join('')}
    </tbody></table></div>

    <h3 style="margin-top:20px">Confusion matrices (rows = truth, cols = prediction)</h3>
    <div class="grid">
      <div>${cmHtml('Method 1 (0-9)', cmD)}</div>
      <div>${cmHtml('Method 2 (A/B/C)', cmA)}</div>
    </div>

    <h3 style="margin-top:20px">Reliability curves (p(hot) → observed frequency)</h3>
    <div class="grid">
      <div><div class="chart-wrap"><canvas id="rel-digit"></canvas></div></div>
      <div><div class="chart-wrap"><canvas id="rel-abc"></canvas></div></div>
    </div>
    ${dualPanel}
  `;

  queueMicrotask(() => {
    reliabilityChart(panel.querySelector('#rel-digit') as HTMLCanvasElement, relD, 'Méthode 1');
    reliabilityChart(panel.querySelector('#rel-abc') as HTMLCanvasElement, relA, 'Méthode 2');
  });

  return panel;
}

function indexed<T>(arr: readonly T[], idx: Uint32Array): T[] {
  const out = new Array<T>(idx.length);
  for (let i = 0; i < idx.length; i++) out[i] = arr[idx[i]];
  return out;
}

function metric(label: string, ci: { mean: number; lo: number; hi: number }): string {
  if (isNaN(ci.mean)) return `<div class="metric-card"><div class="label">${label}</div><div class="value">—</div></div>`;
  return `<div class="metric-card">
    <div class="label">${label}</div>
    <div class="value">${ci.mean.toFixed(3)}</div>
    <div class="ci">IC 95% [${ci.lo.toFixed(3)}, ${ci.hi.toFixed(3)}]</div>
  </div>`;
}

function ruleLabel(r: FusionRule): string {
  switch (r) {
    case 'digit': return 'reference method (0-9)';
    case 'mostConfident': return 'most confident method';
    case 'agreement': return 'agreement required';
  }
}

function cmHtml(title: string, cm: number[][]): string {
  const total = cm.flat().reduce((a, b) => a + b, 0);
  const cell = (i: number, j: number) => {
    const v = cm[i][j];
    const pct = total ? (v / total * 100).toFixed(0) : '0';
    return `<td class="${i === j ? 'diag' : ''}">${v}<br><small style="color:var(--muted)">${pct}%</small></td>`;
  };
  return `<h4 style="margin:0 0 6px;font-size:13px">${title}</h4>
    <table class="cm-table">
      <thead><tr><th></th><th>cold</th><th>warm</th><th>hot</th></tr></thead>
      <tbody>
        <tr><th>cold</th>${cell(0,0)}${cell(0,1)}${cell(0,2)}</tr>
        <tr><th>warm</th>${cell(1,0)}${cell(1,1)}${cell(1,2)}</tr>
        <tr><th>hot</th>${cell(2,0)}${cell(2,1)}${cell(2,2)}</tr>
      </tbody>
    </table>`;
}

function reliabilityChart(c: HTMLCanvasElement, pts: { confidence: number; accuracy: number; count: number }[], title: string): void {
  const kept = pts.filter(p => p.count > 0);
  new Chart(c, {
    type: 'line',
    data: {
      labels: kept.map(p => (p.confidence * 100).toFixed(0) + '%'),
      datasets: [
        { label: 'observed', data: kept.map(p => p.accuracy), borderColor: '#58a6ff', tension: 0.3 },
        { label: 'perfect', data: kept.map(p => p.confidence), borderColor: '#8b949e', borderDash: [4,4] }
      ]
    },
    options: { responsive: true, maintainAspectRatio: false, scales: { y: { min: 0, max: 1 } },
      plugins: { legend: { display: true }, title: { display: true, text: title } } }
  });
}
