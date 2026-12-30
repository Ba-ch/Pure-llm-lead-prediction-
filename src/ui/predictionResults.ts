import { percent, SMALL_SAMPLE_N } from '../articleConfig';
import { downloadBlob, toCsv } from '../csv';
import { FIELD_HELP } from '../fieldHelp';
import { matrix, perClass, performance } from '../finalEvaluation';
import { measures, type TableRow } from '../finalEvaluationReport';
import { comparable, type PredictionFile, type PredictionRow } from '../predictions';
import { PROTOCOL } from '../protocol';
import { spreadsheetText } from '../resultExport';
import { CLASSES } from '../types';
import { renderTable } from './finalEvaluation';
import { addFormHelp } from './help';
import { classOptions, classTag, mountPages, pagedTable, selectFilter } from './resultTable';

function browser(host: HTMLElement, file: PredictionFile, rows: PredictionRow[], prefix: 'r' | 'e') {
  const { text, label } = file.columns;
  const fields = ['id', ...(text ? ['importedText'] : []), 'savedPrediction', ...(label ? ['label', 'predictionMatch'] : [])];
  host.innerHTML = `
    <div class="row">
      <div><label data-ui-fr="Rechercher dans les résultats">Search results</label><input id="${prefix}-search" type="search" placeholder="Row ID or conversation text" /></div>
      ${selectFilter(prefix + '-prediction', 'LLM prediction', classOptions + '<option value="review">Review</option><option value="missing">Missing</option>')}
      <button type="button" class="secondary shrink" data-ui-fr="Télécharger les décisions en CSV">Download decisions CSV</button>
    </div>
    <small>Filters apply to the table and CSV. The download omits conversation text.</small>
    ${pagedTable(fields, prefix)}`;
  const search = host.querySelector('input')!;
  const filter = host.querySelector('select')!;
  const download = host.querySelector('button')!;
  addFormHelp(host, { [search.id]: 'resultSearch', [filter.id]: 'savedPrediction' });
  const body = host.querySelector('tbody')!;
  const showMatches = mountPages<PredictionRow>(host, rows.length, page => {
    body.replaceChildren();
    for (const row of page) {
      const tr = body.insertRow();
      tr.insertCell().textContent = row.id;
      if (text) {
        const cell = tr.insertCell();
        if (row.text.length > 100 || row.text.includes('\n')) {
          const details = document.createElement('details');
          const summary = document.createElement('summary');
          summary.textContent = row.text.slice(0, 100) + (row.text.length > 100 ? '…' : '');
          const transcript = document.createElement('div');
          transcript.className = 'conv-preview';
          transcript.textContent = row.text;
          details.append(summary, transcript);
          cell.append(details);
        } else cell.textContent = row.text;
      }
      tr.insertCell().innerHTML = classTag(row.prediction) || '—';
      if (label) {
        tr.insertCell().innerHTML = classTag(row.label) || '—';
        tr.insertCell().textContent = comparable(row) ? row.label === row.prediction ? 'Yes' : 'No' : '—';
      }
    }
  }, prefix);
  function update() {
    const query = search.value.trim().toLowerCase();
    const matches = rows.filter(row => (!filter.value || filter.value === (row.prediction ?? 'missing')) &&
      (!query || row.id.toLowerCase().includes(query) || row.text.toLowerCase().includes(query)));
    showMatches(matches);
    download.disabled = !matches.length;
    download.onclick = () => downloadBlob('decisions.csv', toCsv(matches.map(row => ({
      id: spreadsheetText(row.id), status: row.prediction ? 'ok' : 'invalid', final_class: row.prediction, label: row.label
    }))));
  }
  search.oninput = filter.onchange = update;
  update();
}

function evaluation(host: HTMLElement, rows: PredictionRow[]) {
  const pairs = rows.filter(comparable);
  const n = pairs.length;
  if (!n) {
    host.textContent = 'To evaluate accuracy, select a separate human label column in Data. Each evaluated row needs both a prediction and a human label.';
    return;
  }
  const truth = pairs.map(row => row.label);
  const predicted = pairs.map(row => row.prediction);
  const metrics = performance(truth, predicted, null);
  const cm = matrix(truth, predicted);
  function add(id: string, title: string, entries: TableRow[], note: string) {
    const section = document.createElement('section');
    section.className = 'article-table';
    section.dataset.table = id;
    const heading = document.createElement('h3');
    heading.textContent = title;
    section.append(heading, renderTable({
      id, title, section: 'main', n, columns: Object.keys(entries[0]), rows: entries, notes: [note]
    }));
    host.append(section);
  }
  const level = 100 * (1 - PROTOCOL.alpha);
  add('overall', `Performance against human labels · ${n} of ${rows.length} rows`,
    measures.map(key => ({ metric: FIELD_HELP[key].label, ...metrics[key] })),
    `${level}% confidence intervals use ${PROTOCOL.resamples} bootstrap resamples. Reviews and missing values are excluded.` +
    (n < SMALL_SAMPLE_N ? ' Small sample. Estimates may be unstable.' : ''));
  add('matrix', 'Confusion matrix', CLASSES.map((label, i) => {
    const [coldValue, warmValue, hotValue] = cm.raw[i];
    return { label, coldValue, warmValue, hotValue };
  }), 'Rows show human labels. Columns show imported predictions.');
  add('per-class', 'Performance by class', perClass(cm.raw), 'Macro-F1 gives equal weight to cold, warm and hot.');
}

export function renderPredictions(host: HTMLElement, file: PredictionFile) {
  const { name, columns, rows } = file;
  const counts = { cold: 0, warm: 0, hot: 0, review: 0, missing: 0 };
  for (const row of rows) counts[row.prediction ?? 'missing']++;
  const classified = rows.length - counts.review - counts.missing;
  const totals = { Rows: rows.length, Coverage: percent(classified / rows.length), Cold: counts.cold,
    Warm: counts.warm, Hot: counts.hot, Review: counts.review, Missing: counts.missing };
  host.innerHTML = `<section class="tab" data-tab="results">
    <h2 data-ui-fr="Prédictions du modèle importées">Imported LLM predictions</h2>
    <p class="article-identity"></p>
    <div class="article-totals">${Object.entries(totals).map(([key, value]) =>
      `<div><span>${key}</span><strong>${value}</strong></div>`).join('')}</div>
    <p>Coverage counts cold, warm and hot predictions across all imported rows. No API calls were made.</p>
    <div class="panel" id="r-browser"></div>
    <div id="r-final-eval"></div>
  </section>`;
  host.querySelector('.article-identity')!.textContent = `${name} · Predictions from “${columns.prediction}”` +
    (columns.label ? ` · Human labels from “${columns.label}”` : '');
  browser(host.querySelector('#r-browser')!, file, rows, 'r');
  evaluation(host.querySelector('#r-final-eval')!, rows);
}

export function renderPredictionErrors(host: HTMLElement, file: PredictionFile) {
  const pairs = file.rows.filter(comparable);
  const errors = pairs.filter(row => row.prediction !== row.label);
  host.innerHTML = `<section class="tab" data-tab="errors">
    <h2 data-ui-fr="Erreurs des prédictions importées">Imported prediction errors</h2><p></p><div id="e-body"></div>
  </section>`;
  host.querySelector('p')!.textContent = pairs.length
    ? `Mismatches on ${errors.length} of ${pairs.length} rows with a prediction and human label.`
    : 'Select a separate human label column in Data to check imported predictions for errors.';
  if (errors.length) browser(host.querySelector('#e-body')!, file, errors, 'e');
}
