import type {
  AbcResult, ClassName, DigitResult, FusionResult, FusionRule, Thresholds, TopLogprob
} from './types';
import { CLASS_INDEX } from './types';

/** Fixed digit ranges for Method 1 class range probability mass. */
export const DIGIT_CLASS_RANGE: Record<ClassName, [number, number]> = {
  cold: [0, 3],
  warm: [4, 6],
  hot: [7, 9]
};

export function digitToClassFixed(d: number): ClassName {
  if (d <= DIGIT_CLASS_RANGE.cold[1]) return 'cold';
  if (d <= DIGIT_CLASS_RANGE.warm[1]) return 'warm';
  return 'hot';
}

/**
 * Threshold classification of the intent score S.
 * Cold when S < low, warm when low <= S <= high, hot when S > high.
 */
export function classify(score: number, t: Thresholds): ClassName {
  if (score < t.low) return 'cold';
  if (score <= t.high) return 'warm';
  return 'hot';
}

/** Normalized decision margin to the nearest threshold bounding the assigned class. */
export function decisionMargin(score: number, t: Thresholds): number {
  const { low, high } = t;
  let margin: number;
  switch (classify(score, t)) {
    case 'cold':
      margin = low > 0 ? (low - score) / low : 0;
      break;
    case 'warm':
      margin = high > low ? Math.min(score - low, high - score) / ((high - low) / 2) : 0;
      break;
    case 'hot':
      margin = high < 100 ? (score - high) / (100 - high) : 0;
      break;
  }
  return Math.min(1, Math.max(0, margin));
}

export class InvalidConversationError extends Error {}

/** Shift by the largest retained log probability to avoid underflow. Missing tokens keep zero mass. */
function renormalizedProbabilities(top: readonly TopLogprob[], alphabet: string): number[] {
  const retained: { index: number; logprob: number }[] = [];
  let largest = -Infinity;
  for (const candidate of top) {
    if (typeof candidate?.token !== 'string' || !Number.isFinite(candidate.logprob)) continue;
    const token = candidate.token.trim();
    if (token.length !== 1) continue;
    const index = alphabet.indexOf(token);
    if (index < 0) continue;
    retained.push({ index, logprob: candidate.logprob });
    largest = Math.max(largest, candidate.logprob);
  }
  if (!retained.length) {
    const missing = alphabet === 'ABC' ? 'no letter A/B/C' : 'no digit 0–9';
    throw new InvalidConversationError(`Conversation is invalid because top_logprobs returned ${missing} with a usable log probability.`);
  }
  const weights = new Array<number>(alphabet.length).fill(0);
  for (const { index, logprob } of retained) weights[index] += Math.exp(logprob - largest);
  const total = weights.reduce((sum, value) => sum + value, 0);
  return weights.map(value => value / total);
}

/** Renormalized probability of each digit, combining repeated tokens. */
export function extractDigitDistribution(top: readonly TopLogprob[]): number[] {
  return renormalizedProbabilities(top, '0123456789');
}

/** Method 1 intent score, threshold classification and class range probability mass. */
export function scoreFromDigits(probs: readonly number[], t: Thresholds): DigitResult {
  if (probs.length !== 10) throw new Error('Expected one renormalized probability for each digit from 0 to 9.');
  let expectation = 0;
  let topDigit = 0;
  const classProbs = { cold: 0, warm: 0, hot: 0 };
  for (let digit = 0; digit < 10; digit++) {
    expectation += digit * probs[digit];
    classProbs[digitToClassFixed(digit)] += probs[digit];
    if (probs[digit] > probs[topDigit]) topDigit = digit;
  }
  const score = 100 * expectation / 9;
  const classPredicted = classify(score, t);
  return {
    score, expectation, topDigit, probs: probs.slice(), classPredicted,
    margin: decisionMargin(score, t), classProbs, classRangeMass: classProbs[classPredicted]
  };
}

export function scoreDigit(top: readonly TopLogprob[], t: Thresholds): DigitResult {
  return scoreFromDigits(extractDigitDistribution(top), t);
}

/** Renormalized probability of each letter before mapping to classes. */
export function extractAbcDistribution(
  top: readonly TopLogprob[],
  order: 'abc' | 'cba' = 'abc'
): { pA: number; pB: number; pC: number } {
  void order; // Letter probabilities are independent of the class mapping.
  const [pA, pB, pC] = renormalizedProbabilities(top, 'ABC');
  return { pA, pB, pC };
}

/** Method 2 class range probability mass is the renormalized probability of the winning letter. */
export function abcFromLogprobs(
  top: readonly TopLogprob[],
  order: 'abc' | 'cba' = 'abc'
): AbcResult {
  const { pA, pB, pC } = extractAbcDistribution(top, order);
  const pCold = order === 'abc' ? pA : pC;
  const pHot = order === 'abc' ? pC : pA;
  const classRangeMass = Math.max(pA, pB, pC);
  const classPredicted = pCold === classRangeMass ? 'cold' : pB === classRangeMass ? 'warm' : 'hot';
  return { pCold, pWarm: pB, pHot, classPredicted, classRangeMass };
}

/** Fuse two method predictions and expose agreement / class-gap. */
export function fuse(
  d: DigitResult | undefined,
  a: AbcResult | undefined,
  rule: FusionRule
): FusionResult {
  const left = d?.classPredicted;
  const right = a?.classPredicted;
  if (!left || !right) {
    // When one side is missing we still produce a sentinel to keep columns stable.
    return { agree: false, gap: 2, finalClass: left ?? right ?? 'review' };
  }
  const agree = left === right;
  const gap = Math.abs(CLASS_INDEX[left] - CLASS_INDEX[right]) as 0 | 1 | 2;
  let finalClass: ClassName | 'review';
  switch (rule) {
    case 'digit':
      finalClass = left; break;
    case 'highestClassRangeMass':
      finalClass = (a!.classRangeMass > d!.classRangeMass) ? right : left; break;
    case 'agreement':
      if (agree) finalClass = left;
      else finalClass = gap === 2 ? 'review' : 'review';
      break;
  }
  return { agree, gap, finalClass };
}
