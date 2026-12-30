/** Provider adapters for token scoring. The scoring caller uses the same response for all providers. */
import { MAX_TOP_LOGPROBS, MIN_TOP_LOGPROBS, OLLAMA_BASE_URL, PROVIDERS, vertexDefaultBaseUrl } from './providers';
import type { LlmProvider, LlmSettings, TopLogprob } from './types';

export interface ChatMessage { role: 'system' | 'user' | 'assistant'; content: string; }

export interface ChatResponse {
  provider: LlmProvider;
  model: string;
  generated_token: string;
  top_logprobs: TopLogprob[];
  content: string;
  topLogprobs: TopLogprob[];
  raw: unknown;
}

export class LlmError extends Error {
  constructor(message: string, readonly kind: 'network' | 'cors' | 'auth' | 'rate' | 'server' | 'nologprobs' | 'timeout' | 'other', readonly status?: number) {
    super(message);
  }
}

export function normalizeBaseUrl(value: string): string {
  const url = new URL(value.trim());
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('Enter an HTTP or HTTPS base URL without credentials, a query, or a fragment.');
  }
  return url.href.replace(/\/+$/, '');
}

export function vertexEndpointInput(baseUrl: string): string {
  return baseUrl.replace(/\/projects\/[^/]+\/locations\/[^/]+(?:\/publishers\/google\/models\/[^/]+:generateContent)?$/, '');
}

export function ollamaEndpointInput(baseUrl: string): string {
  return baseUrl.replace(/\/api(?:\/(?:generate|tags|version))?$/, '');
}

function ollamaServerUrl(baseUrl: string): string {
  const server = ollamaEndpointInput(normalizeBaseUrl(baseUrl || OLLAMA_BASE_URL));
  if (/\/v1(?:\/chat\/completions)?$/.test(server)) {
    throw new LlmError('This URL uses the OpenAI-compatible API. For vLLM, select OpenAI and enter the base URL ending in /v1. For native Ollama, enter the server URL without /v1.', 'other');
  }
  return server;
}

/** Include the resource scope in saved URLs so the existing scoring cache distinguishes connections. */
export function connectionBaseUrl(settings: LlmSettings): string {
  const provider = settings.provider ?? 'openai';
  if (provider === 'vertex_gemini') {
    const project = settings.gcpProjectId ?? '';
    const location = settings.gcpLocation ?? '';
    if (!/^[a-z0-9][a-z0-9.:-]*$/.test(project) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(location)) {
      throw new LlmError('Enter a valid Google Cloud project ID and location, such as global or us-central1.', 'other');
    }
    const endpoint = vertexEndpointInput(normalizeBaseUrl(settings.baseUrl || vertexDefaultBaseUrl(location)));
    const versioned = /\/v1(?:beta1)?$/.test(endpoint) ? endpoint : `${endpoint}/v1`;
    return `${versioned}/projects/${encodeURIComponent(project)}/locations/${location}`;
  }
  if (provider === 'ollama') {
    return `${ollamaServerUrl(settings.baseUrl)}/api/generate`;
  }
  return normalizeBaseUrl(settings.baseUrl).replace(/\/chat\/completions$/, '');
}

function isOpenAI(baseUrl: string): boolean {
  return new URL(baseUrl).hostname === 'api.openai.com';
}

function modelAlias(model: string): string {
  return model.replace(/-\d{4}-\d{2}-\d{2}$/, '');
}

export function usesReasoningNone(baseUrl: string, model: string): boolean {
  return isOpenAI(baseUrl) && /^(?:gpt-5\.(?:1|2|4(?:-mini|-nano)?|5)|gpt-6-(?:luna|sol)|gpt-6\.1-terra)$/.test(modelAlias(model));
}

