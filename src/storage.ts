/** Thin wrapper around session/local storage for LLM settings and prefs. */
import type { LlmSettings } from './types';

const KEY_SETTINGS = 'llm_settings_v1';
const KEY_API = 'llm_api_key_v1';
const KEY_REMEMBER = 'llm_remember_key_v1';

export const DEFAULT_SETTINGS: LlmSettings = {
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  model: 'gpt-4o-mini',
  maxTokensParam: 'max_tokens',
  concurrency: 3,
  timeoutMs: 30_000
};

export function loadSettings(): LlmSettings {
  try {
    const raw = localStorage.getItem(KEY_SETTINGS);
    const stored: Partial<LlmSettings> = raw ? JSON.parse(raw) : {};
    const remember = localStorage.getItem(KEY_REMEMBER) === '1';
    const apiKey = remember
      ? (localStorage.getItem(KEY_API) ?? '')
      : (sessionStorage.getItem(KEY_API) ?? '');
    return { ...DEFAULT_SETTINGS, ...stored, apiKey };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: LlmSettings, remember: boolean): void {
  const { apiKey, ...rest } = s;
  localStorage.setItem(KEY_SETTINGS, JSON.stringify(rest));
  localStorage.setItem(KEY_REMEMBER, remember ? '1' : '0');
  if (remember) {
    localStorage.setItem(KEY_API, apiKey);
    sessionStorage.removeItem(KEY_API);
  } else {
    sessionStorage.setItem(KEY_API, apiKey);
    localStorage.removeItem(KEY_API);
  }
}

export function clearApiKey(): void {
  sessionStorage.removeItem(KEY_API);
  localStorage.removeItem(KEY_API);
}

export function isRemembered(): boolean {
  return localStorage.getItem(KEY_REMEMBER) === '1';
}
