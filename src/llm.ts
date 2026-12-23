/** OpenAI-compatible chat/completions client, isolated so UI can mock it. */
import type { LlmSettings, TopLogprob } from './types';

export interface ChatMessage { role: 'system' | 'user' | 'assistant'; content: string; }

export interface ChatResponse {
  content: string;
  topLogprobs: TopLogprob[];
  raw: unknown;
}

export class LlmError extends Error {
  constructor(message: string, readonly kind: 'network' | 'cors' | 'auth' | 'rate' | 'server' | 'nologprobs' | 'timeout' | 'other', readonly status?: number) {
    super(message);
  }
}

/** Sleep for `ms` milliseconds. */
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/**
 * Call an OpenAI-compatible chat completion.
 * Uses `logprobs=true, top_logprobs=20` and reads the first content token.
 * Retries with exponential backoff on 429 and 5xx.
 */
export async function chatCompletion(
  settings: LlmSettings,
  messages: ChatMessage[],
  opts: { maxTokens?: number; temperature?: number; retries?: number } = {},
  fetchFn: typeof fetch = fetch
): Promise<ChatResponse> {
  const { maxTokens = 1, temperature = 0, retries = 4 } = opts;
  const url = settings.baseUrl.replace(/\/+$/, '') + '/chat/completions';
  const body: Record<string, unknown> = {
    model: settings.model,
    messages,
    temperature,
    logprobs: true,
    top_logprobs: 20
  };
  body[settings.maxTokensParam] = maxTokens;

  let attempt = 0;
  // Retry loop
  while (true) {
    const controller = new AbortController();
    const to = setTimeout(() => controller.abort(), settings.timeoutMs);
    try {
      const res = await fetchFn(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${settings.apiKey}`
        },
        body: JSON.stringify(body),
        signal: controller.signal
      });
      clearTimeout(to);
      if (res.status === 429 || (res.status >= 500 && res.status < 600)) {
        if (attempt >= retries) {
          throw new LlmError(
            `Erreur ${res.status} après ${attempt} tentatives`,
            res.status === 429 ? 'rate' : 'server',
            res.status
          );
        }
        const delay = Math.min(30_000, 500 * 2 ** attempt) + Math.random() * 250;
        attempt++;
        await sleep(delay);
        continue;
      }
      if (res.status === 401 || res.status === 403) {
        throw new LlmError('Clé API invalide ou non autorisée.', 'auth', res.status);
      }
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        throw new LlmError(`Erreur HTTP ${res.status} : ${txt.slice(0, 200)}`, 'other', res.status);
      }
      const json = await res.json() as {
        choices?: Array<{
          message?: { content?: string };
          logprobs?: { content?: Array<{ token: string; logprob: number; top_logprobs?: TopLogprob[] }> };
        }>;
      };
      const choice = json.choices?.[0];
      const content = choice?.message?.content ?? '';
      const first = choice?.logprobs?.content?.[0];
      const top = first?.top_logprobs ?? [];
      if (!first || !Array.isArray(top) || top.length === 0) {
        throw new LlmError(
          "Le fournisseur n'a pas retourné logprobs/top_logprobs — vérifier le modèle.",
          'nologprobs'
        );
      }
      return { content, topLogprobs: top, raw: json };
    } catch (e) {
      clearTimeout(to);
      if (e instanceof LlmError) throw e;
      const err = e as Error & { name?: string };
      if (err.name === 'AbortError') {
        throw new LlmError(`Timeout (${settings.timeoutMs} ms) dépassé.`, 'timeout');
      }
      // Browsers surface CORS failures as a generic TypeError — flag it as such.
      if (err instanceof TypeError) {
        throw new LlmError(
          "Appel refusé par le navigateur (probable CORS) ou réseau indisponible.",
          'cors'
        );
      }
      throw new LlmError(err.message ?? String(e), 'other');
    }
  }
}
