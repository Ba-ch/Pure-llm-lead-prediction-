import type {
  AbcResult, ClassName, DigitResult, FusionResult, FusionRule, Thresholds, TopLogprob
} from './types';
import { CLASS_INDEX } from './types';

/** Fixed digit ranges used for Method 1 confidence (independent of UI thresholds). */
export const DIGIT_CLASS_RANGE: Record<ClassName, [number, number]> = {
  cold: [0, 3],
  warm: [4, 6],
  hot:  [7, 9]
};

/** Clamp a digit (0..9) into one of the three classes using fixed ranges. */
export function digitToClassFixed(d: number): ClassName {
  if (d <= 3) return 'cold';
  if (d <= 6) return 'warm';
  return 'hot';
}

/**
 * Apply user thresholds to a 0..100 score.
 *  score < low   → cold
 *  low ≤ score ≤ high → warm
 *  score > high  → hot
 *
 * Note: UI thresholds operate on the 0..100 score, while confidence uses the
 * fixed digit ranges. The two can disagree: that is intentional and documented
 * in the UI (e.g. threshold 20/66 moves the cold/warm boundary off the 0-3/4-6
 * digit split).
 */
export function classify(score: number, t: Thresholds): ClassName {
  if (score < t.low) return 'cold';
  if (score < t.high) return 'warm';
  return 'hot';
}

/**
 * From a `top_logprobs` list, extract a probability distribution over digits 0..9.
 * - Tokens are trimmed; only single-digit tokens count.
 * - If a digit appears several times, probabilities are summed before normalising.
 * - If no digit is present, throws an explicit error.
 */
export function extractDigitDistribution(top: readonly TopLogprob[]): number[] {
  const raw = new Array<number>(10).fill(0);
  let found = false;
  for (const t of top) {
    if (!t || typeof t.token !== 'string') continue;
    const s = t.token.trim();
    if (s.length !== 1) continue;
    const d = s.charCodeAt(0) - 48;
    if (d < 0 || d > 9) continue;
    if (typeof t.logprob !== 'number' || !isFinite(t.logprob)) continue;
    raw[d] += Math.exp(t.logprob);
    found = true;
  }
  if (!found) {
    throw new Error("Aucun chiffre 0-9 trouvé dans top_logprobs — vérifier le modèle et le prompt.");
  }
  const sum = raw.reduce((a, b) => a + b, 0);
  if (!Number.isFinite(sum) || sum <= 0) throw new Error("Masse de probabilité inutilisable sur les chiffres.");
  return raw.map(p => p / sum);
}

/** Score a digit distribution. */
export function scoreFromDigits(probs: readonly number[], t: Thresholds): DigitResult {
  if (probs.length !== 10) throw new Error("probs doit avoir 10 éléments");
  let exp = 0;
  let topDigit = 0;
  let topP = -1;
  for (let d = 0; d < 10; d++) {
    exp += d * probs[d];
    if (probs[d] > topP) { topP = probs[d]; topDigit = d; }
  }
  const score = (100 * exp) / 9;
  const classPredicted = classify(score, t);
  const [lo, hi] = DIGIT_CLASS_RANGE[classPredicted];
  let confidence = 0;
  for (let d = lo; d <= hi; d++) confidence += probs[d];
  return { score, expectation: exp, topDigit, probs: probs.slice(), classPredicted, confidence };
}

/** End-to-end helper: logprobs → DigitResult. */
export function scoreDigit(top: readonly TopLogprob[], t: Thresholds): DigitResult {
  return scoreFromDigits(extractDigitDistribution(top), t);
}

/**
 * Extract an A/B/C probability distribution. `order` controls which letter maps
 * to which class, for position-bias tests. Default 'abc' → A=cold, B=warm, C=hot.
 */
export function extractAbcDistribution(
  top: readonly TopLogprob[],
  order: 'abc' | 'cba' = 'abc'
): { pA: number; pB: number; pC: number } {
  let pA = 0, pB = 0, pC = 0;
  let found = false;
  for (const t of top) {
    if (!t || typeof t.token !== 'string') continue;
    const s = t.token.trim().toUpperCase();
    if (s.length !== 1) continue;
    if (typeof t.logprob !== 'number' || !isFinite(t.logprob)) continue;
    const p = Math.exp(t.logprob);
    if (s === 'A') { pA += p; found = true; }
    else if (s === 'B') { pB += p; found = true; }
    else if (s === 'C') { pC += p; found = true; }
  }
  if (!found) {
    throw new Error("Aucune lettre A, B ou C trouvée dans top_logprobs.");
  }
  const sum = pA + pB + pC;
  if (!Number.isFinite(sum) || sum <= 0) throw new Error("Masse de probabilité inutilisable sur les lettres A, B et C.");
  const norm = { pA: pA / sum, pB: pB / sum, pC: pC / sum };
  // `order` is applied by the caller when building the AbcResult.
  void order;
  return norm;
}

export function abcFromLogprobs(
  top: readonly TopLogprob[],
  order: 'abc' | 'cba' = 'abc'
): AbcResult {
  const { pA, pB, pC } = extractAbcDistribution(top, order);
  // In 'abc': A=cold, B=warm, C=hot. In 'cba': A=hot, B=warm, C=cold.
  const pCold = order === 'abc' ? pA : pC;
  const pWarm = pB;
  const pHot  = order === 'abc' ? pC : pA;
  const probs: [ClassName, number][] = [['cold', pCold], ['warm', pWarm], ['hot', pHot]];
  probs.sort((a, b) => b[1] - a[1]);
  const classPredicted = probs[0][0];
  const confidence = probs[0][1];
  return { pCold, pWarm, pHot, classPredicted, confidence };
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
    case 'mostConfident':
      finalClass = (a!.confidence > d!.confidence) ? right : left; break;
    case 'agreement':
      if (agree) finalClass = left;
      else finalClass = gap === 2 ? 'review' : 'review';
      break;
  }
  return { agree, gap, finalClass };
}
