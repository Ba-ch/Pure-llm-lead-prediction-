import { runWeights } from '../fusion';
import { computeFinalEvaluation, type IntervalAudit } from '../finalEvaluation';
import { cellNote, displayCell, reportNotes, reportTables, type ReportTable } from '../finalEvaluationReport';
import { groupRuns, type RunGroup } from '../articleRuns';
import { caption, fileName, manuscript, reportCsv, reportJson } from '../articleExports';
import { checkReport } from '../articleChecks';
import { SMALL_SAMPLE_N, rareNote } from '../articleConfig';
import { downloadBlob } from '../csv';
import { columnHeader } from './help';
import { evaluationGraphs, matrixFigure, supportingGraphs } from './evaluationFigures';
import { figureCard } from './figureExport';
import type { RowResult } from '../types';

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = '') {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}

function button(label: string, action: () => void, title = label) {
  const control = element('button', label, 'secondary');
  control.type = 'button';
  control.setAttribute('aria-label', title);
  control.onclick = action;
  return control;
}

function folded(title: string) {
  const details = element('details', '', 'article-fold');
  details.append(element('summary', title));
  return details;
}

export function renderTable(t: ReportTable, group?: RunGroup) {
  const box = element('div', '', 'article-numbers');
  const wrap = element('div', '', 'table-wrap');
  const table = element('table');
  table.setAttribute('aria-label', t.title);
  table.createTHead().insertRow().innerHTML = t.columns.map(columnHeader).join('');
  const body = table.createTBody();
  for (const values of t.rows) {
    const row = body.insertRow();
    for (const key of t.columns) {
      const cell = row.insertCell();
      const text = displayCell(t, values, key);
      if (key === 'ids' && Array.isArray(values.ids)) {
        if (values.ids.length) {
          const list = folded('View IDs');
          list.append(element('div', values.ids.join(', '), 'report-ids'));
          cell.append(list);
        }
        continue;
      }
      const reason = cellNote(t, values, key);
      cell.textContent = text;
      if (reason) {
        cell.title = reason;
        cell.tabIndex = 0;
        cell.setAttribute('aria-label', text + '. ' + reason);
      }
      if ((t.id === 'per-class' && ['precision','recall','f1'].includes(key)) ||
          (t.id === 'hot' && ['auc','brier','ece'].includes(key))) {
        const rare = rareNote(Number(values.support));
        if (rare) cell.append(element('small', rare, 'rare-case'));
      }
    }
  }
  wrap.append(table);
  box.append(wrap);
  if (group) box.append(element('p', caption(group, t.n), 'article-caption'));
  for (const note of t.notes) box.append(element('p', note, 'article-note'));
  return box;
}

