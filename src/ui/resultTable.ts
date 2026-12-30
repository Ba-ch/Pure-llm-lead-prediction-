import { CLASSES, type ClassName, type RowResult } from '../types';
import { addFormHelp, columnHeader, fieldLabel } from './help';
import { setInterfaceLabel } from './language';

export const classOptions = CLASSES.map(c => `<option value="${c}">${c}</option>`).join('');

export function selectFilter(id: string, label: string, options: string): string {
  return `<div>
    <label for="${id}">${label}</label>
    <select id="${id}"><option value="">All</option>${options}</select>
  </div>`;
}

/** Shared by the scoring report and tables of imported classifications. */
export function pagedTable(fields: string[], prefix = 'r'): string {
  return `<nav class="result-navigation" aria-label="Results pages">
      <span id="${prefix}-range" role="status"></span>
      <label for="${prefix}-size" data-ui-fr="Lignes par page">Rows per page</label>
      <select id="${prefix}-size"><option>10</option><option selected>25</option><option>50</option><option>100</option></select>
      <button id="${prefix}-first" class="secondary" aria-label="First page">«</button>
      <button id="${prefix}-prev" class="secondary" data-ui-fr="Précédent">Previous</button>
      <span id="${prefix}-page" aria-live="polite"></span>
      <button id="${prefix}-next" class="secondary" data-ui-fr="Suivant">Next</button>
      <button id="${prefix}-last" class="secondary" aria-label="Last page">»</button>
    </nav>
    <div class="table-wrap" id="${prefix}-table">
      <table aria-label="Conversation results">
        <thead><tr>${fields.map(columnHeader).join('')}</tr></thead><tbody></tbody>
      </table>
    </div>`;
}

export function mountPages<T>(
  host: HTMLElement, total: number, renderPage: (rows: readonly T[]) => void, prefix = 'r'
) {
  const table = host.querySelector<HTMLElement>('#' + prefix + '-table')!;
  const size = host.querySelector<HTMLSelectElement>('#' + prefix + '-size')!;
  const button = (id: string) => host.querySelector<HTMLButtonElement>('#' + prefix + '-' + id)!;
  addFormHelp(host, { [size.id]: 'pageSize' });
  let matches: readonly T[] = [];
  let page = 1;
  function showPage(requested: number) {
    const limit = Number(size.value);
    const pages = Math.ceil(matches.length / limit);
    page = Math.max(1, Math.min(requested, pages));
    const start = (page - 1) * limit;
    const visible = matches.slice(start, start + limit);
    renderPage(visible);
    table.scrollTop = 0;
    table.hidden = !visible.length;
    host.querySelector('#' + prefix + '-page')!.textContent = pages ? `Page ${page} of ${pages}` : 'No pages';
    host.querySelector('#' + prefix + '-range')!.textContent = matches.length
      ? `${start + 1}–${start + visible.length} of ${matches.length} matching rows (${total} total)`
      : 'No results match these filters.';
    button('first').disabled = button('prev').disabled = page === 1;
    button('last').disabled = button('next').disabled = page >= pages;
  }
  size.onchange = () => showPage(1);
  button('first').onclick = () => showPage(1);
  button('prev').onclick = () => showPage(page - 1);
  button('next').onclick = () => showPage(page + 1);
  button('last').onclick = () => showPage(Math.ceil(matches.length / Number(size.value)));
  return (rows: readonly T[], keepPage = false) => {
    matches = rows;
    showPage(keepPage ? page : 1);
  };
}

