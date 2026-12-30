import type { RowResult } from '../types';
import { groupRuns, type RunGroup } from '../articleRuns';
import { caption, fileName } from '../articleExports';
import { addFormHelp, fieldLabel } from './help';
import { mountFinalEvaluation } from './finalEvaluation';
import { mountResultTable } from './resultTable';
import { renderPredictions } from './predictionResults';
import { mountFusionWeights } from './fusionWeights';
import { methodDetails } from './methodDetails';
import { parseConversation } from '../parse';
import { downloadDictionary, downloadResultsCsv } from '../resultExport';
import { state } from './state';
import { setInterfaceLabel } from './language';

export function renderResults(host: HTMLElement): void {
  if (state.predictions) return renderPredictions(host, state.predictions);
  const sets = state.resultSets.includes(state.results) ? state.resultSets : [state.results];
  const groups = groupRuns(sets);
  const current = groups.at(-1);
  if (!current) {
    host.innerHTML = '<section class="tab" data-tab="results"><h2 data-ui-fr="Résultats">Results</h2><p data-ui-fr="Importez des prédictions dans Données ou lancez une évaluation.">Import existing predictions in Data or run scoring first.</p></section>';
    return;
  }
  host.innerHTML = `<section class="tab" data-tab="results">
    <h2 data-ui-fr="Résultats">Results</h2>
    <div id="report-content"></div>
  </section>`;
  const peers = groups.filter(group => group.dataset === current.dataset);
  renderRun(host.querySelector<HTMLElement>('#report-content')!, current, peers);
}

function renderRun(host: HTMLElement, group: RunGroup, peers: RunGroup[]) {
  const rows = group.rows;
  host.innerHTML = `
      <details class="panel article-fold" open>
        <summary data-ui-fr="Résultats par conversation">Conversation results</summary>
        <div id="r-weights"></div>
        <div class="row">
          <button id="r-download" data-ui-fr="Télécharger le CSV">Download CSV</button>
          <button id="r-download-details" class="secondary" data-ui-fr="Télécharger le CSV détaillé">Download detailed CSV</button>
          <button id="r-dictionary" class="secondary" data-ui-fr="Dictionnaire des données (CSV)">Data dictionary CSV</button>
          <span id="r-count" class="shrink" style="align-self:center;color:var(--muted)"></span>
        </div>
        <label class="checkbox-label">
          <input id="r-include-original" type="checkbox" /> Include original conversation text in the detailed CSV
        </label>
        <div id="r-browser"></div><p id="r-row-caption" class="article-caption"></p>
      </details>
      <div id="r-final-eval"></div>
      <dialog id="r-conversation" class="conversation-dialog" aria-labelledby="r-conversation-title">
        <div class="conversation-heading">
          <h3 id="r-conversation-title"></h3>
          <form method="dialog"><button class="secondary" autofocus data-ui-fr="Fermer">Close</button></form>
        </div>
        <h4>${fieldLabel('textAnonymised')}</h4>
        <div id="r-conversation-body"></div>
        <details id="r-conversation-original" hidden>
          <summary>${fieldLabel('textOriginal')}</summary>
          <pre></pre>
        </details>
        <div id="r-calculation"></div>
      </dialog>
  `;
  const $ = <T extends HTMLElement>(id: string) => host.querySelector('#' + id) as T;
  addFormHelp(host, { 'r-include-original': 'includeOriginal' });
  const results = rows.filter(r => r.status === 'ok');
  const invalid = rows.filter(r => r.status === 'invalid' || r.status === 'invalid_output').length;
  const count = $<HTMLSpanElement>('r-count');
  count.textContent = `${results.length} scored, ${invalid} invalid, ${rows.length - results.length - invalid} errors`;

  const download = $<HTMLButtonElement>('r-download');
  const detailed = $<HTMLButtonElement>('r-download-details');
  $('r-dictionary').onclick = () => downloadDictionary(fileName(group, results.length, 'dictionary', 'csv'));
  const refreshTable = mountResultTable($('r-browser'), rows,
    row => showConversation($<HTMLDialogElement>('r-conversation'), row),
    matches => {
      $('r-row-caption').textContent = caption(group, matches.length);
      download.disabled = detailed.disabled = matches.length === 0;
      download.onclick = () => downloadResultsCsv(matches, undefined, fileName(group, matches.length, 'conversations', 'csv'));
      detailed.onclick = () => downloadResultsCsv(matches, {
        includeOriginal: $<HTMLInputElement>('r-include-original').checked
      }, fileName(group, matches.length, 'details', 'csv'));
    }
  );
  const refreshEvaluation = () => mountFinalEvaluation($('r-final-eval'), rows, group, peers);
  mountFusionWeights($('r-weights'), rows, () => {
    refreshTable();
    refreshEvaluation();
  });
  refreshEvaluation();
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
      if (turn.role === 'bot') setInterfaceLabel(role, 'Agent / chatbot', 'Conseiller / chatbot');
      else if (turn.role === 'user') setInterfaceLabel(role, 'Customer / prospect', 'Client / prospect');
      else if (turn.role === 'unattributed') setInterfaceLabel(role, 'Unattributed text', 'Texte sans attribution');
      else setInterfaceLabel(role, turn.role.replace('speaker', 'Speaker'), turn.role.replace('speaker', 'Intervenant'));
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
  dialog.querySelector('#r-calculation')!.innerHTML = methodDetails(row);
  dialog.showModal();
}
