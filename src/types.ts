/** Public types shared by UI, logic and tests. */

export type Role = 'bot' | 'user';
export interface Turn { role: Role; content: string; }

export type ClassName = 'cold' | 'warm' | 'hot';
export const CLASSES: readonly ClassName[] = ['cold', 'warm', 'hot'] as const;
export const CLASS_INDEX: Record<ClassName, number> = { cold: 0, warm: 1, hot: 2 };

export type LlmProvider = 'openai' | 'vertex_gemini' | 'ollama';

export interface LlmSettings {
  provider?: LlmProvider; // Connections saved before provider selection use OpenAI-compatible requests.
  baseUrl: string;
  apiKey: string;
  model: string;
  gcpProjectId?: string;
  gcpLocation?: string;
  maxTokensParam: 'max_tokens' | 'max_completion_tokens';
  topLogprobs?: number;
  concurrency: number;
  timeoutMs: number;
}

export interface TopLogprob { token: string; logprob: number; }
export interface LogprobsPayload {
  top_logprobs: TopLogprob[];
  chosen_token?: string;
}

/** Method 1 (0-9 digit) result. */
export interface DigitResult {
  score: number;              // 0..100
  expectation: number;        // 0..9
  topDigit: number;           // most probable digit
  probs: number[];            // length 10, normalised over digits
  classPredicted: ClassName;
  confidence: number;         // sum of probs over class range
}

/** Method 2 (A/B/C) result. */
export interface AbcResult {
  pCold: number;
  pWarm: number;
  pHot: number;
  classPredicted: ClassName;
  confidence: number;
}

export type FusionRule = 'digit' | 'mostConfident' | 'agreement';

export interface FusionResult {
  agree: boolean;
  gap: 0 | 1 | 2;
  finalClass: ClassName | 'review';
}

export interface ScoringRunDetails {
  model: string;
  provider: LlmProvider;
  thresholds: Thresholds;
  fusionRule: FusionRule;
  abcOrder: 'abc' | 'cba';
}

export interface RowResult {
  id: string;
  excerpt: string;
  textAnonymised: string;
  textOriginal?: string;
  run?: ScoringRunDetails;
  digit?: DigitResult;
  abc?: AbcResult;
  fusion?: FusionResult;
  label?: ClassName;
  label2?: ClassName;
  error?: string;
}

export interface Thresholds { low: number; high: number; }    // defaults 33, 66

export interface PromptVersion {
  id: string;        // cache-key version e.g. "v1", "abc", "v1-custom-<hash>"
  system: string;    // full system prompt
}

export interface CacheKeyParts {
  text: string;
  model: string;
  baseUrl: string;
  promptVersion: string;
  topLogprobs?: number;
  method: 'digit' | 'abc';
  order?: 'abc' | 'cba';
}
