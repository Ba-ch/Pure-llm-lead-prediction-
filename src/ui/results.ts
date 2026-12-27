import type { RowResult } from '../types';
import { groupRuns, type RunGroup } from '../articleRuns';
import { caption, fileName } from '../articleExports';
import { addFormHelp, fieldLabel } from './help';
import { mountFinalEvaluation } from './finalEvaluation';
import { mountResultTable } from './resultTable';
import { methodDetails } from './methodDetails';
import { parseConversation } from '../parse';
import { downloadDictionary, downloadResultsCsv } from '../resultExport';
import { state } from './state';

export function renderResults(host: HTMLElement): void {
  const sets = state.resultSets.includes(state.results) ? state.resultSets : [state.results];
  const groups = groupRuns(sets);
  if (!groups.length) {
    host.innerHTML = '<section class="tab" data-tab="results"><h2>Results</h2><p>Run scoring or import a scoring export first.</p></section>';
    return;
  }
  host.innerHTML = `<section class="tab" data-tab="results">
    <h2>Results</h2>
    <div class="article-selectors">
      <label>Dataset<select id="report-dataset" data-help-key="dataset"></select></label>
      <label>Provider<select id="report-provider" data-help-key="reportProvider"></select></label>
      <label>Model and run<select id="report-run" data-help-key="reportRun"></select></label>
    </div>
    <div id="report-content"></div>
  </section>`;
  const selector = (id: string) => host.querySelector<HTMLSelectElement>('#report-' + id)!;
  const dataset = selector('dataset'), provider = selector('provider'), run = selector('run');
  function choose(current: RunGroup) {
    const sameDataset = groups.filter(g => g.dataset === current.dataset);
    const sameProvider = sameDataset.filter(g => g.provider === current.provider);
    dataset.replaceChildren(...[...new Set(groups.map(g => g.dataset))].map(name => new Option(name, name)));
    provider.replaceChildren(...[...new Set(sameDataset.map(g => g.provider))].map(name => new Option(name, name)));
    run.replaceChildren(...sameProvider.map(g => new Option(g.model + ' · ' + (sameDataset.indexOf(g) + 1), String(groups.indexOf(g)))));
    dataset.value = current.dataset;
    provider.value = current.provider;
    run.value = String(groups.indexOf(current));
    renderRun(host.querySelector<HTMLElement>('#report-content')!, current, sameDataset);
  }
  dataset.onchange = () => choose(groups.filter(g => g.dataset === dataset.value).at(-1)!);
  provider.onchange = () => choose(groups.filter(g => g.dataset === dataset.value && g.provider === provider.value).at(-1)!);
  run.onchange = () => choose(groups[Number(run.value)]);
  choose(groups.at(-1)!);
}

function renderRun(host: HTMLElement, group: RunGroup, peers: RunGroup[]) {
  const rows = group.rows;
  host.innerHTML = `
      <details class="panel article-fold" open>
        <summary>Conversation results</summary>
        <div class="row">
          <button id="r-download">Download CSV</button>
          <button id="r-download-details" class="secondary">Download detailed CSV</button>
          <button id="r-dictionary" class="secondary">Data dictionary CSV</button>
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
          <form method="dialog"><button class="secondary" autofocus>Close</button></form>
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
  mountResultTable($('r-browser'), rows,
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
  mountFinalEvaluation($('r-final-eval'), rows, group, peers);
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
  dialog.querySelector('#r-calculation')!.innerHTML = methodDetails(row);
  dialog.showModal();
}
