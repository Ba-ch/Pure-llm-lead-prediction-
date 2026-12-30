import { addFormHelp, fieldLabel, helpIcon } from './help';
import { setInterfaceLabel } from './language';
/** Saved model connections and live verification of candidate token probabilities. */
import { chatCompletion, connectionBaseUrl, listOllamaModels, ollamaEndpointInput, usesReasoningNone, validateLlmSettings, vertexEndpointInput, type ChatResponse } from '../llm';
import { MAX_TOP_LOGPROBS, MIN_TOP_LOGPROBS, OLLAMA_BASE_URL, OPENAI_BASE_URL, PROVIDERS, vertexDefaultBaseUrl } from '../providers';
import { DEFAULT_SETTINGS, loadConnections, saveConnection, selectConnection, type LlmConnection } from '../storage';
import type { LlmProvider, LlmSettings } from '../types';
import { state } from './state';

export function renderSettings(host: HTMLElement): void {
  host.innerHTML = `
    <section class="tab" data-tab="settings">
      <h2 data-ui-fr="Configuration du modèle">Model Configuration</h2>
      <div class="panel">
        <div class="status warn">Your browser sends conversations directly to the selected provider. Anonymize them in the Data tab before scoring.</div>
      </div>
      <div class="panel">
        <label for="s-connection" data-ui-fr="Connexion enregistrée">Saved connection</label>
        <div class="row">
          <select id="s-connection"></select>
          <button id="s-add" class="secondary shrink" data-ui-fr="Ajouter une connexion">Add connection</button>
        </div>
        <div class="grid">
          <div>
            <label for="s-provider" data-ui-fr="Fournisseur">Provider</label>
            <select id="s-provider"></select>
            <small id="s-provider-hint"></small>
          </div>
          <div>
            <label for="s-model" data-ui-fr="Nom du modèle">Model name</label>
            <input id="s-model" type="text" list="s-models" aria-describedby="s-model-hint" required />
            <datalist id="s-models"></datalist>
            <small id="s-model-hint"></small>
            <div id="s-ollama-models" hidden>
              <div class="row">
                <label for="s-pulled-models" hidden data-ui-fr="Modèles téléchargés">Locally pulled models</label>
                <select id="s-pulled-models" aria-label="Locally pulled models" hidden></select>
                <button id="s-load-models" class="secondary shrink" data-ui-fr="Charger les modèles locaux">Load local models</button>
              </div>
              <small id="s-model-list-status" role="status"></small>
            </div>
          </div>
          <div>
            <label id="s-url-label" for="s-url" data-ui-fr="URL de base">Base URL</label>
            <input id="s-url" type="url" aria-describedby="s-url-hint" />
            <small id="s-url-hint"></small>
          </div>
          <div>
            <label for="s-top" data-ui-fr="Probabilités candidates pour la méthode 2 et le test de connexion">Top log probabilities for Method 2 and connection tests</label>
            <input id="s-top" type="number" min="${MIN_TOP_LOGPROBS}" max="${MAX_TOP_LOGPROBS}" step="1" required />
            <small>Method 1 always requests 20 candidates.</small>
            <small>Request 10–20 candidates. Scoring needs at least 10 usable candidates.</small>
          </div>
        </div>
        <div id="s-vertex" hidden>
          <div class="grid">
            <div>
              <label for="s-project" data-ui-fr="Identifiant du projet Google Cloud">Google Cloud project ID</label>
              <input id="s-project" type="text" />
            </div>
            <div>
              <label for="s-location" data-ui-fr="Emplacement Google Cloud">Google Cloud location</label>
              <input id="s-location" type="text" placeholder="global" />
            </div>
          </div>
        </div>
        <div id="s-credentials">
          <label id="s-key-label" for="s-key" data-ui-fr="Clé API OpenAI">OpenAI API key</label>
          <input id="s-key" type="password" autocomplete="off" />
          <small id="s-key-hint"></small>
          <div id="s-remember-box">
            <label style="display:flex;align-items:center;gap:6px">
              <input id="s-remember" type="checkbox" /> Remember this connection’s key on this device
            </label>
          </div>
        </div>
        <p><small>Anthropic Claude is excluded because its API does not expose token log probabilities.</small></p>
        <details>
          <summary data-ui-fr="Paramètres avancés des requêtes">Advanced request settings</summary>
          <p>${fieldLabel('temperature')} 0 · ${fieldLabel('max_tokens')} 1 · ${fieldLabel('logprobs')} enabled</p>
          <div class="grid">
            <div id="s-token-settings">
              <label for="s-maxparam" data-ui-fr="Paramètre de limite de tokens">Token limit parameter</label>
              <select id="s-maxparam">
                <option value="max_tokens">max_tokens</option>
                <option value="max_completion_tokens">max_completion_tokens</option>
              </select>
              <small id="s-automatic" hidden>Selected automatically for this OpenAI model.</small>
            </div>
            <div>
              <label for="s-conc" data-ui-fr="Nombre de requêtes simultanées">Concurrency (parallel calls)</label>
              <input id="s-conc" type="number" min="1" max="20" />
            </div>
            <div>
              <label for="s-timeout" data-ui-fr="Délai par requête (ms)">Timeout per call (ms)</label>
              <input id="s-timeout" type="number" min="1000" step="1000" />
            </div>
          </div>
        </details>
        <div class="row">
          <button id="s-test" class="secondary" data-ui-fr="Tester le modèle et vérifier les logprobs">Test Model &amp; Verify Logprobs</button>
          <button id="s-save" data-ui-fr="Enregistrer et utiliser">Save and use</button>
          <button id="s-clear" class="danger" data-ui-fr="Effacer la clé">Clear credential</button>
        </div>
        <div id="s-status" role="status" aria-live="polite"></div>
        <div id="s-sample" class="table-wrap" hidden></div>
      </div>
    </section>
  `;

  const $ = <T extends HTMLElement>(id: string) => host.querySelector<T>(`#${id}`)!;
  const select = $<HTMLSelectElement>('s-connection');
  const providerSelect = $<HTMLSelectElement>('s-provider');
  const url = $<HTMLInputElement>('s-url');
  const model = $<HTMLInputElement>('s-model');
  const key = $<HTMLInputElement>('s-key');
  const project = $<HTMLInputElement>('s-project');
  const location = $<HTMLInputElement>('s-location');
  const maxParam = $<HTMLSelectElement>('s-maxparam');
  const top = $<HTMLInputElement>('s-top');
  const conc = $<HTMLInputElement>('s-conc');
  const timeout = $<HTMLInputElement>('s-timeout');
  const remember = $<HTMLInputElement>('s-remember');
  const status = $('s-status');
  const sample = $('s-sample');
  const test = $<HTMLButtonElement>('s-test');
  const listButton = $<HTMLButtonElement>('s-load-models');
  const pulledSelect = $<HTMLSelectElement>('s-pulled-models');
  const pulledLabel = host.querySelector<HTMLLabelElement>('label[for="s-pulled-models"]')!;
  let connections = loadConnections();
  let editing: LlmConnection | undefined = state.connection;
  let revision = 0;
  let ollamaListRevision = 0;
  let manualMaxParam = DEFAULT_SETTINGS.maxTokensParam;
  let keyEdited = false;

  const selectedProvider = () => providerSelect.value as LlmProvider;
  for (const [id, provider] of Object.entries(PROVIDERS)) providerSelect.add(new Option(provider.name, id));

  function showStatus(kind: 'ok' | 'warn' | 'err' | '', message: string): void {
    status.className = message ? `status ${kind}` : '';
    status.textContent = message;
    sample.hidden = true;
  }

  function updateHints(): void {
    const provider = selectedProvider();
    const hints: Record<string, string> = PROVIDERS[provider].models;
    $('s-model-hint').textContent = Object.hasOwn(hints, model.value.trim()) ? hints[model.value.trim()] : 'Choose a suggested model or enter a custom model ID.';
    if (provider === 'vertex_gemini') url.placeholder = vertexDefaultBaseUrl(location.value.trim());
    let forcedParam: LlmSettings['maxTokensParam'] | undefined;
    if (provider === 'openai') {
      const custom = URL.canParse(url.value) && new URL(url.value).hostname !== 'api.openai.com';
      setInterfaceLabel($('s-key-label'), custom ? 'Server API key (if required)' : 'OpenAI API key',
        custom ? 'Clé API du serveur (si nécessaire)' : 'Clé API OpenAI');
      $('s-key-hint').textContent = custom ? 'Leave blank if this server requires no key. Never send an OpenAI key to another server.' : 'Use your OpenAI API key.';
      $('s-url-hint').textContent = custom ? 'For vLLM, use the base URL ending in /v1. Use HTTPS or a local tunnel for remote servers.' : '';
    }
    if (provider === 'openai' && URL.canParse(url.value)) {
      if (usesReasoningNone(url.value, model.value.trim())) forcedParam = 'max_completion_tokens';
      else if (new URL(url.value).hostname === 'api.openai.com' && /^gpt-4\.1(?:-mini|-nano)?(?:-\d{4}-\d{2}-\d{2})?$/.test(model.value.trim())) forcedParam = 'max_tokens';
    }
    maxParam.disabled = forcedParam !== undefined;
    maxParam.value = forcedParam ?? manualMaxParam;
    $('s-automatic').hidden = !forcedParam;
  }

  function resetModelList(): void {
    ollamaListRevision++;
    pulledSelect.hidden = true;
    pulledLabel.hidden = true;
    pulledSelect.replaceChildren();
    $('s-model-list-status').textContent = '';
  }

  function updateProviderFields(): void {
    const provider = selectedProvider();
    const vertex = provider === 'vertex_gemini';
    const ollama = provider === 'ollama';
    $('s-provider-hint').textContent = PROVIDERS[provider].hint;
    $('s-vertex').hidden = !vertex;
    $('s-credentials').hidden = ollama;
    $('s-remember-box').hidden = provider !== 'openai';
    $('s-clear').hidden = ollama;
    $('s-ollama-models').hidden = !ollama;
    $('s-token-settings').hidden = provider !== 'openai';
    if (vertex) {
      setInterfaceLabel($('s-key-label'), 'Google Cloud OAuth access token', 'Jeton OAuth Google Cloud');
      $('s-key-hint').textContent = 'Paste a short-lived token from gcloud auth print-access-token.';
    }
    setInterfaceLabel($('s-url-label'), ollama ? 'Ollama base URL' : 'Base URL', ollama ? 'URL de base Ollama' : 'URL de base');
    $('s-url-hint').textContent = vertex ? 'Leave blank to use the Google endpoint for this location.' :
      ollama ? 'Use the native Ollama URL. For /v1/chat/completions, choose OpenAI.' : '';
    url.placeholder = ollama ? OLLAMA_BASE_URL : OPENAI_BASE_URL;
    model.placeholder = provider === 'openai' ? 'gpt-6-luna' : vertex ? 'gemini-2.5-flash' : 'qwen2.5:7b';
    $('s-models').replaceChildren(...Object.entries(PROVIDERS[provider].models).map(([id, hint]) => new Option(hint, id)));
    resetModelList();
    updateHints();
  }

  function readableUrl(settings: LlmSettings): string {
    if (settings.provider === 'ollama') return ollamaEndpointInput(settings.baseUrl);
    if (settings.provider === 'vertex_gemini') {
      const endpoint = vertexEndpointInput(settings.baseUrl);
      return endpoint === vertexDefaultBaseUrl(settings.gcpLocation ?? 'global') ? '' : endpoint;
    }
    return settings.baseUrl;
  }

  function fill(connection?: LlmConnection): void {
    revision++;
    editing = connection;
    select.replaceChildren(new Option('New connection', ''), ...connections.map(c =>
      new Option(`${c.settings.model} — ${PROVIDERS[c.settings.provider ?? 'openai'].name}`, c.id)
    ));
    select.value = connection?.id ?? '';
    const settings = connection?.settings ?? DEFAULT_SETTINGS;
    providerSelect.value = settings.provider ?? 'openai';
    url.value = readableUrl(settings);
    model.value = connection ? settings.model : '';
    key.value = settings.apiKey;
    keyEdited = false;
    project.value = settings.gcpProjectId ?? '';
    location.value = settings.gcpLocation ?? 'global';
    manualMaxParam = settings.maxTokensParam;
    top.value = String(settings.topLogprobs ?? MAX_TOP_LOGPROBS);
    conc.value = String(settings.concurrency);
    timeout.value = String(settings.timeoutMs);
    remember.checked = connection?.remember ?? false;
    updateProviderFields();
  }

  function readSettings(): LlmSettings {
    if (!top.checkValidity()) throw new Error('Set top_logprobs to a whole number from 10 to 20.');
    if (!conc.checkValidity() || !timeout.checkValidity()) throw new Error('Check concurrency and timeout in Advanced request settings.');
    const provider = selectedProvider();
    const settings: LlmSettings = {
      provider,
      baseUrl: url.value.trim(),
      model: model.value.trim(),
      apiKey: provider === 'ollama' ? '' : key.value.trim(),
      ...(provider === 'vertex_gemini' ? { gcpProjectId: project.value.trim(), gcpLocation: location.value.trim() } : {}),
      maxTokensParam: manualMaxParam,
      topLogprobs: top.valueAsNumber,
      concurrency: conc.valueAsNumber || DEFAULT_SETTINGS.concurrency,
      timeoutMs: timeout.valueAsNumber || DEFAULT_SETTINGS.timeoutMs
    };
    if (!settings.model) throw new Error('Enter the provider’s model name.');
    if (settings.baseUrl && !URL.canParse(settings.baseUrl)) throw new Error('Enter a valid base URL, including http:// or https://.');
    if (!settings.baseUrl && provider === 'openai') throw new Error('Enter the OpenAI-compatible base URL.');
    settings.baseUrl = connectionBaseUrl(settings);
    if (!keyEdited && editing && key.value && key.value === editing.settings.apiKey && URL.canParse(editing.settings.baseUrl) &&
        new URL(settings.baseUrl).origin !== new URL(editing.settings.baseUrl).origin) {
      key.value = '';
      throw new Error('The base URL changed to a different host. Enter a fresh credential for that host.');
    }
    return settings;
  }

  host.addEventListener('input', () => {
    revision++;
    showStatus('', '');
  });
  model.oninput = location.oninput = updateHints;
  url.oninput = () => { updateHints(); resetModelList(); };
  key.oninput = () => { keyEdited = true; };
  maxParam.onchange = () => { manualMaxParam = maxParam.value as LlmSettings['maxTokensParam']; };
  providerSelect.onchange = () => {
    revision++;
    model.value = key.value = '';
    keyEdited = false;
    project.value = '';
    location.value = 'global';
    url.value = selectedProvider() === 'openai' ? OPENAI_BASE_URL : selectedProvider() === 'ollama' ? OLLAMA_BASE_URL : '';
    remember.checked = false;
    manualMaxParam = DEFAULT_SETTINGS.maxTokensParam;
    updateProviderFields();
    showStatus('', '');
  };
  select.onchange = () => {
    const connection = connections.find(c => c.id === select.value);
    if (connection) {
      selectConnection(connection.id);
      state.connection = connection;
    }
    fill(connection);
    showStatus('', connection ? 'Selected connection is active for scoring.' : '');
  };
  $('s-add').onclick = () => {
    fill();
    showStatus('', '');
    providerSelect.focus();
  };
  $('s-save').onclick = () => {
    try {
      const settings = readSettings();
      const connection = { id: editing?.id ?? crypto.randomUUID(), settings, remember: selectedProvider() === 'openai' && remember.checked };
      connections = saveConnection(connection);
      state.connection = connection;
      fill(connection);
      try {
        validateLlmSettings(settings);
        showStatus('ok', 'Connection saved and selected for scoring.');
      } catch (e) {
        showStatus('warn', `Connection saved. ${(e as Error).message}`);
      }
    } catch (e) {
      showStatus('err', (e as Error).message);
    }
  };
  $('s-clear').onclick = () => {
    revision++;
    try {
      if (editing && (editing.settings.provider ?? 'openai') === selectedProvider()) {
        const connection = { ...editing, remember: false, settings: { ...editing.settings, apiKey: '' } };
        connections = saveConnection(connection);
        state.connection = editing = connection;
        remember.checked = false;
      }
      key.value = '';
      showStatus('ok', 'Credential cleared.');
    } catch (e) {
      showStatus('err', (e as Error).message);
    }
  };

  listButton.onclick = async () => {
    resetModelList();
    const started = ollamaListRevision;
    const listStatus = $('s-model-list-status');
    listButton.disabled = true;
    listStatus.textContent = 'Loading local models…';
    try {
      const names = await listOllamaModels(url.value.trim(), Math.min(timeout.valueAsNumber || DEFAULT_SETTINGS.timeoutMs, 10_000));
      if (started !== ollamaListRevision) return;
      pulledSelect.replaceChildren(new Option('Choose a pulled model', ''), ...names.map(name => new Option(name, name)));
      pulledSelect.hidden = names.length === 0;
      pulledLabel.hidden = pulledSelect.hidden;
      listStatus.textContent = names.length ? `${names.length} local models found.` : 'No local models found. Pull a model in Ollama or enter an existing tag.';
    } catch (e) {
      if (started === ollamaListRevision) listStatus.textContent = (e as Error).message;
    } finally {
      listButton.disabled = false;
    }
  };
  pulledSelect.onchange = () => {
    if (!pulledSelect.value) return;
    model.value = pulledSelect.value;
    model.dispatchEvent(new Event('input', { bubbles: true }));
  };

  test.onclick = async () => {
    const started = ++revision;
    test.disabled = true;
    showStatus('', 'Requesting candidate log probabilities for one scoring token…');
    try {
      const result = await chatCompletion(readSettings(), [
        { role: 'system', content: 'Reply with exactly one digit from 1 to 9 and no other text.' },
        { role: 'user', content: 'What is 2 plus 3?' }
      ], { retries: 0 });
      if (started !== revision) return;
      showStatus('ok', `Verified ${result.top_logprobs.length} candidate log probabilities for ${result.model}.`);
      renderSample(sample, result);
    } catch (e) {
      if (started === revision) showStatus('err', (e as Error).message);
    } finally {
      test.disabled = false;
    }
  };

  addFormHelp(host, {
    's-connection': 'connection', 's-provider': 'provider', 's-model': 'model', 's-url': 'baseUrl',
    's-pulled-models': 'pulledModels', 's-top': 'top_logprobs', 's-project': 'gcpProjectId', 's-location': 'gcpLocation',
    's-key': 'apiKey', 's-remember': 'remember', 's-maxparam': 'maxTokensParam',
    's-conc': 'concurrency', 's-timeout': 'timeoutMs'
  });
  fill(editing);
}

function renderSample(host: HTMLElement, result: ChatResponse): void {
  const table = document.createElement('table');
  const caption = table.createCaption();
  caption.textContent = `Generated token ${JSON.stringify(result.generated_token)}`;
  const header = table.createTHead().insertRow();
  for (const title of ['Candidate token', 'Log probability']) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = title;
    if (title === 'Log probability') th.insertAdjacentHTML('beforeend', helpIcon('logprob'));
    header.append(th);
  }
  const rows = table.createTBody();
  for (const { token, logprob } of result.top_logprobs) {
    const row = rows.insertRow();
    row.insertCell().textContent = JSON.stringify(token);
    row.insertCell().textContent = String(logprob);
  }
  host.replaceChildren(table);
  host.hidden = false;
}