/** Build only the visible analyses for one independent run. */
export function mountFinalEvaluation(host: HTMLElement, rows: readonly RowResult[], group = groupRuns([rows])[0], peers = [group]) {
  const normalizedView = host.querySelector('[data-matrix="normalized"]:not([hidden])') !== null;
  host.replaceChildren();
  if (!group) return;
  const audit: IntervalAudit = new Map();
  const result = computeFinalEvaluation(rows, { w: runWeights(group.rows).applied }, audit);
  const m = result.metadata;
  const context = { group, peers, audit };
  const tables = reportTables(result, context);
  const { warnings, footnotes } = checkReport(result, tables, context);
  const title = element('div', '', 'article-title');
  title.append(element('h2', 'Main results'));
  if (tables.length) {
    for (const format of ['md','tex'] as const) {
      title.append(button(format === 'md' ? 'Download all tables · Markdown' : 'LaTeX · booktabs', () =>
        downloadBlob(fileName(group, m.n, 'tables', format), manuscript(result, tables, group, format, toggle.getAttribute('aria-pressed') === 'true' ? 'normalized' : 'raw'),
          format === 'md' ? 'text/markdown;charset=utf-8' : 'application/x-tex;charset=utf-8')));
    }
  }
  const identity = element('p', [group.dataset, group.provider, group.model].join(' · '), 'article-identity');
  const totals = element('div', '', 'article-totals');
  const counts = { Submitted: m.submitted, Successful: m.n, Labeled: m.labeledCount, Classified: m.n - m.reviews, Excluded: m.excluded,
    ...m.reviews ? { 'Sent to review': m.reviews } : {} };
  for (const [label, count] of Object.entries(counts)) {
    const item = element('div');
    item.append(element('span', label), element('strong', String(count)));
    totals.append(item);
  }
  host.append(identity, totals, title);
  if (rows.some(r => r.fusionWeightOverride !== undefined)) host.append(element('small', 'Adjusted weights · Exploratory results', 'article-badge'));
  else if (rows.some(r => r.run?.fusionValidated === false)) host.append(element('small', 'Provisional settings', 'article-badge'));
  for (const warning of warnings) host.append(element('p', warning, 'status warn'));
  if (m.submitted) {
    const percentage = (value: number | null) => value === null ? '—' : (100 * value).toFixed(1) + '%';
    const valid = m.n ? `${percentage(result.overall.final.validCoverage)} (${m.n - m.reviews}/${m.n})` : 'Unavailable';
    host.append(element('p', `Global coverage ${percentage(result.overall.final.coverage)} (${m.n - m.reviews}/${m.submitted}) · Valid-case coverage ${valid}`));
  }
  if (!m.n) {
    host.append(element('p', 'No successful conversations with both method results.'));
  }
  const notes = reportNotes(result, group);
  if (m.compared && m.compared < SMALL_SAMPLE_N) host.append(element('div', notes.shift()!, 'status warn'));
  if (m.reviews) host.append(element('p', notes.shift()!));
  if (m.n > m.labeledCount) host.append(element('p', notes.shift()!));
  const methods = folded('Evaluation methods and parameters');
  for (const note of notes) methods.append(element('p', note));
  const support = folded('Supporting analyses');
  const providers = folded('Provider comparison');
  const graphs = new Map(evaluationGraphs(result).map(figure => [figure.id, figure]));
  const supplemental = supportingGraphs(rows);
  if (supplemental.calibration) graphs.set('calibration', supplemental.calibration);
  const linked: Record<string, string> = { calibration: 'calibration', distributions: 'class-distributions', overall: 'performance', 'per-class': 'class-metrics', steps: 'decisions' };
  const grid = tables.find(t => t.section === 'download');
  function downloads(table: ReportTable) {
    const controls = element('div', '', 'report-actions');
    const prefix = table.section === 'download' ? 'Full grid · ' : '';
    controls.append(
      button(prefix + 'JSON', () => downloadBlob(fileName(group, table.n, table.id, 'json'),
        reportJson(result, table, group), 'application/json'), 'Download ' + table.title + ' JSON'),
      button(prefix + 'CSV', () => downloadBlob(fileName(group, table.n, table.id, 'csv'),
        reportCsv(result, table, group)), 'Download ' + table.title + ' CSV')
    );
    return controls;
  }
  const toggle = button('Row-normalized', () => {
    const normalized = toggle.getAttribute('aria-pressed') !== 'true';
    toggle.setAttribute('aria-pressed', String(normalized));
    for (const section of host.querySelectorAll<HTMLElement>('[data-matrix]')) {
      section.hidden = section.dataset.matrix !== (normalized ? 'normalized' : 'raw');
    }
  });
  toggle.setAttribute('aria-pressed', String(normalizedView));
  for (const t of tables) {
    if (t.section === 'download') continue;
    const target = t.section === 'support' ? support : t.section === 'providers' ? providers : host;
    if (t.matrix === 'final' && t.view === 'raw') {
      const bar = element('div', '', 'article-title');
      bar.append(element('h3', 'Final class confusion matrix'), toggle);
      target.append(bar, element('p', 'The toggle also updates the method matrices in Supporting analyses. Rows are human labels and columns are predictions.'));
    }
    const section = element('section', '', 'article-table');
    section.dataset.table = t.id;
    if (t.id === 'ablations') section.id = 'r-cascade';
    const bar = element('div', '', 'article-title');
    bar.append(element('h4', t.title), downloads(t));
    if (t.id === 'sensitivity' && grid) bar.append(downloads(grid));
    const body = element('div', '', 'article-body');
    body.append(renderTable(t, group));
    if (t.matrix && t.view) {
      section.dataset.matrix = t.view;
      section.hidden = t.view !== (normalizedView ? 'normalized' : 'raw');
      body.append(figureCard(matrixFigure(result, t.matrix, t.view), group, t.n));
    } else {
      const graph = graphs.get(linked[t.id]);
      if (graph) body.append(figureCard(graph, group, t.n));
    }
    section.append(bar, body);
    if (t.id === 'overall' || (t.id === 'standalone' && !m.compared)) {
      for (const note of footnotes) body.firstElementChild!.append(element('p', note, 'article-note'));
    }
    target.append(section);
  }
  if (m.n) support.append(figureCard(supplemental.score, group, m.n));
  if (support.childElementCount > 1) host.append(support);
  if (providers.childElementCount > 1) host.append(providers);
  host.append(methods);
}
