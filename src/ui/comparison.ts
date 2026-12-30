import { parseComparisonCsv, type ComparisonRun } from '../comparisonCsv';
import { comparisonCsv, comparisonManuscript, comparisonReport } from '../comparisonReport';
import { downloadBlob } from '../csv';
import { compareRuns, type ModelComparison } from '../modelComparison';
import { comparisonClassPlot, comparisonCoveragePlot, comparisonPlot, matrixPlot } from './evaluationFigures';
import { figureCard } from './figureExport';
import { renderTable } from './finalEvaluation';
import { addFormHelp } from './help';
import { setInterfaceLabel } from './language';

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = '') {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}

function button(text: string, action: () => void, label = text) {
  const node = element('button', text, 'secondary');
  node.type = 'button';
  node.setAttribute('aria-label', label);
  node.onclick = action;
  return node;
}

export function renderComparison(host: HTMLElement): void {
  host.innerHTML = '<section class="tab" data-tab="comparison">' +
    '<h2 data-ui-fr="Comparaison des modèles">Model comparison</h2><div class="panel">' +
    '<label for="c-files" data-ui-fr="Ajouter les CSV des exécutions">Add run CSVs</label><input id="c-files" type="file" multiple accept=".csv,text/csv" aria-describedby="c-hint">' +
    '<p id="c-hint" data-ui-fr="Choisissez au moins deux CSV du même jeu de données dans Résultats. Les CSV détaillés permettent de vérifier les textes. Les fichiers restent dans ce navigateur.">Choose two or more conversation CSVs from Results for the same dataset. Detailed CSVs allow full text checks. Files stay in this browser.</p>' +
    '<div id="c-files-errors" role="alert"></div><div id="c-runs"></div>' +
    '<div class="article-title"><button id="c-compare" disabled data-ui-fr="Comparer les exécutions">Compare runs</button>' +
    '<button id="c-clear" class="secondary" disabled data-ui-fr="Retirer les fichiers">Clear files</button><span role="status" id="c-status"></span></div>' +
    '</div><div id="c-report"></div></section>';
  addFormHelp(host, { 'c-files': 'comparisonFiles' });
  const files = host.querySelector<HTMLInputElement>('#c-files')!;
  const list = host.querySelector<HTMLElement>('#c-runs')!;
  const status = host.querySelector<HTMLElement>('#c-status')!;
  const errors = host.querySelector<HTMLElement>('#c-files-errors')!;
  const report = host.querySelector<HTMLElement>('#c-report')!;
  const compare = host.querySelector<HTMLButtonElement>('#c-compare')!;
  const clear = host.querySelector<HTMLButtonElement>('#c-clear')!;
  const runs: ComparisonRun[] = [];
  let worker: Worker | undefined;

  function stopComparison() {
    worker?.terminate();
    worker = undefined;
  }

  function invalidate() {
    stopComparison();
    report.replaceChildren();
    compare.disabled = runs.length < 2 || runs.some(run => !run.name.trim());
    status.textContent = runs.length < 2 ? 'Add at least two runs.' :
      compare.disabled ? 'Enter a name for each run.' : runs.length + ' runs ready.';
  }

  function refresh() {
    invalidate();
    list.replaceChildren();
    clear.disabled = !runs.length && !errors.childElementCount;
    runs.forEach((run, i) => {
      const row = element('div', '', 'comparison-file');
      const name = element('input');
      name.type = 'text';
      name.id = 'c-name-' + i;
      name.value = run.name;
      const label = element('label', 'R' + (i + 1) + ' · Run name');
      label.htmlFor = name.id;
      name.oninput = () => { run.name = name.value.trim(); invalidate(); };
      const field = element('div');
      field.append(label, name);
      const source = element('div');
      source.append(element('strong', run.file), element('small',
        [run.provider, run.model, run.w === null ? '' : 'w = ' + run.w, run.rows.size + ' rows'].filter(Boolean).join(' · ')));
      row.append(field, source, button('Remove', () => {
        runs.splice(i, 1);
        refresh();
      }, 'Remove run ' + (i + 1)));
      list.append(row);
      addFormHelp(row, { [name.id]: 'runName' });
    });
  }

  files.onchange = async () => {
    const uploads = Array.from(files.files ?? []);
    if (!uploads.length) return;
    stopComparison();
    files.disabled = compare.disabled = clear.disabled = true;
    list.inert = true;
    errors.replaceChildren();
    report.replaceChildren();
    status.textContent = 'Reading CSVs…';
    for (const file of uploads) {
      try {
        runs.push(parseComparisonCsv(file.name, await file.text()));
      } catch (error) {
        errors.append(element('div', file.name + ' — ' + (error as Error).message, 'status err'));
      }
    }
    files.value = '';
    files.disabled = list.inert = false;
    refresh();
  };
  clear.onclick = () => {
    runs.length = 0;
    errors.replaceChildren();
    refresh();
  };
  function finish(result: ModelComparison) {
    stopComparison();
    compare.disabled = false;
    showComparison(report, result);
    status.textContent = result.counts.compared + ' shared labeled decisions.';
  }

  function runLocally() {
    try {
      finish(compareRuns(runs));
    } catch (error) {
      compare.disabled = false;
      report.replaceChildren(element('div', (error as Error).message, 'status err'));
      status.textContent = 'Comparison unavailable.';
    }
  }

  compare.onclick = () => {
    if (typeof Worker === 'undefined') return runLocally();
    compare.disabled = true;
    status.textContent = 'Comparing predictions and calculating paired intervals…';
    try {
      worker = new Worker(new URL('../comparisonWorker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (event: MessageEvent<ModelComparison>) => finish(event.data);
      worker.onerror = () => { stopComparison(); runLocally(); };
      worker.postMessage(runs);
    } catch {
      stopComparison();
      runLocally();
    }
  };
}

function showComparison(host: HTMLElement, result: ModelComparison) {
  const report = comparisonReport(result);
  const { counts, warnings, results } = result;
  const head = element('div', '', 'article-title');
  head.append(element('h3', 'Comparison report'));
  for (const format of ['md', 'tex'] as const) {
    head.append(button(format === 'md' ? 'Markdown' : 'LaTeX', () =>
      downloadBlob('model-comparison.' + format, comparisonManuscript(report, format),
        format === 'md' ? 'text/markdown;charset=utf-8' : 'application/x-tex;charset=utf-8')));
  }
  head.append(button('JSON', () => downloadBlob('model-comparison.json', JSON.stringify(report, null, 2), 'application/json')));
  const totals = element('div', '', 'article-totals');
  for (const [name, value] of Object.entries({
    Runs: results.length, 'Distinct IDs': counts.uniqueIds, 'Matched conversations': counts.matched, 'Shared labeled decisions': counts.compared
  })) {
    const item = element('div');
    item.append(element('span', name), element('strong', String(value)));
    totals.append(item);
  }
  host.replaceChildren(head, totals);
  for (const warning of warnings) host.append(element('p', warning, 'status warn'));

  const viewControls = element('div', '', 'article-title');
  viewControls.setAttribute('role', 'group');
  viewControls.setAttribute('aria-label', 'Comparison view');
  const visualSection = element('section');
  visualSection.id = 'c-visuals';
  visualSection.setAttribute('aria-label', 'Comparison charts');
  const tableSection = element('section');
  tableSection.id = 'c-tables';
  tableSection.setAttribute('aria-label', 'Comparison tables');
  const showCharts = button('Charts', () => setView(true));
  const showTables = button('Tables', () => setView(false));
  setInterfaceLabel(showCharts, 'Charts', 'Graphiques');
  setInterfaceLabel(showTables, 'Tables', 'Tableaux');
  showCharts.setAttribute('aria-controls', visualSection.id);
  showTables.setAttribute('aria-controls', tableSection.id);
  function setView(visuals: boolean) {
    visualSection.hidden = !visuals;
    tableSection.hidden = visuals;
    showCharts.setAttribute('aria-pressed', String(visuals));
    showTables.setAttribute('aria-pressed', String(!visuals));
  }
  viewControls.append(showCharts, showTables);
  host.append(viewControls, visualSection, tableSection);
  setView(true);

  const figures = element('div', '', 'comparison-figures');
  const runNames = results.map(run => run.runName).join(' / ');
  const plots = [
    { figure: comparisonCoveragePlot(results), source: 'Uploaded runs', n: counts.uniqueIds }
  ];
  if (counts.compared) {
    plots.unshift({ figure: comparisonPlot(results.map(run => run.shared), counts.compared, result.intervalLevel),
      source: 'Final class', n: counts.compared });
    plots.push({ figure: comparisonClassPlot(results, counts.compared), source: 'Final class', n: counts.compared });
  }
  for (const { figure, source, n } of plots) {
    figures.append(figureCard(figure, { dataset: 'Model comparison', provider: source, model: runNames }, n));
  }
  visualSection.append(figures);

  const charts = element('div', '', 'comparison-matrices');
  const max = Math.max(1, ...results.flatMap(r => r.matrix.raw.flat()));
  let normalized = false;
  const toggle = button('Row-normalized', () => drawMatrices(!normalized));
  setInterfaceLabel(toggle, 'Row-normalized', 'Pourcentages par ligne');
  toggle.setAttribute('aria-controls', 'c-matrices');
  charts.id = 'c-matrices';
  function drawMatrices(rowNormalized: boolean) {
    normalized = rowNormalized;
    toggle.setAttribute('aria-pressed', String(normalized));
    const view = normalized ? 'normalized' : 'raw';
    charts.replaceChildren();
    results.forEach((r, i) => {
      const graphic = matrixPlot(r.matrix, 'final', view, counts.compared, max);
      const card = figureCard(graphic, { dataset: r.runName, provider: r.provider || 'Run ' + (i + 1),
        model: r.model || 'Final class' }, counts.compared);
      card.prepend(element('h4', r.runName));
      charts.append(card);
    });
    for (const node of tableSection.querySelectorAll<HTMLElement>('[data-matrix]')) {
      node.hidden = node.dataset.matrix !== view;
      node.querySelector('[data-normalize]')?.setAttribute('aria-pressed', String(normalized));
    }
  }
  if (counts.compared) {
    const title = element('div', '', 'article-title');
    title.append(element('h3', 'Final class confusion matrices'), toggle);
    visualSection.append(title, charts);
  }
  for (const table of report.tables) {
    const section = element('section', '', 'article-table');
    section.dataset.table = table.id;
    if (table.view) section.dataset.matrix = table.view;
    const bar = element('div', '', 'article-title');
    bar.append(element('h4', table.title), button('CSV', () =>
      downloadBlob('comparison-' + table.id + '.csv', comparisonCsv(report, table)), 'Download ' + table.title + ' CSV'));
    if (table.view) {
      const normalizeTable = button('Row-normalized', () => {
        drawMatrices(!normalized);
        tableSection.querySelector<HTMLButtonElement>('[data-matrix]:not([hidden]) [data-normalize]')?.focus();
      });
      setInterfaceLabel(normalizeTable, 'Row-normalized', 'Pourcentages par ligne');
      normalizeTable.dataset.normalize = '';
      bar.append(normalizeTable);
    }
    const body = element('div', '', 'article-body');
    body.append(renderTable(table));
    section.append(bar, body);
    tableSection.append(section);
  }
  if (counts.compared) drawMatrices(false);
  const methods = element('details', '', 'article-fold');
  methods.append(element('summary', 'Evaluation methods and parameters'));
  for (const note of report.notes) methods.append(element('p', note));
  host.append(methods);
}