export function mountResultTable(
  host: HTMLElement, rows: readonly RowResult[],
  openConversation: (row: RowResult) => void, onFilter: (matches: readonly RowResult[]) => void
): () => void {
  // Keep columns stable even when a page has no sampled conversations.
  const bias = rows.some(row => row.biasStatus);
  const fields = [
    'id', 'excerpt', 'status', 'score', 'digit.classPredicted', 'cold', 'warm', 'hot',
    'pCold', 'pWarm', 'pHot', 'abc.classPredicted', 'abc.classRangeMass', 'agree', 'gap', 'finalClass', 'step', 'fusedMass',
    'label', 'label2', ...(bias ? ['biasClass', 'biasStatus', 'biasError'] : [])
  ];
  const predictionColumns = fields.indexOf('finalClass') - fields.indexOf('score');
  host.innerHTML = `
    <div class="filter-actions">
      <button type="button" class="secondary" id="r-toggle-filters" aria-controls="r-filters" aria-expanded="true" data-ui-fr="Masquer les filtres">Hide filters</button>
      <span id="r-active-filters" role="status"></span>
      <button type="button" class="secondary" id="r-clear" data-ui-fr="Effacer les filtres">Clear filters</button>
    </div>
    <form id="r-filters" class="result-filters" aria-label="Filter results">
      <div class="result-search">
        <label for="r-search" data-ui-fr="Rechercher dans les résultats">Search results</label>
        <input id="r-search" type="search" placeholder="Row ID or conversation text" />
      </div>
      ${selectFilter('r-status', 'Status', '<option value="ok">Scored</option><option value="invalid">Invalid</option><option value="invalid_output">Invalid output</option><option value="error">Error</option>')}
      ${selectFilter('r-final', 'Final class', classOptions + '<option value="review">Review</option>')}
      ${selectFilter('r-label', 'Human label', classOptions + '<option value="none">Unlabeled</option>')}
      ${selectFilter('r-agree', 'Methods', '<option value="yes">Agree</option><option value="no">Disagree</option>')}
      ${selectFilter('r-digit', 'Method 1 class', classOptions)}
      ${selectFilter('r-abc', 'Method 2 class', classOptions)}
      <div class="score-range">
        <label>Min score<input id="r-min" type="number" placeholder="0" min="0" max="100" step="any" /></label>
        <label>Max score<input id="r-max" type="number" placeholder="100" min="0" max="100" step="any" /></label>
      </div>
    </form>
    <small>Filters apply to the table and both CSV downloads across all pages. Charts and evaluation cover the full run.</small>
    ${pagedTable(fields)}`;
  addFormHelp(host, {
    'r-search': 'resultSearch', 'r-status': 'status', 'r-final': 'finalClass', 'r-label': 'label',
    'r-agree': 'agree', 'r-digit': 'digit.classPredicted', 'r-abc': 'abc.classPredicted',
    'r-min': 'minScore', 'r-max': 'maxScore'
  });

  const form = host.querySelector('form')!;
  const table = host.querySelector<HTMLElement>('#r-table')!;
  const body = table.querySelector('tbody')!;
  const input = (id: string) => host.querySelector<HTMLInputElement>('#r-' + id)!;
  const select = (id: string) => host.querySelector<HTMLSelectElement>('#r-' + id)!;
  const button = (id: string) => host.querySelector<HTMLButtonElement>('#r-' + id)!;
  const toggle = button('toggle-filters');
  const activeFilters = host.querySelector('#r-active-filters')!;
  const controls = Array.from(form.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select'));
  let visible: readonly RowResult[] = [];
  const showMatches = mountPages<RowResult>(host, rows.length, slice => {
    visible = slice;
    body.innerHTML = renderRows(visible, bias, predictionColumns);
  });

  function applyFilters(keepPage = false): void {
    const query = input('search').value.trim().toLowerCase();
    const min = input('min').valueAsNumber, max = input('max').valueAsNumber;
    const status = select('status').value, finalClass = select('final').value;
    const label = select('label').value, agree = select('agree').value;
    const digit = select('digit').value, abc = select('abc').value;
    const activeCount = controls.filter(control => control.value.trim() || control.validity.badInput).length;
    activeFilters.textContent = activeCount ? `${activeCount} active filter${activeCount === 1 ? '' : 's'}` : '';
    button('clear').disabled = activeCount === 0;
    const invalidRange = !form.checkValidity() || min > max;
    // Adding digit probabilities can put an exact percentage just outside an inclusive bound.
    const scoreTolerance = 1e-12;
    const matches = invalidRange ? [] : rows.filter(row => {
      if (status && row.status !== status) return false;
      if (label && (row.label ?? 'none') !== label) return false;
      if (finalClass && row.fusion?.finalClass !== finalClass) return false;
      if (agree && (row.status !== 'ok' || row.fusion?.agree !== (agree === 'yes'))) return false;
      if (digit && row.digit?.classPredicted !== digit) return false;
      if (abc && row.abc?.classPredicted !== abc) return false;
      if (Number.isFinite(min) && (!row.digit || row.digit.score < min - scoreTolerance)) return false;
      if (Number.isFinite(max) && (!row.digit || row.digit.score > max + scoreTolerance)) return false;
      return !query || row.id.toLowerCase().includes(query) || row.excerpt.toLowerCase().includes(query)
        || row.textAnonymised.toLowerCase().includes(query);
    });
    showMatches(matches, keepPage);
    if (invalidRange) host.querySelector('#r-range')!.textContent = 'Use scores from 0 to 100 with the minimum at or below the maximum.';
    onFilter(matches);
  }

  toggle.onclick = () => {
    form.hidden = !form.hidden;
    toggle.setAttribute('aria-expanded', String(!form.hidden));
    setInterfaceLabel(toggle, form.hidden ? 'Show filters' : 'Hide filters',
      form.hidden ? 'Afficher les filtres' : 'Masquer les filtres');
  };
  form.onsubmit = event => event.preventDefault();
  form.oninput = event => { if (event.target instanceof HTMLInputElement) applyFilters(); };
  form.onchange = event => { if (event.target instanceof HTMLSelectElement) applyFilters(); };
  button('clear').onclick = () => { form.reset(); applyFilters(); };
  body.onclick = event => {
    if (!(event.target instanceof Element)) return;
    const trigger = event.target.closest<HTMLButtonElement>('button[data-conversation]');
    if (!trigger) return;
    const row = visible[Number(trigger.dataset.conversation)];
    if (row) openConversation(row);
  };
  applyFilters();
  return () => applyFilters(true);
}

export function classTag(value?: ClassName | 'review' | null): string {
  return value ? `<span class="chip ${value}">${value}</span>` : '';
}

function renderRows(results: readonly RowResult[], bias: boolean, predictionColumns: number): string {
  return results.map((r, index) => {
    const id = esc(r.id);
    const conversation = `<td>
      <div class="excerpt">${esc(r.excerpt ?? '')}</div>
      <button type="button" class="conversation-button" data-conversation="${index}" aria-haspopup="dialog" aria-label="View conversation for row ${id}">View conversation</button>
    </td>`;
    const start = `<tr><td>${id}</td>${conversation}<td>${esc(r.status)}</td>`;
    const f = r.fusion;
    const decision = `<td>${classTag(f?.finalClass)}</td>
      <td>${f?.step ?? '—'}</td>
      <td class="num">${f?.fusedMass === undefined ? '—' : (f.fusedMass * 100).toFixed(1) + '%'}</td>`;
    const labels = `<td>${classTag(r.label)}</td><td>${classTag(r.label2)}</td>`;
    const biasCells = bias ? `<td>${classTag(r.biasClass)}</td><td>${r.biasStatus ?? ''}</td><td>${esc(r.biasError ?? '')}</td>` : '';
    if (r.status !== 'ok') {
      return `${start}<td colspan="${predictionColumns}" class="status err">${fieldLabel('error')} ${esc(r.error ?? '')}</td>${decision}${labels}${biasCells}</tr>`;
    }
    const d = r.digit!, a = r.abc!;
    return `${start}
      <td class="num">${d.score.toFixed(1)}</td>
      <td>${classTag(d.classPredicted)}</td>
      ${CLASSES.map(c => `<td class="num">${(d.classProbs[c] * 100).toFixed(1)}%</td>`).join('')}
      <td class="num">${(a.pCold * 100).toFixed(1)}%</td>
      <td class="num">${(a.pWarm * 100).toFixed(1)}%</td>
      <td class="num">${(a.pHot * 100).toFixed(1)}%</td>
      <td>${classTag(a.classPredicted)}</td>
      <td class="num">${(a.classRangeMass * 100).toFixed(1)}%</td>
      <td><span class="chip ${f?.agree ? 'agree' : 'disagree'}">${f?.agree ? 'yes' : 'no'}</span></td>
      <td class="num">${f?.gap ?? '—'}</td>
      ${decision}${labels}${biasCells}
    </tr>`;
  }).join('');
}

function esc(s: string): string {
  return s.replace(/[<>&"]/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c] as string));
}
