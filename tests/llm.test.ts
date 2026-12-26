import { describe, it, expect, vi } from 'vitest';
import { chatCompletion, LlmError, listOllamaModels } from '../src/llm';
import type { LlmSettings } from '../src/types';

const settings: LlmSettings = {
  baseUrl: 'https://example.test/v1',
  apiKey: 'sk-x',
  model: 'm',
  maxTokensParam: 'max_tokens',
  concurrency: 1,
  timeoutMs: 1000
};

function okResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
}

const topLogprobs = Array.from({ length: 10 }, (_, index) => ({ token: String((index + 5) % 10), logprob: -(index + 1) / 10 }));
const validChoice = {
  message: { content: '5' },
  logprobs: { content: [{ token: '5', logprob: -0.1, top_logprobs: topLogprobs }] }
};
const vertex: LlmSettings = {
  ...settings, provider: 'vertex_gemini', baseUrl: '', model: 'gemini-2.5-flash', gcpProjectId: 'my-project', gcpLocation: 'us-central1'
};
const ollama: LlmSettings = { ...settings, provider: 'ollama', baseUrl: 'http://localhost:11434', model: 'gemma3:4b', apiKey: '' };

function vertexResult() {
  return okResponse({ candidates: [{ content: { parts: [{ text: '5' }] }, logprobsResult: {
    chosenCandidates: [{ token: '5' }],
    topCandidates: [{ candidates: topLogprobs.map(({ token, logprob }) => ({ token, logProbability: logprob })) }]
  } }] });
}

