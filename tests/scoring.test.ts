import { describe, it, expect } from 'vitest';
import {
  abcFromLogprobs, classify, digitToClassFixed, extractAbcDistribution, extractDigitDistribution,
  scoreDigit, scoreFromDigits
} from '../src/scoring';
import type { TopLogprob } from '../src/types';

function tok(token: string, p: number): TopLogprob {
  return { token, logprob: Math.log(p) };
}

describe('fixed digit ranges', () => {
  it.each(['cold','cold','cold','warm','warm','warm','hot','hot','hot'].map((c,d) => [d + 1,c] as const))(
    'digit %i gives %s with a score of 100', (digit, expected) => {
      expect(scoreDigit([tok(String(digit), 1)])).toMatchObject({ topDigit: digit, classPredicted: expected, score: 100 });
    });
  it('breaks equal class sums in cold, warm, hot order', () => {
    expect(classify({ cold: 0.4, warm: 0.4, hot: 0.2 })).toBe('cold');
    expect(classify({ cold: 0, warm: 0.5, hot: 0.5 })).toBe('warm');
  });
});

describe('extractDigitDistribution', () => {
  it('normalises over 1–9, ignoring zero and letters even when zero dominates', () => {
    const probs = extractDigitDistribution([tok('5', 0.05), tok(' 7', 0.03), tok('A', 0.02), tok(' 0', 0.9)])!;
    expect(probs).toHaveLength(9);
    expect(probs.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(probs.filter(p => p === 0)).toHaveLength(7);
    expect(probs[4]).toBeCloseTo(0.5 / 0.8, 6);
    expect(probs[6]).toBeCloseTo(0.3 / 0.8, 6);
  });
  it('rejects zero as a digit and marks zero-only responses invalid', () => {
    expect(() => digitToClassFixed(0)).toThrow();
    expect(scoreDigit([tok('0', 1)])).toBeNull();
  });
  it('trims whitespace and keeps only the best logprob, independent of token order', () => {
    const top = [tok(' 5', 0.1), tok('5\n', 0.3), tok('5', 0.2), tok('1', 0.3)];
    for (const candidates of [top, [...top].reverse()]) {
      expect(extractDigitDistribution(candidates)).toEqual([0.5,0,0,0,0.5,0,0,0,0]);
    }
  });
  it.each([' 5', '5\n'])('accepts the trimmed token %j', token => {
    expect(scoreDigit([tok(token, 1)])?.topDigit).toBe(5);
  });
  it.each(['١٢٣٤٥٦٧٨٩', '۱۲۳۴۵۶۷۸۹', '１２３４５６７８９', '१२३४५६७८९', '𝟙𝟚𝟛𝟜𝟝𝟞𝟟𝟠𝟡'])(
    'maps every digit of %s to its ASCII value', digits => {
      for (const [i, token] of Array.from(digits).entries()) {
        expect(scoreDigit([tok(' ' + token + '\n', 1)])).toEqual(scoreDigit([tok(String(i + 1), 1)]));
      }
    });
  it('keeps the highest logprob across scripts before softmax', () => {
    const top = [tok('3', 0.1), tok(' ٣', 0.3), tok('３', 0.2), tok('５', 0.4)];
    for (const candidates of [top, [...top].reverse()]) {
      const result = scoreDigit(candidates)!;
      expect(result.classProbs.cold).toBeCloseTo(3 / 7);
      expect(result.classProbs.warm).toBeCloseTo(4 / 7);
      expect(result.classPredicted).toBe('warm');
    }
  });
  it('rejects all forms of zero, non-decimal symbols, letters, words and multi-digit tokens', () => {
    const invalid = ['٠', '۰', '０', '0', '③', '³', 'A', 'three', '3.', '12', '٣３', '  ', '3\u200b'].map(t => tok(t, 0.1));
    expect(scoreDigit(invalid)).toBeNull();
    const r = scoreDigit([...invalid, tok('8', 0.001)]);
    expect(r?.classProbs).toEqual({ cold: 0, warm: 0, hot: 1 });
  });
  it('tolerates missing/invalid logprobs', () => {
    const top = [
      { token: '4', logprob: Math.log(0.6) },
      { token: '5', logprob: NaN as unknown as number },
      { token: '6', logprob: Math.log(0.4) }
    ];
    const probs = extractDigitDistribution(top)!;
    expect(probs[3] + probs[5]).toBeCloseTo(1, 10);
    expect(probs[4]).toBe(0);
  });
  it('returns null when no digit is present', () => {
    expect(extractDigitDistribution([tok('A', 0.5), tok('B', 0.5)])).toBeNull();
    expect(scoreDigit([])).toBeNull();
  });
});

describe('Method 1 class range probability mass', () => {
  it('scores 45 and selects warm even though digit 2 is most probable', () => {
    const probabilities = [0.03, 0.30, 0.02, 0.15, 0.20, 0.10, 0.05, 0.05, 0.10];
    const fromTokens = scoreDigit(probabilities.map((p, d) => tok(String(d + 1), p)))!;
    for (const r of [scoreFromDigits(probabilities), fromTokens]) {
      expect(r.topDigit).toBe(2);
      expect(r.classPredicted).toBe('warm');
      expect(r.score).toBeCloseTo(45, 10);
      expect(r.classRangeMass).toBeCloseTo(0.45, 10);
      expect(r.classProbs.cold).toBeCloseTo(0.35);
      expect(r.classProbs.warm).toBeCloseTo(0.45);
      expect(r.classProbs.hot).toBeCloseTo(0.20);
      expect(r).not.toHaveProperty('margin');
    }
  });
  it('adds the entire cold range after removing weaker duplicates', () => {
    const r = scoreDigit([tok('1',0.15),tok('2',0.2),tok(' 2',0.1),tok('3',0.15),tok('9',0.4)])!;
    expect(r.classPredicted).toBe('cold');
    expect(r.score).toBeCloseTo(100 * 0.5 / 0.9);
    expect(r.classProbs.warm).toBe(0);
    expect(r.classProbs.hot).toBeCloseTo(0.4 / 0.9);
  });
  it('sums fixed ranges even for very small log probabilities', () => {
    const r = scoreDigit(['3','4','6','7'].map(token => ({ token, logprob: -1000 })))!;
    expect(r.classProbs).toEqual({ cold: 0.25, warm: 0.5, hot: 0.25 });
    expect(r.classRangeMass).toBe(0.5);
    expect(r.score).toBe(50);
  });
  it('rejects absent, invalid and unnormalized saved distributions', () => {
    for (const probs of [[], Array(9).fill(0), Array(9).fill(NaN), Array(9).fill(1), Array(10).fill(0.1)]) {
      expect(() => scoreFromDigits(probs)).toThrow(/invalid/);
    }
  });
});

describe('ABC argmax and class range probability mass', () => {
  it('normalises over A/B/C only', () => {
    const d = extractAbcDistribution([tok('A', 0.2), tok('B', 0.3), tok('C', 0.1), tok('X', 0.4)]);
    expect(d.pA + d.pB + d.pC).toBeCloseTo(1, 10);
  });
  it('picks argmax as class', () => {
    const r = abcFromLogprobs([tok('A', 0.1), tok('B', 0.2), tok('C', 0.7)]);
    expect(r.classPredicted).toBe('hot');
    expect(r.classRangeMass).toBeCloseTo(0.7, 6);
  });
  it('order "cba" flips A and C mappings', () => {
    const r = abcFromLogprobs([tok('A', 0.7), tok('B', 0.2), tok('C', 0.1)], 'cba');
    expect(r.classPredicted).toBe('hot');
    expect(r.pHot).toBeCloseTo(0.7, 6);
    expect(r.pCold).toBeCloseTo(0.1, 6);
  });
  it('assigns zero to missing letters before remapping', () => {
    const r = abcFromLogprobs([tok('B', 0.1), tok('C', 0.3), tok('X', 0.6)], 'cba');
    expect(r.pCold).toBeCloseTo(0.75);
    expect(r.pWarm).toBeCloseTo(0.25);
    expect(r.pHot).toBe(0);
    expect(r.classRangeMass).toBeCloseTo(0.75);
    expect(r.classPredicted).toBe('cold');
  });
  it('throws when no letter present', () => {
    expect(() => extractAbcDistribution([tok('5', 0.5), tok('a', 0.5)])).toThrow(/invalid.*no letter A\/B\/C/);
  });
});
