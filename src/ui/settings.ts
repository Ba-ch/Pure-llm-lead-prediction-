/** « Paramètres » tab: LLM config + connection test. */
import { chatCompletion, LlmError } from '../llm';
import { clearApiKey, saveSettings } from '../storage';
import { state } from './state';

export function renderSettings(host: HTMLElement): void {
  host.innerHTML = `
    <section class="tab" data-tab="settings">
      <h2>Settings</h2>
      <div class="panel">
        <div class="status warn">
          <strong>Privacy:</strong> conversations are sent from your browser directly to the
          configured provider (no intermediary server). Anonymize data before sending (Data tab).
        </div>
      </div>

      <div class="panel">
        <h3>LLM Provider (OpenAI-compatible)</h3>
        <div class="grid">
          <div>
            <label>Base URL</label>
            <input id="s-url" type="url" placeholder="https://api.openai.com/v1" />
          </div>
          <div>
            <label>Model name</label>
            <input id="s-model" type="text" placeholder="gpt-4o-mini" />
          </div>
          <div>
            <label>API key</label>
            <input id="s-key" type="password" placeholder="sk-..." autocomplete="off" />
          </div>
          <div>
            <label>Token limit parameter</label>
            <select id="s-maxparam">
              <option value="max_tokens">max_tokens</option>
              <option value="max_completion_tokens">max_completion_tokens</option>
            </select>
          </div>
          <div>
            <label>Concurrency (parallel calls)</label>
            <input id="s-conc" type="number" min="1" max="20" />
          </div>
          <div>
            <label>Timeout per call (ms)</label>
            <input id="s-timeout" type="number" min="1000" step="1000" />
          </div>
        </div>
        <div class="row">
          <label class="shrink" style="display:flex;align-items:center;gap:6px;margin:0;">
            <input id="s-remember" type="checkbox" /> Remember key on this device (localStorage)
          </label>
        </div>
        <div class="row">
          <button id="s-save">Save</button>
          <button id="s-test" class="secondary">Test connection</button>
          <button id="s-clear" class="danger">Clear key</button>
        </div>
        <div id="s-status"></div>
      </div>
    </section>
  `;

  const $ = <T extends HTMLElement>(id: string) => host.querySelector('#' + id) as T;
  const url = $<HTMLInputElement>('s-url');
  const model = $<HTMLInputElement>('s-model');
  const key = $<HTMLInputElement>('s-key');
  const maxp = $<HTMLSelectElement>('s-maxparam');
  const conc = $<HTMLInputElement>('s-conc');
  const timeout = $<HTMLInputElement>('s-timeout');
  const remember = $<HTMLInputElement>('s-remember');
  const status = $<HTMLDivElement>('s-status');

  url.value = state.settings.baseUrl;
  model.value = state.settings.model;
  key.value = state.settings.apiKey;
  maxp.value = state.settings.maxTokensParam;
  conc.value = String(state.settings.concurrency);
  timeout.value = String(state.settings.timeoutMs);
  remember.checked = state.rememberKey;

  function collect(): void {
    state.settings.baseUrl = url.value.trim();
    state.settings.model = model.value.trim();
    state.settings.apiKey = key.value;
    state.settings.maxTokensParam = maxp.value as 'max_tokens' | 'max_completion_tokens';
    state.settings.concurrency = Math.max(1, parseInt(conc.value, 10) || 3);
    state.settings.timeoutMs = Math.max(1000, parseInt(timeout.value, 10) || 30000);
    state.rememberKey = remember.checked;
  }

  $('s-save').onclick = () => {
    collect();
    saveSettings(state.settings, state.rememberKey);
    status.innerHTML = `<div class="status ok">Settings saved.</div>`;
  };

  $('s-clear').onclick = () => {
    clearApiKey();
    state.settings.apiKey = '';
    key.value = '';
    status.innerHTML = `<div class="status ok">API key cleared.</div>`;
  };

  $('s-test').onclick = async () => {
    collect();
    status.innerHTML = `<div class="status">Testing...</div>`;
    try {
      const r = await chatCompletion(
        state.settings,
        [
          { role: 'system', content: 'Reply with a single digit between 0 and 9.' },
          { role: 'user', content: 'Choose 5.' }
        ],
        { maxTokens: 1 }
      );
      const digits = r.topLogprobs.filter(t => /^\s*\d\s*$/.test(t.token)).length;
      if (digits === 0) {
        status.innerHTML = `<div class="status err">
          Connection OK but no digits in top_logprobs.
          Model may not support logprobs/top_logprobs or token limit is 0.
        </div>`;
      } else {
        status.innerHTML = `<div class="status ok">
          Connection OK. ${r.topLogprobs.length} tokens in top_logprobs, ${digits} digits.
          Content returned: « ${r.content.replace(/[<>&]/g, '')} »
        </div>`;
      }
    } catch (e) {
      const err = e as LlmError | Error;
      const kind = (err as LlmError).kind;
      const hint = kind === 'cors' ? ' Vérifiez que le fournisseur autorise les appels CORS depuis le navigateur (sinon utilisez un proxy via « URL de base »).'
                 : kind === 'auth' ? ' Vérifiez la clé API.'
                 : kind === 'nologprobs' ? ' Essayez un autre modèle qui expose logprobs/top_logprobs.'
                 : '';
      status.innerHTML = `<div class="status err">Échec : ${err.message}${hint}</div>`;
    }
  };
}
