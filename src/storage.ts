/** Model connections live in local storage. Keys are stored separately per connection. */
import { MAX_TOP_LOGPROBS, MIN_TOP_LOGPROBS, OPENAI_BASE_URL } from './providers';
import type { LlmSettings } from './types';

const KEY_CONNECTIONS = 'llm_connections_v2';
const KEY_ACTIVE = 'llm_active_connection_v2';
const LEGACY_SETTINGS = 'llm_settings_v1';
const LEGACY_API = 'llm_api_key_v1';
const LEGACY_REMEMBER = 'llm_remember_key_v1';

export interface LlmConnection {
  id: string;
  settings: LlmSettings;
  remember: boolean;
}

type StoredConnection = Omit<LlmConnection, 'settings'> & { settings: Omit<LlmSettings, 'apiKey'> };

export const DEFAULT_SETTINGS: LlmSettings = {
  provider: 'openai',
  baseUrl: OPENAI_BASE_URL,
  apiKey: '',
  model: 'gpt-6-luna',
  maxTokensParam: 'max_tokens',
  topLogprobs: MIN_TOP_LOGPROBS,
  concurrency: 3,
  timeoutMs: 30_000
};

export const defaultConnection = (): LlmConnection => ({ id: 'default', settings: { ...DEFAULT_SETTINGS }, remember: false });

function connectionKey(id: string): string {
  return `llm_api_key_v2:${id}`;
}

function loadStoredSettings(stored: Partial<LlmSettings>, apiKey: string): LlmSettings {
  const top = stored.topLogprobs ?? MIN_TOP_LOGPROBS;
  const topLogprobs = Number.isInteger(top) && top >= MIN_TOP_LOGPROBS && top <= MAX_TOP_LOGPROBS ? top : MIN_TOP_LOGPROBS;
  return { ...DEFAULT_SETTINGS, ...stored, apiKey, topLogprobs };
}

export function loadConnections(): LlmConnection[] {
  try {
    const saved = localStorage.getItem(KEY_CONNECTIONS);
    if (saved) {
      const connections = JSON.parse(saved) as StoredConnection[];
      const active = localStorage.getItem(KEY_ACTIVE);
      const ordered = [...connections.filter(c => c.id === active), ...connections.filter(c => c.id !== active)];
      return ordered.map(c => {
        const storage = c.remember ? localStorage : sessionStorage;
        const apiKey = storage.getItem(connectionKey(c.id)) ?? '';
        return { ...c, settings: loadStoredSettings(c.settings, apiKey) };
      });
    }

    const legacy = localStorage.getItem(LEGACY_SETTINGS);
    const settings: Partial<LlmSettings> = legacy ? JSON.parse(legacy) : {};
    const remember = localStorage.getItem(LEGACY_REMEMBER) === '1';
    const storage = remember ? localStorage : sessionStorage;
    return [{ ...defaultConnection(), remember, settings: loadStoredSettings(settings, storage.getItem(LEGACY_API) ?? '') }];
  } catch {
    return [defaultConnection()];
  }
}

export function saveConnection(connection: LlmConnection): LlmConnection[] {
  const all = [connection, ...loadConnections().filter(c => c.id !== connection.id)];
  const migrating = localStorage.getItem(KEY_CONNECTIONS) === null;
  for (const c of migrating ? all : [connection]) {
    const key = connectionKey(c.id);
    const storage = c.remember ? localStorage : sessionStorage;
    const otherStorage = c.remember ? sessionStorage : localStorage;
    if (c.settings.apiKey) storage.setItem(key, c.settings.apiKey);
    else storage.removeItem(key);
    otherStorage.removeItem(key);
  }
  const stored: StoredConnection[] = all.map(({ id, remember, settings: { apiKey: _apiKey, ...settings } }) => ({ id, remember, settings }));
  localStorage.setItem(KEY_CONNECTIONS, JSON.stringify(stored));
  selectConnection(connection.id);
  if (migrating) {
    localStorage.removeItem(LEGACY_SETTINGS);
    localStorage.removeItem(LEGACY_REMEMBER);
    localStorage.removeItem(LEGACY_API);
    sessionStorage.removeItem(LEGACY_API);
  }
  return all;
}

export function selectConnection(id: string): void {
  localStorage.setItem(KEY_ACTIVE, id);
}
