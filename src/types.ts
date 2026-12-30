/** Public types shared by UI, logic and tests. */

// A numbered speaker is consistent within a transcript but has no assigned side.
export type Role = 'bot' | 'user' | 'unattributed' | `speaker ${number}`;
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

/** Method 1 (1–9 digit) result. */
export interface DigitResult {
  score: number;              // Method 1 probability as a percentage, 0–100
  topDigit: number;           // most probable digit
  probs: number[];            // nine renormalized probabilities in digit order, probs[0] is digit 1
  classPredicted: ClassName;
  classProbs: Record<ClassName, number>;
  classRangeMass: number;     // class range probability mass of all digits in the predicted class
}

/** Method 2 (A/B/C) result. */
export interface AbcResult {
  pCold: number;
  pWarm: number;
  pHot: number;
  classPredicted: ClassName;
  classRangeMass: number;     // renormalized probability of the predicted letter
}

export interface FusionParams { w: number }
export type FusionStep = 'agreement' | 'contradiction' | 'softVote' | 'missing';
export interface FusionOptions { review?: boolean }

export interface FusionResult {
  agree: boolean;
  gap: 0 | 1 | 2 | null;
  finalClass: ClassName | 'review';
  step: FusionStep;
  fusedMass?: number;
}

export interface ScoringRunDetails {
  dataset?: string;
  model: string;
  provider: LlmProvider;
  fusionParams: FusionParams;
  scoringVersion?: string;
  digitPromptHash?: string;
  abcPromptHash?: string;
  biasSeed?: number;
  fusionValidated?: boolean;
  abcOrder: 'abc' | 'cba';
  rowsToScore?: number; // Earlier exports did not record the requested row count.
  N: number;
  top_logprobs: number;
  abcTopLogprobs?: number;
  temperature: number;
  max_tokens: number;
  logprobs: boolean;
}

export type ResultStatus = 'ok' | 'invalid' | 'invalid_output' | 'error';

export interface RowResult {
  status: ResultStatus;
  digitModelVersion?: string;
  abcModelVersion?: string;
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
  /** Optional local adjustment. Keep the original run settings available for reset. */
  fusionWeightOverride?: number;
  label?: ClassName;
  label2?: ClassName;
  error?: string;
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
