import defaultPrompt from './prompts/v1.txt?raw';
import { chatCompletion } from './llm';
import { MAX_TOP_LOGPROBS } from './providers';
import { digitIndex, scoreDigit } from './scoring';
import type { LlmSettings } from './types';

// Keep the output rule in the system prompt and repeat it after the untrusted
// transcript. Vertex and Ollama move system instructions ahead of user turns.
const outputRule = defaultPrompt.trimEnd().split(/\r?\n/).slice(-2).join('\n');
export function digitPrompt(custom: string | null): string {
  const base = (custom?.trim() || defaultPrompt.trimEnd()).replaceAll('\r\n', '\n');
  return base.endsWith(outputRule) ? base : `${base.replace(outputRule, '').trimEnd()}\n\n${outputRule}`;
}

export function digitDiagnostics() {
  const seen = new Set<string>();
  const counts = { totalCalls: 0, invalidTop1WithValidDigits: 0, totalFailures: 0 };
  function logToken(token: string) {
    if (digitIndex(token) >= 0 || seen.has(token)) return;
    seen.add(token);
    const codePoints = Array.from(token, char =>
      'U+' + char.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0'));
    console.warn('[Method 1] Ignored token', { token, codePoints });
  }
  return { counts, logToken };
}

/** Retry unusable distributions only. Transport retries stay in the provider adapter. */
export async function requestDigit(
  settings: LlmSettings, system: string, conversation: string,
  diagnostics: ReturnType<typeof digitDiagnostics>, cancelled: () => boolean,
  fetchFn: typeof fetch = fetch
) {
  const { counts, logToken } = diagnostics;
  const countedFetch: typeof fetch = (url, init) => {
    if (init?.method === 'POST') counts.totalCalls++;
    return fetchFn(url, init);
  };
  for (let attempt = 0; attempt < 3; attempt++) {
    if (cancelled()) throw new Error('Scoring cancelled.');
    const response = await chatCompletion({ ...settings, topLogprobs: MAX_TOP_LOGPROBS }, [
      { role: 'system', content: system },
      { role: 'user', content: `<conversation>\n${conversation}\n</conversation>\n\n${outputRule}` }
    ], { temperature: 0, maxTokens: 1, allowPartialLogprobs: true }, countedFetch);
    const top = response.topLogprobs;
    const first = response.generated_token || top[0]?.token || '';
    if (first) logToken(first);
    for (const { token } of top) logToken(token);
    const result = scoreDigit(top);
    if (result) {
      if (digitIndex(first) < 0) counts.invalidTop1WithValidDigits++;
      return { result, response };
    }
  }
  counts.totalFailures++;
  return null;
}
