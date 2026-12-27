import { addFormHelp, fieldLabel } from './help';
/** « Données » tab: import CSV/XLSX/JSONL, choose columns, preview anonymisation. */
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { anonymise, DEFAULT_ANON, validateCustomPatterns } from '../anonymize';
import { DEFAULT_SYNONYMS, normaliseLabels, conversationTurns, formatConversation, type LabelSynonyms } from '../parse';
import type { ClassName } from '../types';
import { CLASSES } from '../types';
import { state, type DataRow } from './state';

interface ParsedTable { headers: string[]; rows: Record<string, unknown>[]; }

async function readFile(file: File): Promise<ParsedTable> {
  const ext = file.name.toLowerCase().split('.').pop();
  if (ext === 'csv') {
    const text = await file.text();
    const r = Papa.parse<Record<string, unknown>>(text, { header: true, skipEmptyLines: true });
    const error = r.errors.find(e => e.code !== 'UndetectableDelimiter');
    if (error) throw new Error(`CSV${error.row == null ? '' : ' record ' + (error.row + 1)} — ${error.message}`);
    const headers = r.meta.fields ?? [];
    return { headers, rows: r.data };
  }
  if (ext === 'xlsx' || ext === 'xls') {
    const buf = new Uint8Array(await file.arrayBuffer());
    const wb = XLSX.read(buf, { type: 'array' });
    const sh = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sh, { defval: '' });
    const headers = rows.length ? Object.keys(rows[0]) : [];
    return { headers, rows };
  }
  if (ext === 'jsonl') {
    const text = await file.text();
    const rows: Record<string, unknown>[] = [];
    for (const [i, line] of text.split('\n').entries()) {
      if (!line.trim()) continue;
      try {
        const record: unknown = JSON.parse(line);
        if (!record || typeof record !== 'object' || Array.isArray(record)) throw new Error();
        rows.push(record as Record<string, unknown>);
      } catch {
        throw new Error(`Expected a JSON object on line ${i + 1}.`);
      }
    }
    const headers = Array.from(new Set(rows.flatMap(r => Object.keys(r))));
    return { headers, rows };
  }
  throw new Error(`Unknown extension: ${ext}`);
}

