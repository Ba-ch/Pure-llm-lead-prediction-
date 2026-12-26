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
  score: number;              // intent score, 0–100
  expectation: number;        // 0..9
  topDigit: number;           // most probable digit
  probs: number[];            // length 10, renormalized probability for each digit
  classPredicted: ClassName;
  margin: number;             // normalized decision margin
  classProbs: Record<ClassName, number>;
  classRangeMass: number;     // class range probability mass for the threshold classification
}

/** Method 2 (A/B/C) result. */
export interface AbcResult {
  pCold: number;
  pWarm: number;
  pHot: number;
  classPredicted: ClassName;
  classRangeMass: number;     // renormalized probability of the predicted letter
}

export interface FusionParams { tau: number; w: number }
export type FusionStep = 'agreement' | 'contradiction' | 'margin' | 'softVote' | 'missing';
export interface FusionOptions { softVoting?: boolean; review?: boolean }

export interface FusionResult {
  agree: boolean;
  gap: 0 | 1 | 2;
  finalClass: ClassName | 'review';
  step: FusionStep;
  fusedMass?: number;
}

export interface ScoringRunDetails {
  dataset?: string;
  model: string;
  provider: LlmProvider;
  thresholds: Thresholds;
  fusionParams: FusionParams;
  fusionRule?: string; // Legacy input only.
  mu?: number; // Comparison only.
  fusionValidated?: boolean;
  abcOrder: 'abc' | 'cba';
  rowsToScore?: number; // Earlier exports did not record the requested row count.
  N: number;
  top_logprobs: number;
  temperature: number;
  max_tokens: number;
  logprobs: boolean;
}

export type ResultStatus = 'ok' | 'invalid' | 'error';

export interface RowResult {
  status: ResultStatus;
  biasClass?: ClassName;
  biasStatus?: ResultStatus;
  biasError?: string;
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