describe('chatCompletion', () => {
  it('returns top_logprobs on success', async () => {
    const fake = vi.fn().mockResolvedValue(okResponse({ choices: [validChoice] }));
    const r = await chatCompletion(settings, [{ role: 'user', content: 'x' }], {}, fake as unknown as typeof fetch);
    expect(r).toMatchObject({ content: '5', provider: 'openai', model: 'm', generated_token: '5', top_logprobs: topLogprobs });
    expect(r.topLogprobs).toEqual(topLogprobs);
  });

  it.each(['gpt-5.4-mini', 'gpt-6-luna'])('requests probabilities with supported settings on OpenAI %s', async model => {
    const fake = vi.fn().mockResolvedValue(okResponse({ choices: [validChoice] }));
    const r = await chatCompletion({ ...settings, baseUrl: 'https://api.openai.com/v1', model }, [], {}, fake);
    const body = JSON.parse(fake.mock.calls[0][1].body);
    expect(body).toMatchObject({ model, reasoning_effort: 'none', max_completion_tokens: 1, logprobs: true, top_logprobs: 20, temperature: 0 });
    expect(body).not.toHaveProperty('max_tokens');
    expect(r.topLogprobs).toEqual(validChoice.logprobs.content[0].top_logprobs);
  });

  it.each(['gpt-5', 'gpt-4.1-nano', 'gpt-6.2-sol'])('reports that %s cannot be scored on official OpenAI before making a request', async model => {
    const fake = vi.fn();
    await expect(chatCompletion({ ...settings, baseUrl: 'https://api.openai.com/v1', model }, [], {}, fake))
      .rejects.toMatchObject({ kind: 'nologprobs', message: expect.stringContaining('gpt-6-luna') });
    expect(fake).not.toHaveBeenCalled();
  });

  it('uses the configured endpoint, model and probability limit for custom connections', async () => {
    const fake = vi.fn().mockResolvedValue(okResponse({ choices: [validChoice] }));
    await chatCompletion({ ...settings, baseUrl: 'https://example.test/v1/chat/completions/', topLogprobs: 20 }, [], {}, fake);
    const [url, init] = fake.mock.calls[0];
    expect(url).toBe('https://example.test/v1/chat/completions');
    expect(init.headers.authorization).toBe('Bearer sk-x');
    expect(JSON.parse(init.body)).toMatchObject({ model: 'm', max_tokens: 1, logprobs: true, top_logprobs: 20, temperature: 0 });
  });

  it('uses the one-token legacy parameter for the official GPT-4.1 mini endpoint', async () => {
    const fake = vi.fn().mockResolvedValue(okResponse({ choices: [validChoice] }));
    await chatCompletion({ ...settings, baseUrl: 'https://api.openai.com/v1', model: 'gpt-4.1-mini', maxTokensParam: 'max_completion_tokens' }, [], {}, fake);
    expect(JSON.parse(fake.mock.calls[0][1].body)).toEqual({ model: 'gpt-4.1-mini', messages: [], max_tokens: 1, logprobs: true, top_logprobs: 20, temperature: 0 });
  });

  it('excludes Claude even when entered as a custom model ID', async () => {
    const fake = vi.fn();
    await expect(chatCompletion({ ...settings, model: 'anthropic/claude-sonnet-4' }, [], {}, fake)).rejects.toThrow('Claude does not expose token log probabilities');
    expect(fake).not.toHaveBeenCalled();
  });

  it('requires ten usable candidates even when more records are returned', async () => {
    const tokens = [...topLogprobs.slice(0, 9), { token: 'missing', logprob: null }];
    const fake = vi.fn().mockResolvedValue(okResponse({ choices: [{ message: { content: '5' }, logprobs: { content: [{ top_logprobs: tokens }] } }] }));
    await expect(chatCompletion(settings, [], {}, fake)).rejects.toMatchObject({ kind: 'nologprobs', message: expect.stringContaining('only 9 usable candidates') });
  });

  it.each([9, 21, 10.5])('rejects a top_logprobs request of %s', async topLogprobs => {
    const fake = vi.fn();
    await expect(chatCompletion({ ...settings, topLogprobs }, [], {}, fake)).rejects.toThrow('whole number from 10 to 20');
    expect(fake).not.toHaveBeenCalled();
  });

  it('surfaces provider rejections without retrying as a text-only request', async () => {
    const fake = vi.fn().mockResolvedValue(new Response('{"error":{"message":"Unsupported parameter: logprobs"}}', { status: 400 }));
    await expect(chatCompletion(settings, [], {}, fake))
      .rejects.toMatchObject({ kind: 'nologprobs', message: expect.stringContaining('rejected logprobs') });
    expect(fake).toHaveBeenCalledTimes(1);
  });

  it('throws nologprobs when content array empty', async () => {
    const fake = vi.fn().mockResolvedValue(okResponse({
      choices: [{ message: { content: '5' }, logprobs: { content: [] } }]
    }));
    await expect(chatCompletion(settings, [], {}, fake as unknown as typeof fetch))
      .rejects.toMatchObject({ kind: 'nologprobs' });
  });

  it('throws auth on 401', async () => {
    const fake = vi.fn().mockResolvedValue(new Response('nope', { status: 401 }));
    await expect(chatCompletion(settings, [], {}, fake as unknown as typeof fetch))
      .rejects.toMatchObject({ kind: 'auth' });
  });

  it('retries on 500 then succeeds', async () => {
    let n = 0;
    const fake = vi.fn().mockImplementation(async () => {
      n++;
      if (n < 2) return new Response('boom', { status: 500 });
      return okResponse({ choices: [validChoice] });
    });
    const r = await chatCompletion(settings, [], { retries: 3 }, fake as unknown as typeof fetch);
    expect(r.content).toBe('5');
    expect(n).toBe(2);
  }, 20000);

  it('maps TypeError (CORS) to kind=cors', async () => {
    const fake = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(chatCompletion(settings, [], {}, fake as unknown as typeof fetch))
      .rejects.toMatchObject({ kind: 'cors' });
  });
});

