import type { LlmProvider } from './types';

export const MIN_TOP_LOGPROBS = 10;
export const MAX_TOP_LOGPROBS = 20;
export const OPENAI_BASE_URL = 'https://api.openai.com/v1';
export const OLLAMA_BASE_URL = 'http://localhost:11434';

export const PROVIDERS = {
  openai: {
    name: 'OpenAI',
    hint: 'Use OpenAI or a compatible Chat Completions server such as vLLM. The model must return token probabilities.',
    models: {
      'gpt-4.1': 'Single-pass token probabilities and a direct replacement for GPT-4o. OpenAI has announced its retirement.',
      'gpt-4.1-mini': 'Fast, low-cost classification and 1–9 intent scoring. OpenAI has announced its retirement.',
      'gpt-4.1-nano': 'Low-cost, high-throughput scoring. The official OpenAI endpoint has retired this model.',
      'gpt-6.2-sol': 'General-purpose reasoning model. The official OpenAI endpoint requires reasoning and cannot return the logprobs used for scoring.',
      'gpt-6-luna': 'Lightweight current-generation model with token probabilities when reasoning is disabled.'
    }
  },
  vertex_gemini: {
    name: 'Google Gemini via Vertex AI',
    hint: 'Use a Google Cloud project with Vertex AI enabled and a Google Cloud OAuth access token.',
    models: {
      'gemini-2.5-flash': 'General scoring with thinking disabled. Google lists this model as retired on its standard endpoints.',
      'gemini-2.5-flash-lite': 'Fast, low-cost high-volume scoring. Google lists this model as retired on its standard endpoints.',
      'gemini-3.5-flash': 'Available on Vertex AI. Google has deprecated logprobs on Gemini 3.x, so verify them before scoring.',
      'gemini-3.8-flash': 'Available on Vertex AI. Google has deprecated logprobs on Gemini 3.x, and this model requires at least low thinking.'
    }
  },
  ollama: {
    name: 'Local Ollama',
    hint: 'Ollama v0.12.11 or newer is required for native token probabilities. Choose a locally pulled model or enter its tag.',
    models: {
      'qwen2.5:7b': 'Qwen 2.5 7B model tag.',
      'gemma3:4b': 'Gemma 3 4B model tag.',
      'llama3.1:8b': 'Llama 3.1 8B model tag.'
    }
  }
} satisfies Record<LlmProvider, { name: string; hint: string; models: Record<string, string> }>;

export function vertexDefaultBaseUrl(location: string): string {
  const prefix = location && location !== 'global' ? `${location}-` : '';
  return `https://${prefix}aiplatform.googleapis.com/v1`;
}