export function validateLlmSettings(settings: LlmSettings): void {
  if (!settings.model.trim()) throw new LlmError('Enter a model name in Settings.', 'other');
  if (/(?:^|[./])claude(?:[-./]|$)/i.test(settings.model)) {
    throw new LlmError('Anthropic Claude does not expose token log probabilities. Choose another model.', 'nologprobs');
  }
  const top = settings.topLogprobs ?? MAX_TOP_LOGPROBS;
  if (!Number.isInteger(top) || top < MIN_TOP_LOGPROBS || top > MAX_TOP_LOGPROBS) {
    throw new LlmError(`Set top_logprobs to a whole number from ${MIN_TOP_LOGPROBS} to ${MAX_TOP_LOGPROBS}.`, 'other');
  }
  const baseUrl = connectionBaseUrl(settings);
  if (settings.provider === 'vertex_gemini' && !settings.apiKey) {
    throw new LlmError('Sign in to Google Cloud and enter a current OAuth access token from gcloud auth print-access-token.', 'auth');
  }
  if (settings.provider === 'vertex_gemini' || settings.provider === 'ollama' || !isOpenAI(baseUrl)) return;

  const alias = modelAlias(settings.model);
  if (alias === 'gpt-4.1-nano' || /^gpt-5(?:-mini|-nano|-pro)?$/.test(alias)) {
    throw new LlmError(`${settings.model} has been retired on the official OpenAI API. Select gpt-6-luna or another logprob-capable model.`, 'nologprobs');
  }
  if (/^gpt-6\.(?:1-sol|2-(?:sol|astra))$/.test(alias)) {
    throw new LlmError(`${settings.model} requires reasoning on OpenAI and cannot return Chat Completions logprobs. Select gpt-6-luna.`, 'nologprobs');
  }
  if (!settings.apiKey) throw new LlmError('Enter your OpenAI API key in Settings.', 'auth');
}

type RequestOptions = { maxTokens?: number; temperature?: number; retries?: number; allowPartialLogprobs?: boolean };
type TokenCandidate = { token?: unknown; logprob?: unknown; logProbability?: unknown };
type TokenPosition = { token?: string; top_logprobs?: TokenCandidate[] };

function validCandidates(entries: unknown, field: 'logprob' | 'logProbability', limit: number): TopLogprob[] {
  if (!Array.isArray(entries)) return [];
  const candidates: TopLogprob[] = [];
  for (const entry of entries as (TokenCandidate | null)[]) {
    const logprob = entry?.[field];
    if (typeof entry?.token === 'string' && typeof logprob === 'number' && Number.isFinite(logprob) && logprob <= 0) {
      candidates.push({ token: entry.token, logprob });
      if (candidates.length === limit) break;
    }
  }
  return candidates;
}

function authenticationMessage(provider: LlmProvider): string {
  if (provider === 'vertex_gemini') {
    return 'Vertex AI refused access. Refresh your OAuth access token, check the project and location, and confirm that Vertex AI is enabled and your account has permission.';
  }
  if (provider === 'ollama') return 'Ollama refused the request. Check the local server URL and its access settings.';
  return 'The API key is invalid or lacks access to this model. Check the key and your project permissions.';
}

function connectionFailure(provider: LlmProvider, url: string): string {
  const { hostname, protocol } = new URL(url);
  const local = hostname === 'localhost' || hostname.endsWith('.localhost') || hostname === '[::1]' || /^127(?:\.\d+){3}$/.test(hostname);
  const page = globalThis.location;
  if (page?.protocol === 'https:' && protocol === 'http:' && !local) {
    return 'This HTTPS page cannot normally call a remote HTTP API (mixed content). Use an HTTPS endpoint or an SSH tunnel to 127.0.0.1. Changing CORS alone will not fix mixed content.';
  }
  const origin = page?.origin ?? 'this app’s origin';
  const permission = local && page?.protocol === 'https:' ? ' Check the browser’s local network permission.' : '';
  if (provider === 'ollama') {
    return `Cannot reach Ollama. Start the server, check its base URL and allow ${origin} in OLLAMA_ORIGINS.${permission}`;
  }
  const name = provider === 'openai' && !isOpenAI(url) ? 'the OpenAI-compatible server' : PROVIDERS[provider].name;
  return `Cannot reach ${name}. Check the base URL and allow ${origin} in the server’s CORS settings.${permission}`;
}

