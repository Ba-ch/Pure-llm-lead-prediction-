/** App entry: tabs, shared layout, state hydration. */
import './style.css';
import { mountTabs, refreshTabLabels, type TabId } from './ui/tabs';
import { renderSettings } from './ui/settings';
import { renderData } from './ui/data';
import { refreshScoringRows, renderScoring } from './ui/scoring';
import { renderResults } from './ui/results';
import { renderComparison } from './ui/comparison';
import { renderErrors } from './ui/errors';
import { renderGuide } from './ui/guide';
import { hydrateSettings, state } from './ui/state';
import { initializeLanguage, refreshInterfaceLabels, setLanguage, text } from './ui/language';

const language = initializeLanguage();
hydrateSettings();

const app = document.getElementById('app')!;
app.innerHTML = `
  <header>
    <div>
      <h1>ConversaScore</h1>
      <p id="app-subtitle"></p>
    </div>
    <div class="header-controls">
      <span class="warn-badge" id="app-privacy"></span>
      <div class="language-control">
        <label for="app-language"></label>
        <select id="app-language">
          <option value="en" lang="en">English</option>
          <option value="fr" lang="fr">Français</option>
        </select>
      </div>
    </div>
  </header>
`;

const nav = document.createElement('div');
app.appendChild(nav);
const languageSelect = app.querySelector<HTMLSelectElement>('#app-language')!;
languageSelect.value = language;

function refreshLanguage() {
  app.querySelector('#app-subtitle')!.textContent = text(
    'Assessing motivation across communication channels',
    'Évaluation de la motivation quel que soit le canal de communication'
  );
  app.querySelector('label[for="app-language"]')!.textContent = text('Language', 'Langue');
  app.querySelector('#app-privacy')!.textContent = text(
    'Live scoring sends data to your provider. Imported results stay in your browser.',
    'L’évaluation envoie les données au fournisseur. Les résultats importés restent dans votre navigateur.'
  );
  refreshTabLabels(nav);
}
refreshLanguage();

const main = document.createElement('main');
app.appendChild(main);

// Create one host per tab; UI modules render lazily on first show.
const hosts: Record<TabId, HTMLElement> = {
  guide:    document.createElement('div'),
  settings: document.createElement('div'),
  data:     document.createElement('div'),
  scoring:  document.createElement('div'),
  results:  document.createElement('div'),
  comparison: document.createElement('div'),
  errors:   document.createElement('div')
};
for (const h of Object.values(hosts)) main.appendChild(h);

const rendered: Record<TabId, boolean> = {
  guide: false, settings: false, data: false, scoring: false, results: false, comparison: false, errors: false
};

const showTab = mountTabs(nav, (id: TabId) => {
  console.log('[Tabs] onShow called:', id, 'state.results.length:', state.results.length);
  if (id === 'results' || id === 'errors') {
    // Always re-render these, they read state.results
    rendered[id] = false;
  }
  if (rendered[id]) {
    if (id === 'scoring') refreshScoringRows(hosts.scoring);
    refreshInterfaceLabels(hosts[id]);
    return;
  }
  rendered[id] = true;
  console.log('[Tabs] Rendering tab:', id);
  switch (id) {
    case 'guide':    renderGuide(hosts.guide, tab => showTab(tab)); break;
    case 'settings': renderSettings(hosts.settings); break;
    case 'data':     renderData(hosts.data, () => showTab('results')); break;
    case 'scoring':  renderScoring(hosts.scoring); break;
    case 'results':  renderResults(hosts.results); break;
    case 'comparison': renderComparison(hosts.comparison); break;
    case 'errors':   renderErrors(hosts.errors); break;
  }
  refreshInterfaceLabels(hosts[id]);
});

languageSelect.onchange = () => {
  setLanguage(languageSelect.value === 'fr' ? 'fr' : 'en');
  refreshLanguage();
  if (rendered.guide) renderGuide(hosts.guide, showTab);
  refreshInterfaceLabels(main);
};
