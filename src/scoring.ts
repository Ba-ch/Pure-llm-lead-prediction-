import { CLASSES, type AbcResult, type ClassName, type DigitResult, type TopLogprob } from './types';

/** Array order for Method 1 probabilities in memory and JSON. */
export const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
const digitAlphabet = DIGITS.join('');

/** Fixed digit ranges for Method 1 class range probability mass. */
export const DIGIT_CLASS_RANGE: Record<ClassName, [number, number]> = {
  cold: [1, 3],
  warm: [4, 6],
  hot: [7, 9]
};

export function digitToClassFixed(d: number): ClassName {
  if (!Number.isInteger(d) || d < 1 || d > 9) throw new RangeError('Method 1 requires a digit from 1 to 9.');
  if (d <= DIGIT_CLASS_RANGE.cold[1]) return 'cold';
  if (d <= DIGIT_CLASS_RANGE.warm[1]) return 'warm';
  return 'hot';
}

/** The largest class range probability mass wins. Ties follow the shared class order. */
export function classify(classProbs: Readonly<Record<ClassName, number>>): ClassName {
  return CLASSES.reduce((best, c) => classProbs[c] > classProbs[best] ? c : best);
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
    const missing = alphabet === 'ABC' ? 'no letter A/B/C' : 'no digit 1–9';
    throw new InvalidConversationError(`Conversation is invalid because top_logprobs returned ${missing} with a usable log probability.`);
  }
  const weights = new Array<number>(alphabet.length).fill(0);
  for (const { index, logprob } of retained) weights[index] += Math.exp(logprob - largest);
  const total = weights.reduce((sum, value) => sum + value, 0);
  return weights.map(value => value / total);
}

/** Renormalized probability of each digit, combining repeated tokens. */
export function extractDigitDistribution(top: readonly TopLogprob[]): number[] {
  return renormalizedProbabilities(top, digitAlphabet);
}

/** Sum all digits in each fixed range. The score is the winning range's percentage. */
export function scoreFromDigits(probs: readonly number[]): DigitResult {
  if (probs.length !== DIGITS.length || DIGITS.some((_, i) => !Number.isFinite(probs[i]) || probs[i] < 0 || probs[i] > 1) ||
      Math.abs(probs.reduce((sum, p) => sum + p, 0) - 1) > 1e-6) {
    throw new InvalidConversationError('Conversation is invalid because the nine probabilities for digits 1–9 must sum to one.');
  }
  let topIndex = 0;
  const classProbs = { cold: 0, warm: 0, hot: 0 };
  for (const [index, digit] of DIGITS.entries()) {
    classProbs[digitToClassFixed(digit)] += probs[index];
    if (probs[index] > probs[topIndex]) topIndex = index;
  }
  const topDigit = DIGITS[topIndex];
  const classPredicted = classify(classProbs);
  const classRangeMass = classProbs[classPredicted];
  return { score: 100 * classRangeMass, topDigit, probs: probs.slice(), classPredicted, classProbs, classRangeMass };
}

export function scoreDigit(top: readonly TopLogprob[]): DigitResult {
  return scoreFromDigits(extractDigitDistribution(top));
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
  return abcFromProbabilities(pCold, pB, pHot);
}

/** Apply the same class order to freshly mapped letters and imported probabilities. */
export function abcFromProbabilities(pCold: number, pWarm: number, pHot: number): AbcResult {
  const classRangeMass = Math.max(pCold, pWarm, pHot);
  const classPredicted = pCold === classRangeMass ? 'cold' : pWarm === classRangeMass ? 'warm' : 'hot';
  return { pCold, pWarm, pHot, classPredicted, classRangeMass };
}