async function requestJson<T>(
  provider: LlmProvider, url: string, timeoutMs: number, fetchFn: typeof fetch,
  { body, secret = '', retries = 0 }: { body?: object; secret?: string; retries?: number } = {}
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    let retryDelay: number;
    try {
      const response = await fetchFn(url, {
        method: body ? 'POST' : 'GET',
        headers: {
          ...(body ? { 'content-type': 'application/json' } : {}),
          ...(secret ? { authorization: `Bearer ${secret}` } : {})
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal
      });
      if (response.ok) return await response.json() as T;

      const status = response.status;
      const txt = await response.text().catch(() => '');
      const detail = (secret ? txt.replaceAll(secret, '[redacted]') : txt).slice(0, 240);
      if (status === 401 || status === 403) throw new LlmError(authenticationMessage(provider), 'auth', status);
      if (status === 429 || (status >= 500 && status < 600)) {
        if (attempt >= retries) {
          throw new LlmError(`${PROVIDERS[provider].name} returned HTTP ${status}. ${detail}`, status === 429 ? 'rate' : 'server', status);
        }
        retryDelay = Math.min(30_000, 500 * 2 ** attempt) + Math.random() * 250;
      } else {
        if (provider === 'ollama' && status === 404 && body) {
          throw new LlmError(`Ollama could not find this model or endpoint. Check the base URL and choose a pulled model from the list. ${detail}`, 'other', status);
        }
        if (provider === 'vertex_gemini' && status === 404) {
          throw new LlmError(`Vertex AI could not find this model in the configured project and location. Verify model availability and the base URL. ${detail}`, 'other', status);
        }
        if ((status === 400 || status === 422) && /log[ _-]?(?:probs|probabilit)/i.test(txt)) {
          const deprecated = provider === 'vertex_gemini' ? ' Google has deprecated logprobs for Gemini 3.x.' : '';
          throw new LlmError(`The provider rejected logprobs. Try requesting ${MIN_TOP_LOGPROBS} candidates or select another logprob-capable model.${deprecated} ${detail}`, 'nologprobs', status);
        }
        throw new LlmError(`${PROVIDERS[provider].name} returned HTTP ${status}. ${detail}`, 'other', status);
      }
    } catch (e) {
      if (e instanceof LlmError) throw e;
      const error = e as Error;
      if (controller.signal.aborted || error.name === 'AbortError') {
        throw new LlmError(`${PROVIDERS[provider].name} timed out after ${timeoutMs} ms. Check the endpoint or increase the timeout.`, 'timeout');
      }
      if (error instanceof TypeError) {
        throw new LlmError(connectionFailure(provider, url), 'cors');
      }
      throw new LlmError(`${PROVIDERS[provider].name} returned an unreadable response. ${error.message}`, 'other');
    } finally {
      clearTimeout(timeout);
    }
    await new Promise(resolve => setTimeout(resolve, retryDelay));
  }
}

type AdapterResult = { content: string; token?: string; candidates: TopLogprob[]; finishReason?: string; raw: unknown };

async function openAICompletion(
  settings: LlmSettings, baseUrl: string, messages: ChatMessage[], count: number, opts: RequestOptions, fetchFn: typeof fetch
): Promise<AdapterResult> {
  const reasoningNone = usesReasoningNone(baseUrl, settings.model);
  const cap = opts.maxTokens ?? 1;
  const body = {
    model: settings.model,
    messages,
    logprobs: true,
    top_logprobs: count,
    temperature: opts.temperature ?? 0,
    ...(reasoningNone
      ? { reasoning_effort: 'none', max_completion_tokens: cap }
      : { [isOpenAI(baseUrl) && /^gpt-4\.1(?:-mini|-nano)?$/.test(modelAlias(settings.model)) ? 'max_tokens' : settings.maxTokensParam]: cap })
  };
  const raw = await requestJson<{
    choices?: { message?: { content?: string }; logprobs?: { content?: TokenPosition[] }; finish_reason?: string }[];
  }>('openai', `${baseUrl}/chat/completions`, settings.timeoutMs, fetchFn, { body, secret: settings.apiKey, retries: opts.retries ?? 4 });
  const choice = raw?.choices?.[0];
  const first = choice?.logprobs?.content?.[0];
  return { raw, content: choice?.message?.content ?? '', token: first?.token, candidates: validCandidates(first?.top_logprobs, 'logprob', count), finishReason: choice?.finish_reason };
}