export function renderData(host: HTMLElement): void {
  host.innerHTML = `
    <section class="tab" data-tab="data">
      <h2>Data</h2>
      <div class="panel">
        <h3>Import file</h3>
        <div class="row">
          <div><label>CSV, XLSX or JSONL</label><input id="d-file" type="file" accept=".csv,.xlsx,.xls,.jsonl" /></div>
        </div>
        <div id="d-columns" style="display:none">
          <div class="grid">
            <div><label>Conversation column</label><select id="d-col-text"></select></div>
            <div><label>Label column (optional)</label><select id="d-col-label"><option value="">—</option></select></div>
            <div><label>Label_2 column (second rater, optional)</label><select id="d-col-label2"><option value="">—</option></select></div>
            <div><label>Limit to first N rows (empty = all)</label><input id="d-limit" type="number" min="1" /></div>
          </div>
        </div>
      </div>

      <div class="panel">
        <h3>Anonymization before sending</h3>
        <p>Emails, phone numbers and likely names are masked locally before scoring.
          Name detection can miss names or mask other words. Check the preview and add patterns for your data.</p>
        <div>
          <label>Custom regex patterns (one per line)</label>
          <textarea id="d-anon-custom" rows="3" placeholder="\\bcustomer number \\d+\\b"></textarea>
          <div id="d-anon-regex-err"></div>
        </div>
      </div>

      <div class="panel">
        <h3>Human label mapping</h3>
        <p id="d-syn-help">Enter comma-separated labels for each class. The mapping applies to both label columns and ignores capitalization and spaces. Clear a field to restore its default labels.</p>
        <div class="grid">
          <div><label for="d-syn-cold">Cold</label><input id="d-syn-cold" type="text" aria-describedby="d-syn-help" /></div>
          <div><label for="d-syn-warm">Warm</label><input id="d-syn-warm" type="text" aria-describedby="d-syn-help" /></div>
          <div><label for="d-syn-hot">Hot</label><input id="d-syn-hot" type="text" aria-describedby="d-syn-help" /></div>
        </div>
        <div id="d-syn-error" role="status"></div>
      </div>

      <div class="row">
        <button id="d-load">Load / refresh</button>
        <span id="d-count" class="shrink" style="align-self:center;color:var(--muted);"></span>
      </div>

      <div id="d-dist" class="panel" style="display:none">
        <h3>Label distribution</h3>
        <div id="d-dist-body"></div>
      </div>

      <div id="d-preview" class="panel" style="display:none">
        <h3>Anonymization preview (first 3 rows)</h3>
        <div id="d-preview-body"></div>
      </div>

      <div id="d-errors"></div>
    </section>
  `;

  const $ = <T extends HTMLElement>(id: string) => host.querySelector('#' + id) as T;
  const fileInput = $<HTMLInputElement>('d-file');
  const colText = $<HTMLSelectElement>('d-col-text');
  const colLabel = $<HTMLSelectElement>('d-col-label');
  const colLabel2 = $<HTMLSelectElement>('d-col-label2');
  const limit = $<HTMLInputElement>('d-limit');
  const anonCustom = $<HTMLTextAreaElement>('d-anon-custom');
  const anonErr = $<HTMLDivElement>('d-anon-regex-err');
  const synCold = $<HTMLInputElement>('d-syn-cold');
  const synWarm = $<HTMLInputElement>('d-syn-warm');
  const synHot = $<HTMLInputElement>('d-syn-hot');
  const synError = $<HTMLDivElement>('d-syn-error');
  const dist = $<HTMLDivElement>('d-dist');
  const distBody = $<HTMLDivElement>('d-dist-body');
  const preview = $<HTMLDivElement>('d-preview');
  const previewBody = $<HTMLDivElement>('d-preview-body');
  const errors = $<HTMLDivElement>('d-errors');
  const count = $<HTMLSpanElement>('d-count');

  addFormHelp(host, {
    'd-file': 'file', 'd-col-text': 'colText', 'd-col-label': 'colLabel', 'd-col-label2': 'colLabel2',
    'd-limit': 'limitN', 'd-anon-custom': 'customPatterns',
    'd-syn-cold': 'synCold', 'd-syn-warm': 'synWarm', 'd-syn-hot': 'synHot'
  });
  anonCustom.value = state.anon.customPatterns.join('\n');
  synCold.value = state.synonyms.cold.join(', ');
  synWarm.value = state.synonyms.warm.join(', ');
  synHot.value = state.synonyms.hot.join(', ');
  if (state.limitN !== null) limit.value = String(state.limitN);

  let table: ParsedTable | null = null;

  fileInput.onchange = async () => {
    const f = fileInput.files?.[0];
    if (!f) return;
    table = null;
    state.rows = [];
    count.textContent = '';
    errors.replaceChildren();
    $('d-columns').style.display = dist.style.display = preview.style.display = 'none';
    try {
      const parsed = await readFile(f);
      if (fileInput.files?.[0] !== f) return;
      if (!parsed.headers.length || !parsed.rows.length) throw new Error('No conversation records found.');
      table = parsed;
      $('d-columns').style.display = '';
      const fill = (sel: HTMLSelectElement, includeBlank: boolean) => {
        sel.innerHTML = includeBlank ? '<option value="">—</option>' : '';
        for (const h of table!.headers) {
          const o = document.createElement('option');
          o.value = h; o.textContent = h;
          sel.appendChild(o);
        }
      };
      fill(colText, false);
      fill(colLabel, true);
      fill(colLabel2, true);
      // Heuristic defaults
      const t = table!.headers.find(h => /conv|text|message/i.test(h)) ?? table!.headers[0];
      if (t) colText.value = t;
      const l = table!.headers.find(h => /^label(_1|1)?$/i.test(h));
      if (l) colLabel.value = l;
      const l2 = table!.headers.find(h => /label.*2|label_2/i.test(h));
      if (l2) colLabel2.value = l2;
      count.textContent = `${table!.rows.length} rows imported`;
    } catch (e) {
      errors.innerHTML = `<div class="status err">File read error: ${esc((e as Error).message)}</div>`;
    }
  };

  $('d-load').onclick = () => {
    synError.className = '';
    synError.textContent = '';
    if (!table) { errors.innerHTML = `<div class="status err">Import a file first.</div>`; return; }
    const patterns = anonCustom.value.split('\n').map(l => l.trim()).filter(Boolean);
    const regexErrs = validateCustomPatterns(patterns);
    if (regexErrs.length) {
      anonErr.innerHTML = regexErrs.map(e =>
        `<div class="status err">Regex line ${e.index + 1}: ${esc(e.error)}</div>`).join('');
      return;
    } else {
      anonErr.innerHTML = '';
    }
    const readAliases = (input: HTMLInputElement, className: ClassName): string[] => {
      const aliases = input.value.split(',').map(s => s.trim()).filter(Boolean);
      return aliases.length ? aliases : DEFAULT_SYNONYMS[className];
    };
    const synonyms: LabelSynonyms = {
      cold: readAliases(synCold, 'cold'),
      warm: readAliases(synWarm, 'warm'),
      hot: readAliases(synHot, 'hot')
    };

    const lim = parseInt(limit.value, 10);
    const limitN = lim > 0 ? lim : null;

    const colT = colText.value;
    const colL = colLabel.value;
    const colL2 = colLabel2.value;

    const rawRows = limitN ? table.rows.slice(0, limitN) : table.rows;
    const labelsRaw = colL ? rawRows.map(r => r[colL]) : [];
    const labels2Raw = colL2 ? rawRows.map(r => r[colL2]) : [];
    let primary: ReturnType<typeof normaliseLabels>;
    let secondary: ReturnType<typeof normaliseLabels>;
    errors.replaceChildren();
    try {
      primary = normaliseLabels(labelsRaw, synonyms);
      secondary = normaliseLabels(labels2Raw, synonyms);
    } catch (e) {
      synError.className = 'status err';
      synError.textContent = (e as Error).message;
      return;
    }
    const { labels, unknown } = primary;
    const { labels: labels2, unknown: unknown2 } = secondary;

    if (unknown.length || unknown2.length) {
      const list = [...unknown.map(u => `label row ${u.row} — “${esc(u.value)}”`),
                    ...unknown2.map(u => `label_2 row ${u.row} — “${esc(u.value)}”`)]
                    .slice(0, 50).join('<br>');
      errors.innerHTML = `<div class="status err">${unknown.length + unknown2.length} labels didn’t match. Add them under Human label mapping and click Load / refresh.<br>${list}</div>`;
      return;
    }

    state.anon = { ...DEFAULT_ANON, customPatterns: patterns };
    state.synonyms = synonyms;
    state.limitN = limitN;
    const rows: DataRow[] = rawRows.map((r, i) => {
      const cell = r[colT];
      let turns: ReturnType<typeof conversationTurns>;
      let inputError: string | undefined;
      try {
        turns = conversationTurns(cell);
        if (!turns.some(t => t.content.trim())) inputError = 'Empty conversation.';
      } catch (error) {
        inputError = (error as Error).message;
        turns = [];
      }
      const raw = typeof cell === 'object' && cell !== null ? JSON.stringify(cell) : String(cell ?? '');
      const anonymisedText = formatConversation(turns.map(t => ({
        role: t.role, content: anonymise(t.content, state.anon)
      })));
      return {
        id: String(i + 1),
        rawText: raw, inputError,
        anonymised: anonymisedText,
        label: labels[i] ?? undefined,
        label2: labels2[i] ?? undefined
      };
    });
    state.dataset = fileInput.files?.[0]?.name;
    state.rows = rows;
    const skipped = rows.filter(row => row.inputError).length;
    count.textContent = `${rows.length - skipped} rows ready for scoring` + (skipped ? ` · ${skipped} invalid rows will be kept without sending them to the model.` : '');

    // Class distribution
    if (colL) {
      const counts: Record<ClassName, number> = { cold: 0, warm: 0, hot: 0 };
      for (const r of rows) if (r.label) counts[r.label]++;
      const parts = CLASSES.map(c =>
        `<div class="metric-card"><div class="label">${fieldLabel('classCounts', c)}</div><div class="value">${counts[c]}</div></div>`);
      const warn = CLASSES.filter(c => counts[c] > 0 && counts[c] < 10).map(c =>
        `<div class="status warn">Class "${c}" under-represented (${counts[c]} < 10 examples).</div>`).join('');
      distBody.innerHTML = `<div class="metrics-grid">${parts.join('')}</div>${warn}`;
      dist.style.display = '';
    } else {
      dist.style.display = 'none';
    }

    // Anonymization preview
    const first3 = rows.slice(0, 3);
    previewBody.innerHTML = first3.map(r =>
      `<details open><summary>Row ${r.id}</summary>
        <div class="kv">
          <div class="k">${fieldLabel('textOriginal', 'Before')}</div><div class="conv-preview">${esc(r.rawText)}</div>
          <div class="k">${fieldLabel('textAnonymised', 'After')}</div><div class="conv-preview">${esc(r.inputError ?? r.anonymised)}</div>
        </div></details>`).join('');
    preview.style.display = '';
  };

  function esc(s: string): string {
    return s.replace(/[<>&]/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;'}[c] as string));
  }
}