describe('Vertex AI', () => {
  it.each(['gemini-2.5-flash', 'gemini-2.5-flash-lite'])('requests and normalizes native %s probabilities', async model => {
    const fake = vi.fn().mockResolvedValue(vertexResult());
    const response = await chatCompletion({ ...vertex, model, topLogprobs: 20 }, [
      { role: 'system', content: 'Reply with a digit' }, { role: 'user', content: 'Choose 5' }
    ], {}, fake);
    const [url, init] = fake.mock.calls[0];
    expect(url).toBe(`https://us-central1-aiplatform.googleapis.com/v1/projects/my-project/locations/us-central1/publishers/google/models/${model}:generateContent`);
    expect(init.headers.authorization).toBe('Bearer sk-x');
    expect(JSON.parse(init.body)).toEqual({
      systemInstruction: { parts: [{ text: 'Reply with a digit' }] },
      contents: [{ role: 'user', parts: [{ text: 'Choose 5' }] }],
      generationConfig: { responseLogprobs: true, logprobs: 20, temperature: 0, maxOutputTokens: 1, thinkingConfig: { thinkingBudget: 0 } }
    });
    expect(response).toMatchObject({ provider: 'vertex_gemini', model, generated_token: '5', top_logprobs: topLogprobs, topLogprobs });
  });

  it.each([['gemini-3.5-flash', 'MINIMAL'], ['gemini-3.8-flash', 'LOW']])('uses documented thinking controls for %s', async (model, thinkingLevel) => {
    const fake = vi.fn().mockResolvedValue(vertexResult());
    await chatCompletion({ ...vertex, baseUrl: 'https://proxy.test/vertex/v1', model, gcpLocation: 'global' }, [], {}, fake);
    expect(fake.mock.calls[0][0]).toBe(`https://proxy.test/vertex/v1/projects/my-project/locations/global/publishers/google/models/${model}:generateContent`);
    expect(JSON.parse(fake.mock.calls[0][1].body).generationConfig).toEqual({ responseLogprobs: true, logprobs: 20, maxOutputTokens: 1, temperature: 0, thinkingConfig: { thinkingLevel } });
  });

  it('reports missing or rejected OAuth credentials', async () => {
    const fake = vi.fn().mockResolvedValue(new Response('denied', { status: 403 }));
    await expect(chatCompletion({ ...vertex, apiKey: '' }, [], {}, fake)).rejects.toMatchObject({ kind: 'auth', message: expect.stringContaining('gcloud auth print-access-token') });
    expect(fake).not.toHaveBeenCalled();
    await expect(chatCompletion(vertex, [], {}, fake)).rejects.toMatchObject({ kind: 'auth', status: 403, message: expect.stringContaining('Refresh your OAuth access token') });
  });
});

describe('Local Ollama', () => {
  it('uses native generate and normalizes its candidate array without sending credentials', async () => {
    const fake = vi.fn().mockResolvedValue(okResponse({ response: '5', logprobs: [{ token: '5', top_logprobs: topLogprobs }] }));
    const result = await chatCompletion({ ...ollama, baseUrl: 'http://localhost:11435/api/generate/', topLogprobs: 19 }, [
      { role: 'system', content: 'Reply with a digit' }, { role: 'user', content: 'Choose 5' }
    ], {}, fake);
    const [url, init] = fake.mock.calls[0];
    expect(url).toBe('http://localhost:11435/api/generate');
    expect(init.headers.authorization).toBeUndefined();
    expect(JSON.parse(init.body)).toEqual({
      model: 'gemma3:4b', system: 'Reply with a digit', prompt: 'Choose 5', stream: false, think: false, logprobs: true, top_logprobs: 19,
      options: { num_predict: 1, temperature: 0 }
    });
    expect(result).toMatchObject({ provider: 'ollama', model: 'gemma3:4b', generated_token: '5', top_logprobs: topLogprobs, topLogprobs });
  });

  it('detects older servers when native generation omits probabilities', async () => {
    const fake = vi.fn().mockResolvedValueOnce(okResponse({ response: '5' })).mockResolvedValueOnce(okResponse({ version: '0.12.10' }));
    await expect(chatCompletion(ollama, [], {}, fake)).rejects.toMatchObject({ kind: 'nologprobs', message: expect.stringContaining('Upgrade to Ollama v0.12.11') });
    expect(fake.mock.calls[1][0]).toBe('http://localhost:11434/api/version');
    expect(fake.mock.calls[1][1].method).toBe('GET');
  });

  it('lists local tags and reports unreachable servers', async () => {
    const fake = vi.fn().mockResolvedValueOnce(okResponse({ models: [{ model: 'qwen2.5:7b' }, { name: 'gemma3:4b' }] })).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(listOllamaModels(ollama.baseUrl, 1000, fake)).resolves.toEqual(['gemma3:4b', 'qwen2.5:7b']);
    expect(fake.mock.calls[0][0]).toBe('http://localhost:11434/api/tags');
    await expect(listOllamaModels(ollama.baseUrl, 1000, fake)).rejects.toThrow('Start the server');
  });
});

// Ensure LlmError exports
describe('LlmError', () => {
  it('carries kind and status', () => {
    const e = new LlmError('x', 'auth', 401);
    expect(e.kind).toBe('auth');
    expect(e.status).toBe(401);
  });
});
