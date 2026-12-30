/** App entry: tabs, shared layout, state hydration. */
import './style.css';
import { mountTabs, type TabId } from './ui/tabs';
import { renderSettings } from './ui/settings';
import { renderData } from './ui/data';
import { refreshScoringRows, renderScoring } from './ui/scoring';
import { renderResults } from './ui/results';
import { renderComparison } from './ui/comparison';
import { renderErrors } from './ui/errors';
import { renderGuide } from './ui/guide';
import { hydrateSettings, state } from './ui/state';

hydrateSettings();

const app = document.getElementById('app')!;
app.innerHTML = `
  <header>
    <h1><span class="lab-icon" aria-hidden="true">🧪</span> Commercial Intent Scoring — logprobs</h1>
    <span class="warn-badge">Live scoring sends data to your provider. Imported results stay in your browser.</span>
  </header>
`;

const nav = document.createElement('div');
app.appendChild(nav);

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
});
