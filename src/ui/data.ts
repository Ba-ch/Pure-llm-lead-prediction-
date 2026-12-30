import { addFormHelp, fieldLabel } from './help';
import { setInterfaceLabel, text } from './language';
/** « Données » tab: import CSV/XLSX/JSONL, choose columns, preview anonymisation. */
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { anonymise, DEFAULT_ANON, validateCustomPatterns } from '../anonymize';
import { DEFAULT_SYNONYMS, normaliseLabels, conversationTurns, formatConversation, type LabelSynonyms } from '../parse';
import { readPredictions, suggestPredictionColumns } from '../predictions';
import { importResultsJson } from '../resultExport';
import type { ClassName, RowResult } from '../types';
import { CLASSES } from '../types';
import { rememberPredictions, rememberResults, state, type DataRow } from './state';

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

export function renderData(host: HTMLElement, openResults?: () => void): void {
  host.innerHTML = `
    <section class="tab" data-tab="data">
      <h2 data-ui-fr="Données">Data</h2>
      <div class="panel">
        <h3 data-ui-fr="Importer un fichier">Import file</h3>
        <div id="d-mode" role="radiogroup" aria-label="Import mode">
          <label><input id="d-score" type="radio" name="data-mode" checked /> <span data-ui-fr="Préparer les conversations à évaluer">Prepare conversations for scoring</span></label>
          <label><input id="d-offline" type="radio" name="data-mode" /> <span data-ui-fr="Afficher les prédictions existantes">View existing LLM predictions</span> <small data-ui-fr="Aucun appel API">No API calls</small></label>
        </div>
        <div class="row">
          <div><label data-ui-fr="CSV, Excel, JSONL ou résultats JSON enregistrés">CSV, Excel, JSONL or saved scoring JSON</label><input id="d-file" type="file" accept=".csv,.xlsx,.xls,.jsonl,.json" /></div>
        </div>
        <p id="d-offline-hint" hidden data-ui-fr="Choisissez la colonne des prédictions du modèle. Pour l’évaluation, ajoutez une colonne distincte d’annotations humaines. Le texte des conversations est facultatif.">Choose the column with your model’s predictions. Add a separate human label column for evaluation. Conversation text is optional.</p>
        <p id="d-json-hint" hidden data-ui-fr="Résultats enregistrés détectés. L’application reconstruit le rapport localement à partir des probabilités enregistrées.">Saved scoring results detected. The app will rebuild the full report locally from the saved probabilities.</p>
        <div id="d-columns" style="display:none">
          <div class="grid" id="d-fields">
            <div><label id="d-text-label" data-ui-fr="Colonne des conversations">Conversation column</label><select id="d-col-text"></select></div>
            <div hidden><label data-ui-fr="Colonne des prédictions du modèle">LLM prediction column</label><select id="d-col-prediction"></select></div>
            <div><label data-ui-fr="Colonne des annotations humaines (facultative)">Human label column (optional)</label><select id="d-col-label"><option value="">—</option></select></div>
            <div hidden><label data-ui-fr="Colonne des identifiants (facultative)">Row ID column (optional)</label><select id="d-col-id"></select></div>
            <div><label data-ui-fr="Limiter aux N premières lignes (vide = toutes)">Limit to first N rows (empty = all)</label><input id="d-limit" type="number" min="1" /></div>
          </div>
        </div>
      </div>

      <div class="panel" id="d-anon">
        <h3 data-ui-fr="Anonymisation avant envoi">Anonymization before sending</h3>
        <p>Emails, phone numbers and likely names are masked locally before scoring.
          Name detection can miss names or mask other words. Check the preview and add patterns for your data.</p>
        <div>
          <label data-ui-fr="Expressions régulières personnalisées (une par ligne)">Custom regex patterns (one per line)</label>
          <textarea id="d-anon-custom" rows="3" placeholder="\\bcustomer number \\d+\\b"></textarea>
          <div id="d-anon-regex-err"></div>
        </div>
      </div>

      <div class="panel" id="d-mapping">
        <h3 id="d-mapping-title" data-ui-fr="Correspondance des annotations humaines">Human label mapping</h3>
        <p id="d-syn-help" data-ui-fr="Saisissez les annotations de chaque classe en les séparant par des virgules. La correspondance ignore la casse et les espaces. Effacez un champ pour retrouver ses valeurs par défaut.">Enter comma-separated labels for each class. Matching ignores capitalization and spaces. Clear a field to restore its default labels.</p>
        <div class="grid">
          <div><label for="d-syn-cold">Cold</label><input id="d-syn-cold" type="text" aria-describedby="d-syn-help" /></div>
          <div><label for="d-syn-warm">Warm</label><input id="d-syn-warm" type="text" aria-describedby="d-syn-help" /></div>
          <div><label for="d-syn-hot">Hot</label><input id="d-syn-hot" type="text" aria-describedby="d-syn-help" /></div>
        </div>
        <p id="d-label-preview" aria-live="polite"></p>
        <div id="d-unmapped-labels"></div>
        <div id="d-syn-error" role="status"></div>
      </div>

      <div class="row">
        <button id="d-load" data-ui-fr="Charger ou actualiser">Load / refresh</button>
        <span id="d-count" class="shrink" style="align-self:center;color:var(--muted);"></span>
      </div>

      <div id="d-dist" class="panel" style="display:none">
        <h3 data-ui-fr="Répartition des annotations">Label distribution</h3>
        <div id="d-dist-body"></div>
      </div>

      <div id="d-preview" class="panel" style="display:none">
        <h3 data-ui-fr="Aperçu de l’anonymisation (3 premières lignes)">Anonymization preview (first 3 rows)</h3>
        <p data-ui-fr="Dans le texte envoyé au modèle, « user » désigne le client et « bot » le commercial, le conseiller ou le chatbot.">In the text sent to the model, “user” means the customer and “bot” means the salesperson, agent or chatbot.</p>
        <p id="d-speaker-note" class="status warn" role="status" hidden></p>
        <div id="d-preview-body"></div>
      </div>

      <div id="d-errors" role="alert"></div>
    </section>
  `;

  const $ = <T extends HTMLElement>(id: string) => host.querySelector('#' + id) as T;
  const fileInput = $<HTMLInputElement>('d-file');
  const offline = $<HTMLInputElement>('d-offline');
  const colText = $<HTMLSelectElement>('d-col-text');
  const colLabel = $<HTMLSelectElement>('d-col-label');
  const colPrediction = $<HTMLSelectElement>('d-col-prediction');
  const colId = $<HTMLSelectElement>('d-col-id');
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
    'd-score': 'dataMode', 'd-offline': 'dataMode',
    'd-file': 'file', 'd-col-text': 'colText', 'd-col-label': 'colLabel',
    'd-col-prediction': 'colPrediction', 'd-col-id': 'colId',
    'd-limit': 'limitN', 'd-anon-custom': 'customPatterns',
    'd-syn-cold': 'synCold', 'd-syn-warm': 'synWarm', 'd-syn-hot': 'synHot'
  });
  anonCustom.value = state.anon.customPatterns.join('\n');
  synCold.value = state.synonyms.cold.join(', ');
  synWarm.value = state.synonyms.warm.join(', ');
  synHot.value = state.synonyms.hot.join(', ');
  if (state.limitN !== null) limit.value = String(state.limitN);

  let table: ParsedTable | null = null;
  let saved: RowResult[] | null = null;

  function selectedRows() {
    const max = parseInt(limit.value, 10);
    const rows = table?.rows ?? [];
    return max > 0 ? rows.slice(0, max) : rows;
  }

  function readSynonyms(): LabelSynonyms {
    function aliases(field: HTMLInputElement, className: ClassName) {
      const values = field.value.split(',').map(value => value.trim()).filter(Boolean);
      return values.length ? values : DEFAULT_SYNONYMS[className];
    }
    return { cold: aliases(synCold, 'cold'), warm: aliases(synWarm, 'warm'), hot: aliases(synHot, 'hot') };
  }

  function previewHumanLabels() {
    const preview = $('d-label-preview');
    const unmapped = $('d-unmapped-labels');
    unmapped.replaceChildren();
    const column = colLabel.value;
    if (!table || !column) {
      setInterfaceLabel(preview, table ? 'Select a human label column to preview its mapping.' : '',
        table ? 'Sélectionnez une colonne d’annotations humaines pour voir les correspondances.' : '');
      return;
    }
    const values = [...new Set(selectedRows().map(row => String(row[column] ?? '').trim()).filter(Boolean))];
    try {
      const { labels } = normaliseLabels(values, readSynonyms());
      function mappingSummary(unmappedLabel: string, more: string, empty: string) {
        const entries = values.slice(0, 20).map((value, index) => `“${value}” → ${labels[index] ?? unmappedLabel}`);
        if (values.length > entries.length) entries.push(`+${values.length - entries.length} ${more}`);
        return `${column} · ${entries.join(' · ') || empty}`;
      }
      setInterfaceLabel(preview, mappingSummary('unmapped', 'more', 'No labels in the selected rows.'),
        mappingSummary('non associé', 'autres', 'Aucune annotation dans les lignes sélectionnées.'));
      for (const [index, value] of values.entries()) {
        if (labels[index] || value.includes(',')) continue;
        const label = document.createElement('label');
        const prompt = document.createElement('span');
        setInterfaceLabel(prompt, `Assign “${value}” `, `Associer « ${value} » `);
        label.append(prompt);
        const select = document.createElement('select');
        select.add(new Option('Choose a class', ''));
        setInterfaceLabel(select.options[0], 'Choose a class', 'Choisir une classe');
        for (const name of CLASSES) select.add(new Option(name, name));
        select.onchange = () => {
          if (!select.value) return;
          const name = select.value as ClassName;
          const field = { cold: synCold, warm: synWarm, hot: synHot }[name];
          field.value = [...readSynonyms()[name], value].join(', ');
          previewHumanLabels();
          (unmapped.querySelector('select') ?? field).focus();
        };
        label.append(select);
        unmapped.append(label);
      }
    } catch (error) {
      const message = (error as Error).message;
      setInterfaceLabel(preview, message, message);
    }
  }

  function updateMode() {
    const local = offline.checked || !!saved;
    $('d-mode').hidden = !!saved;
    $('d-anon').hidden = local;
    $('d-mapping').hidden = !!saved;
    $('d-offline-hint').hidden = !offline.checked || !!saved;
    $('d-json-hint').hidden = !saved;
    setInterfaceLabel($('d-load'), local ? 'View results' : 'Load / refresh',
      local ? 'Afficher les résultats' : 'Charger ou actualiser');
    setInterfaceLabel($('d-text-label'), local ? 'Conversation column (optional)' : 'Conversation column',
      local ? 'Colonne des conversations (facultative)' : 'Colonne des conversations');
    setInterfaceLabel($('d-mapping-title'), local ? 'Prediction and human label mapping' : 'Human label mapping',
      local ? 'Correspondance des prédictions et des annotations' : 'Correspondance des annotations humaines');
    colPrediction.parentElement!.hidden = colId.parentElement!.hidden = !local;
    errors.replaceChildren();
    synError.replaceChildren();
    dist.style.display = preview.style.display = 'none';
    $('d-columns').style.display = table ? '' : 'none';
    const size = table?.rows.length ?? saved?.length;
    count.textContent = size ? size + ' rows imported' : '';
    if (!table) {
      previewHumanLabels();
      return;
    }
    const { headers } = table;
    function fill(select: HTMLSelectElement, blank: string, selected: string) {
      select.replaceChildren();
      if (blank) select.add(new Option(blank, ''));
      for (const header of headers) select.add(new Option(header, header));
      select.value = selected;
    }
    if (local) {
      const columns = suggestPredictionColumns(headers);
      fill(colPrediction, text('Choose a column', 'Choisir une colonne'), columns.prediction);
      fill(colId, 'Use row numbers', columns.id);
      fill(colText, '—', columns.text);
      fill(colLabel, '—', columns.label);
    } else {
      fill(colText, '', headers.find(h => /conv|text|message/i.test(h)) ?? headers[0]);
      const { label } = suggestPredictionColumns(headers);
      fill(colLabel, '—', label || headers.find(h => /^label[ _-]?1?$/i.test(h)) || '');
    }
    previewHumanLabels();
  }

  // The two imports use independent mappings so a prediction code cannot alter later scoring.
  let otherMapping = CLASSES.map((c, i) => [...DEFAULT_SYNONYMS[c], 'ABC'[i]].join(', '));
  $('d-mode').onchange = () => {
    const fields = [synCold, synWarm, synHot];
    const previous = fields.map(field => field.value);
    fields.forEach((field, i) => { field.value = otherMapping[i]; });
    otherMapping = previous;
    updateMode();
  };
  colPrediction.onchange = () => {
    if (colLabel.value === colPrediction.value) colLabel.value = '';
    previewHumanLabels();
  };
  colLabel.onchange = () => {
    synError.replaceChildren();
    errors.replaceChildren();
    previewHumanLabels();
  };
  for (const field of [synCold, synWarm, synHot, limit]) field.oninput = previewHumanLabels;

  fileInput.onchange = async () => {
    const f = fileInput.files?.[0];
    if (!f) return;
    table = null;
    saved = null;
    state.rows = [];
    updateMode();
    try {
      if (f.name.toLowerCase().endsWith('.json')) {
        const text = await f.text();
        if (fileInput.files?.[0] !== f) return;
        const results = importResultsJson(text.replace(/^\uFEFF/, ''), f.name);
        if (!results.length) throw new Error('The scoring export has no results.');
        saved = results;
      } else {
        const parsed = await readFile(f);
        if (fileInput.files?.[0] !== f) return;
        if (!parsed.headers.length || !parsed.rows.length) throw new Error('No records found.');
        table = parsed;
      }
      updateMode();
    } catch (e) {
      if (fileInput.files?.[0] !== f) return;
      errors.innerHTML = `<div class="status err">File read error: ${esc((e as Error).message)}</div>`;
    }
  };

  $('d-load').onclick = () => {
    synError.className = '';
    synError.textContent = '';
    if (saved) {
      rememberResults(saved);
      openResults?.();
      return;
    }
    if (!table) { errors.innerHTML = `<div class="status err">Import a file first.</div>`; return; }
    const patterns = anonCustom.value.split('\n').map(l => l.trim()).filter(Boolean);
    const regexErrs = offline.checked ? [] : validateCustomPatterns(patterns);
    if (regexErrs.length) {
      anonErr.innerHTML = regexErrs.map(e =>
        `<div class="status err">Regex line ${e.index + 1}: ${esc(e.error)}</div>`).join('');
      return;
    } else {
      anonErr.innerHTML = '';
    }
    const synonyms = readSynonyms();

    const lim = parseInt(limit.value, 10);
    const limitN = lim > 0 ? lim : null;

    const colT = colText.value;
    const colL = colLabel.value;

    const rawRows = selectedRows();
    if (offline.checked) {
      const columns = { prediction: colPrediction.value, label: colL, text: colT, id: colId.value };
      errors.replaceChildren();
      try {
        const predictions = readPredictions(rawRows, columns, synonyms);
        rememberPredictions({ name: fileInput.files![0].name, columns, rows: predictions });
      } catch (e) {
        synError.className = 'status err';
        synError.textContent = (e as Error).message;
        return;
      }
      count.textContent = rawRows.length + ' rows loaded locally';
      openResults?.();
      return;
    }
    const labelsRaw = colL ? rawRows.map(r => r[colL]) : [];
    let mapped: ReturnType<typeof normaliseLabels>;
    errors.replaceChildren();
    try {
      mapped = normaliseLabels(labelsRaw, synonyms);
    } catch (e) {
      synError.className = 'status err';
      synError.textContent = (e as Error).message;
      return;
    }
    const { labels, unknown } = mapped;

    if (unknown.length) {
      const list = unknown.slice(0, 50).map(u => `label row ${u.row} — “${esc(u.value)}”`).join('<br>');
      errors.innerHTML = `<div class="status err">${unknown.length} labels didn’t match. Add them under Human label mapping and click Load / refresh.<br>${list}</div>`;
      return;
    }

    state.anon = { ...DEFAULT_ANON, customPatterns: patterns };
    state.synonyms = synonyms;
    state.limitN = limitN;
    const contextualRows: number[] = [];
    const rows: DataRow[] = rawRows.map((r, i) => {
      const cell = r[colT];
      let turns: ReturnType<typeof conversationTurns>;
      let inputError: string | undefined;
      try {
        turns = conversationTurns(cell);
        const messages = turns.filter(t => t.content.trim());
        if (!messages.length) inputError = 'Empty conversation.';
        else if (messages.every(t => t.role === 'bot')) {
          inputError = text('Only sales or chatbot messages found. Add a customer message before scoring.',
            'Seuls des messages du conseiller ou du chatbot ont été détectés. Ajoutez un message du client avant l’évaluation.');
        } else if (messages.some(t => t.role !== 'bot' && t.role !== 'user')) {
          contextualRows.push(i + 1);
        }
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
        label: labels[i] ?? undefined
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
    const note = $('d-speaker-note');
    note.hidden = !contextualRows.length;
    if (contextualRows.length) {
      const examples = contextualRows.slice(0, 10).join(', ') + (contextualRows.length > 10 ? '…' : '');
      setInterfaceLabel(note,
        `Rows with unclear speaker roles (${contextualRows.length}) · ${examples}. The default prompts infer roles from context during scoring. For greater certainty, label the speakers in your file and reload it.`,
        `Lignes avec des rôles incertains (${contextualRows.length}) · ${examples}. Les prompts par défaut déduisent les rôles du contexte lors de l’évaluation. Pour lever le doute, précisez les rôles dans le fichier et rechargez-le.`);
    }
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
