import { toCsv } from './csv';
import { FIELD_HELP } from './fieldHelp';
import type { RunGroup } from './articleRuns';
import type { FinalEvaluation } from './finalEvaluation';
import { cellNote, displayCell, reportNotes, type ReportTable } from './finalEvaluationReport';

export type Identity = Pick<RunGroup, 'dataset' | 'provider' | 'model'>;
export function caption(group: Identity, n: number) {
  return `${group.dataset} · ${group.provider} · ${group.model} · n = ${n}`;
}

export function fileName(group: Identity, n: number, id: string, extension: string) {
  const clean = (s: string) => s.replace(/[^\p{L}\p{N}._-]+/gu, '-').slice(0, 75).replace(/^-+|-+$/g, '') || 'run';
  return `${clean(group.dataset)}_${clean(group.provider)}_${clean(id)}_n${n}.${extension}`;
}

export function tableNotes(table: ReportTable) {
  const notes = new Set(table.notes);
  for (const row of table.rows) {
    const reasons = new Set(table.columns.map(k => cellNote(table, row, k)).filter(Boolean));
    for (const reason of reasons) {
      const id = row.label ?? row.system ?? row.step ?? row.variant;
      notes.add(id ? `${id} · ${reason}` : reason);
    }
  }
  return [...notes];
}

export function exportRows(t: ReportTable) {
  return t.rows.map(row => Object.fromEntries(t.columns.map(k => [k, k === 'ids' ? row[k] : displayCell(t, row, k)])));
}

export function reportJson(r: FinalEvaluation, t: ReportTable, group: Identity) {
  const { dataset, provider, model } = group;
  const dictionary = Object.fromEntries(t.columns.map(key => [key, FIELD_HELP[key]]));
  return JSON.stringify({ dataset, provider, model, metadata: r.metadata, title: t.title,
    n: t.n, columns: t.columns, rows: exportRows(t), notes: tableNotes(t), dictionary }, null, 2);
}

export function reportCsv(r: FinalEvaluation, t: ReportTable, group: Identity) {
  const { dataset, provider, model } = group;
  const metadata = Object.fromEntries(Object.entries(r.metadata).map(([k, v]) => ['report_' + k, v]));
  const safe = (value: unknown) => typeof value === 'string' && /^\s*[=+@-]/.test(value) && !/^-\d/.test(value) ? "'" + value : value;
  return toCsv(exportRows(t).map(row => Object.fromEntries(Object.entries({
    dataset, provider, model, tableN: t.n, ...metadata, ...row
  }).map(([k, value]) => [k, safe(value)]))));
}

const escapeMd = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('\\', '\\\\').replaceAll('|', '\\|').replace(/[\r\n]+/g, ' ');
const symbols: Record<string,string> = {
  '\\': '\\textbackslash{}', '~': '\\textasciitilde{}', '^': '\\textasciicircum{}', 'τ': '$\\tau$', 'μ': '$\\mu$',
  '—': '---', '–': '--', '·': '$\\cdot$', '≤': '$\\leq$', '≥': '$\\geq$', '−': '$-$', '’': "'"
};
const escapeTex = (s: string) => s.replace(/[\\~^τμ—–·≤≥−’%$#&_{}]/g, c => symbols[c] ?? '\\' + c).replace(/[\r\n]+/g, ' ');

export function manuscriptTable(table: ReportTable, captionText: string, format: 'md' | 'tex') {
  const tex = format === 'tex';
  const esc = tex ? escapeTex : escapeMd;
  const parts: string[] = [];
  const title = esc(captionText);
  const keys = table.columns.filter(k => k !== 'ids');
  const headers = keys.map(k => esc(FIELD_HELP[k].label));
  const values = table.rows.map(row => keys.map(k => esc(displayCell(table, row, k))));
  if (tex) {
    const line = (cells: string[]) => cells.join(' & ') + ' \\\\';
    parts.push(['\\begin{table}[htbp]', '\\centering', '\\caption{' + title + '}',
      '\\resizebox{\\linewidth}{!}{%', '\\begin{tabular}{l' + 'r'.repeat(keys.length - 1) + '}',
      '\\toprule', line(headers), '\\midrule', ...values.map(line), '\\bottomrule',
      '\\end{tabular}}', ...tableNotes(table).map(note => '\\par\\small ' + esc(note)), '\\end{table}'].join('\n'));
  } else {
    const line = (cells: string[]) => '| ' + cells.join(' | ') + ' |';
    parts.push('### ' + title, [line(headers), line(keys.map(() => '---')), ...values.map(line)].join('\n'),
      ...tableNotes(table).map(esc));
  }
  return parts.join('\n\n');
}

export function manuscript(r: FinalEvaluation, tables: ReportTable[], group: RunGroup, format: 'md' | 'tex', matrixView: ReportTable['view'] = 'raw') {
  const tex = format === 'tex';
  const esc = tex ? escapeTex : escapeMd;
  const heading = (s: string) => tex ? '\\section*{' + esc(s) + '}' : '## ' + esc(s);
  const sections = { main: 'Main results', support: 'Supporting analyses', providers: 'Provider comparison' };
  const parts: string[] = [];
  if (tex) parts.push('% Requires booktabs and graphicx');
  let last = '';
  for (const table of tables) {
    if (table.section === 'download' || !table.rows.length || (table.view && table.view !== matrixView)) continue;
    if (last !== table.section) {
      last = table.section;
      parts.push(heading(sections[table.section]));
    }
    parts.push(manuscriptTable(table, table.title + ' · ' + caption(group, table.n), format));
  }
  parts.push(heading('Evaluation methods and parameters'), ...reportNotes(r, group).map(esc));
  return parts.join('\n\n') + '\n';
}
