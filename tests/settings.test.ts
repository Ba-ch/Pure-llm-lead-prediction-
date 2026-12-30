import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadConnections } from '../src/storage';
import { renderSettings } from '../src/ui/settings';
import { hydrateSettings, state } from '../src/ui/state';

function mount() {
  const host = document.createElement('div');
  document.body.append(host);
  renderSettings(host);
  return <T extends HTMLElement>(id: string) => host.querySelector<T>(`#${id}`)!;
}

function testStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); }
  };
}

describe('model connections', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', testStorage());
    vi.stubGlobal('sessionStorage', testStorage());
    hydrateSettings();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it('keeps the existing connection and key when adding and switching models', () => {
    localStorage.setItem('llm_settings_v1', JSON.stringify({ baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' }));
    localStorage.setItem('llm_remember_key_v1', '1');
    localStorage.setItem('llm_api_key_v1', 'saved-openai-key');
    hydrateSettings();
    const $ = mount();

    $('s-add').click();
    expect($<HTMLInputElement>('s-key').value).toBe('');
    $<HTMLInputElement>('s-url').value = 'https://other.test/v1';
    $<HTMLInputElement>('s-model').value = 'custom-model';
    $<HTMLInputElement>('s-key').value = 'custom-session-key';
    $('s-save').click();

    expect(state.connection.settings.model).toBe('custom-model');
    expect(loadConnections().map(c => c.settings.apiKey)).toEqual(['custom-session-key', 'saved-openai-key']);
    expect(localStorage.getItem(`llm_api_key_v2:${state.connection.id}`)).toBeNull();
    expect(localStorage.getItem('llm_connections_v2')).not.toContain('custom-session-key');

    const selector = $<HTMLSelectElement>('s-connection');
    selector.value = 'default';
    selector.dispatchEvent(new Event('change', { bubbles: true }));
    expect(state.connection.settings.model).toBe('gpt-4o-mini');
    expect(loadConnections()[0].settings.model).toBe('gpt-4o-mini');

    $('s-clear').click();
    expect(loadConnections().map(c => c.settings.apiKey)).toEqual(['', 'custom-session-key']);
  });

  it('requires ten candidates and displays them before saving', async () => {
    const response = (count: number) => new Response(JSON.stringify({
      choices: [{
        message: { content: '5' },
        logprobs: { content: [{ token: '5', logprob: -0.1, top_logprobs: Array.from({ length: count }, (_, index) => ({ token: String(index), logprob: -(index + 1) / 10 })) }] }
      }]
    }));
    const fetch = vi.fn().mockResolvedValueOnce(response(9)).mockResolvedValueOnce(response(10));
    vi.stubGlobal('fetch', fetch);
    const $ = mount();
    $<HTMLInputElement>('s-key').value = 'test-key';

    $('s-test').click();
    await vi.waitFor(() => expect($('s-status').textContent).toContain('only 9 usable candidates'));
    expect(state.connection.settings.apiKey).toBe('');

    $('s-test').click();
    await vi.waitFor(() => expect($('s-status').textContent).toContain('Verified 10 candidate log probabilities'));
    expect($('s-sample').querySelectorAll('tbody tr')).toHaveLength(10);
    expect($('s-sample').textContent).toContain('Generated token "5"');
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(state.connection.settings.apiKey).toBe('');
  });

  it('directs vLLM users to the OpenAI provider and saves a keyless connection', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const $ = mount();
    const changeProvider = (id: string) => {
      const provider = $<HTMLSelectElement>('s-provider');
      provider.value = id;
      provider.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const url = $<HTMLInputElement>('s-url');
    changeProvider('ollama');
    url.value = 'http://192.0.2.10:8000/v1/chat/completions';
    $('s-load-models').click();
    await vi.waitFor(() => expect($('s-model-list-status').textContent).toContain('select OpenAI'));
    expect(fetch).not.toHaveBeenCalled();

    changeProvider('openai');
    url.value = 'http://127.0.0.1:18000/v1';
    url.dispatchEvent(new Event('input', { bubbles: true }));
    expect($('s-key-hint').textContent).toContain('Leave blank');
    $<HTMLInputElement>('s-model').value = 'Qwen/test';
    $('s-save').click();
    expect(loadConnections()[0].settings).toMatchObject({ provider: 'openai', model: 'Qwen/test', baseUrl: url.value, apiKey: '' });
  });

  it('updates provider fields, saves Vertex scope with a custom base URL, and loads Ollama tags', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ models: [{ name: 'gemma3:4b' }] })));
    vi.stubGlobal('fetch', fetch);
    const $ = mount();
    const provider = $<HTMLSelectElement>('s-provider');
    const changeProvider = (name: string) => {
      provider.value = name;
      provider.dispatchEvent(new Event('change', { bubbles: true }));
    };

    changeProvider('vertex_gemini');
    expect($('s-vertex').hidden).toBe(false);
    expect($('s-remember-box').hidden).toBe(true);
    expect($('s-models').querySelector('option[value="gemini-3.8-flash"]')).not.toBeNull();
    $<HTMLInputElement>('s-project').value = 'my-project';
    $<HTMLInputElement>('s-model').value = 'custom-gemini';
    $<HTMLInputElement>('s-url').value = 'https://proxy.test/vertex';
    $<HTMLInputElement>('s-key').value = 'test-oauth-token';
    $('s-save').click();
    expect(loadConnections()[0].settings).toMatchObject({ provider: 'vertex_gemini', model: 'custom-gemini', baseUrl: 'https://proxy.test/vertex/v1/projects/my-project/locations/global' });
    expect(localStorage.getItem('llm_connections_v2')).not.toContain('test-oauth-token');
    expect(sessionStorage.getItem('llm_api_key_v2:default')).toBe('test-oauth-token');

    $('s-add').click();
    changeProvider('ollama');
    expect($('s-vertex').hidden).toBe(true);
    expect($('s-credentials').hidden).toBe(true);
    $('s-load-models').click();
    const models = $<HTMLSelectElement>('s-pulled-models');
    await vi.waitFor(() => expect(models.hidden).toBe(false));
    expect(fetch.mock.calls[0][0]).toBe('http://localhost:11434/api/tags');
    models.value = 'gemma3:4b';
    models.dispatchEvent(new Event('change', { bubbles: true }));
    expect($<HTMLInputElement>('s-model').value).toBe('gemma3:4b');
    $<HTMLInputElement>('s-model').value = 'my-custom-tag';
    $('s-save').click();
    expect(loadConnections()[0].settings).toMatchObject({ provider: 'ollama', model: 'my-custom-tag' });
  });
});