async function vertexCompletion(
  settings: LlmSettings, baseUrl: string, messages: ChatMessage[], count: number, opts: RequestOptions, fetchFn: typeof fetch
): Promise<AdapterResult> {
  const system = messages.filter(m => m.role === 'system').map(m => ({ text: m.content }));
  const contents = messages.filter(m => m.role !== 'system').map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
  const model = settings.model;
  const generationConfig = {
    responseLogprobs: true,
    logprobs: count,
    maxOutputTokens: opts.maxTokens ?? 1,
    temperature: opts.temperature ?? 0,
    ...(/^gemini-2\.5-flash(?:-lite)?(?:$|-(?:001|preview))/.test(model) ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
    ...(/^gemini-3\.5-flash(?:$|-)/.test(model) ? { thinkingConfig: { thinkingLevel: 'MINIMAL' } } : {}),
    ...(/^gemini-3\.8-flash(?:$|-)/.test(model) ? { thinkingConfig: { thinkingLevel: 'LOW' } } : {})
  };
  const body = { contents, generationConfig, ...(system.length ? { systemInstruction: { parts: system } } : {}) };
  const raw = await requestJson<{
    candidates?: {
      content?: { parts?: { text?: string; thought?: boolean }[] };
      logprobsResult?: { chosenCandidates?: { token?: string }[]; topCandidates?: { candidates?: TokenCandidate[] }[] };
      finishReason?: string;
    }[];
  }>('vertex_gemini', `${baseUrl}/publishers/google/models/${encodeURIComponent(model)}:generateContent`, settings.timeoutMs, fetchFn,
  { body, secret: settings.apiKey, retries: opts.retries ?? 4 });
  const candidate = raw?.candidates?.[0];
  const first = candidate?.logprobsResult;
  const content = candidate?.content?.parts?.filter(part => !part.thought).map(part => part.text ?? '').join('') ?? '';
  return { raw, content, token: first?.chosenCandidates?.[0]?.token, candidates: validCandidates(first?.topCandidates?.[0]?.candidates, 'logProbability', count), finishReason: candidate?.finishReason };
}

export async function listOllamaModels(baseUrl: string, timeoutMs: number, fetchFn: typeof fetch = fetch): Promise<string[]> {
  const endpoint = ollamaServerUrl(baseUrl);
  const result = await requestJson<{ models?: { name?: string; model?: string }[] }>('ollama', `${endpoint}/api/tags`, timeoutMs, fetchFn);
  if (!Array.isArray(result?.models)) throw new LlmError('The Ollama base URL did not return a model list. Check that it points to the Ollama server.', 'other');
  const names = result.models.map(model => model?.name ?? model?.model).filter((name): name is string => typeof name === 'string' && name.length > 0);
  return [...new Set(names)].sort();
}

async function oldOllamaVersion(baseUrl: string, timeoutMs: number, fetchFn: typeof fetch): Promise<string | undefined> {
  try {
    const { version } = await requestJson<{ version?: string }>('ollama', `${ollamaEndpointInput(baseUrl)}/api/version`, Math.min(timeoutMs, 3000), fetchFn);
    const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version ?? '');
    if (match && Number(match[1]) === 0 && (Number(match[2]) < 12 || (Number(match[2]) === 12 && Number(match[3]) < 11))) return version;
  } catch {
    // Generation remains the source of truth when the server does not expose its version.
  }
  return undefined;
}

/* ---------- Ollama (CPU-friendly settings, Ollama only) ---------- */

/** Each request is independent (/api/generate is stateless), so this only bounds ONE prompt. */
const OLLAMA_NUM_CTX = 4096;
/** CPU-only inference is slow: never use less than 5 minutes, whatever the app settings say. */
const OLLAMA_MIN_TIMEOUT_MS = 300_000;

/** Keep the end of the prompt so it fits in the context window (about 3 characters per token). */
function fitPrompt(prompt: string, numCtx: number, reservedTokens = 256): string {
  const maxChars = Math.max(1000, (numCtx - reservedTokens) * 3);
  return prompt.length > maxChars ? prompt.slice(-maxChars) : prompt;
}

/** Ollama on CPU handles one request at a time: queue them so each request's timeout only starts when it actually runs. */
let ollamaQueue: Promise<unknown> = Promise.resolve();

function runOllamaSequentially<T>(task: () => Promise<T>): Promise<T> {
  const result = ollamaQueue.then(task, task);
  ollamaQueue = result.catch(() => undefined); // a failure must not block the next request
  return result;
}

