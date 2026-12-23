import { describe, it, expect, vi } from 'vitest';
import { chatCompletion, LlmError } from '../src/llm';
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

describe('chatCompletion', () => {
  it('returns top_logprobs on success', async () => {
    const fake = vi.fn().mockResolvedValue(okResponse({
      choices: [{ message: { content: '5' }, logprobs: { content: [{ token: '5', logprob: -0.1, top_logprobs: [{ token: '5', logprob: -0.1 }] }] } }]
    }));
    const r = await chatCompletion(settings, [{ role: 'user', content: 'x' }], {}, fake as unknown as typeof fetch);
    expect(r.content).toBe('5');
    expect(r.topLogprobs[0].token).toBe('5');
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
      return okResponse({ choices: [{ message: { content: '5' }, logprobs: { content: [{ token: '5', logprob: 0, top_logprobs: [{ token: '5', logprob: 0 }] }] } }] });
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

// Ensure LlmError exports
describe('LlmError', () => {
  it('carries kind and status', () => {
    const e = new LlmError('x', 'auth', 401);
    expect(e.kind).toBe('auth');
    expect(e.status).toBe(401);
  });
});