async function ollamaCompletionNow(
  settings: LlmSettings, baseUrl: string, messages: ChatMessage[], count: number, opts: RequestOptions, fetchFn: typeof fetch
): Promise<AdapterResult> {
  const timeoutMs = Math.max(settings.timeoutMs ?? 0, OLLAMA_MIN_TIMEOUT_MS);
  const system = messages.filter(m => m.role === 'system').map(m => m.content).join('\n\n');
  const turns = messages.filter(m => m.role !== 'system');
  const fullPrompt = turns.length === 1 ? turns[0].content : turns.map(m => `${m.role}: ${m.content}`).join('\n\n');
  const prompt = fitPrompt(fullPrompt, OLLAMA_NUM_CTX);

  const baseBody = {
    model: settings.model,
    prompt,
    ...(system ? { system } : {}),
    stream: false,
    keep_alive: '30m', // keeps the model weights loaded, not any history
    logprobs: true,
    top_logprobs: count,
    options: {
      num_predict: opts.maxTokens ?? 1,
      temperature: opts.temperature ?? 0,
      num_ctx: OLLAMA_NUM_CTX
    }
  };

  let raw: { response?: string; logprobs?: TokenPosition[]; done_reason?: string };
  try {
    raw = await requestJson('ollama', baseUrl, timeoutMs, fetchFn,
      { body: { ...baseBody, think: false }, retries: opts.retries ?? 1 });
  } catch (e) {
    const isContextError = e instanceof LlmError && /context length/i.test(e.message);
    if (e instanceof LlmError && e.status === 400 && e.kind === 'other' && !isContextError) {
      // Some versions or models reject "think": retry without it.
      raw = await requestJson('ollama', baseUrl, timeoutMs, fetchFn,
        { body: baseBody, retries: opts.retries ?? 1 });
    } else {
      if (e instanceof LlmError && e.kind === 'nologprobs') await checkOllamaVersion(settings, baseUrl, fetchFn);
      throw e;
    }
  }

  const first = raw?.logprobs?.[0];
  const candidates = validCandidates(first?.top_logprobs, 'logprob', count);
  if (!candidates.length) await checkOllamaVersion(settings, baseUrl, fetchFn);
  return { raw, content: raw?.response ?? '', token: first?.token, candidates, finishReason: raw?.done_reason };
}

function ollamaCompletion(
  settings: LlmSettings, baseUrl: string, messages: ChatMessage[], count: number, opts: RequestOptions, fetchFn: typeof fetch
): Promise<AdapterResult> {
  return runOllamaSequentially(() => ollamaCompletionNow(settings, baseUrl, messages, count, opts, fetchFn));
}

async function checkOllamaVersion(settings: LlmSettings, baseUrl: string, fetchFn: typeof fetch): Promise<void> {
  const oldVersion = await oldOllamaVersion(baseUrl, settings.timeoutMs, fetchFn);
  if (oldVersion) throw new LlmError(`Ollama ${oldVersion} does not expose token logprobs. Upgrade to Ollama v0.12.11 or newer and test again.`, 'nologprobs');
}

export async function chatCompletion(
  settings: LlmSettings, messages: ChatMessage[], opts: RequestOptions = {}, fetchFn: typeof fetch = fetch
): Promise<ChatResponse> {
  validateLlmSettings(settings);
  const provider = settings.provider ?? 'openai';
  const baseUrl = connectionBaseUrl(settings);
  const count = settings.topLogprobs ?? MAX_TOP_LOGPROBS;
  const adapter = { openai: openAICompletion, vertex_gemini: vertexCompletion, ollama: ollamaCompletion }[provider];
  const { candidates, content, token, finishReason, raw } = await adapter(settings, baseUrl, messages, count, opts, fetchFn);
  if (!opts.allowPartialLogprobs && candidates.length < MIN_TOP_LOGPROBS) {
    const returned = candidates.length ? `only ${candidates.length} usable candidates` : 'no usable top_logprobs';
    const budget = /^(length|max_tokens)$/i.test(finishReason ?? '') && !content
      ? ' The model reached its token limit before returning a visible answer.' : '';
    const hint = provider === 'vertex_gemini' && /^gemini-3(?:[.\-]|$)/.test(settings.model)
      ? ' Google has deprecated logprobs on Gemini 3.x. Choose a model and endpoint that still return at least 10 candidates.'
      : ' Verify that this model and endpoint support at least 10 candidate token probabilities.';
    throw new LlmError(`Conversation is invalid. ${PROVIDERS[provider].name} returned ${returned} for ${settings.model}.${budget}${hint}`, 'nologprobs');
  }
  return { provider, model: settings.model, generated_token: token ?? content, top_logprobs: candidates, content, topLogprobs: candidates, raw };
}
