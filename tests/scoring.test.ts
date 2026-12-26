import { describe, it, expect } from 'vitest';
import {
  abcFromLogprobs, classify, decisionMargin, extractAbcDistribution, extractDigitDistribution,
  fuse, scoreDigit, scoreFromDigits
} from '../src/scoring';
import type { AbcResult, DigitResult, TopLogprob } from '../src/types';

const t = { low: 33, high: 66 };

function tok(token: string, p: number): TopLogprob {
  return { token, logprob: Math.log(p) };
}

describe('classify thresholds', () => {
  it('cold < 33', () => expect(classify(32.9, t)).toBe('cold'));
  it('warm at 33', () => expect(classify(33, t)).toBe('warm'));
  it('warm at 66', () => expect(classify(66, t)).toBe('warm'));
  it('hot > 66', () => expect(classify(66.01, t)).toBe('hot'));
  it('respects custom thresholds', () => {
    expect(classify(10, { low: 20, high: 50 })).toBe('cold');
    expect(classify(55, { low: 20, high: 50 })).toBe('hot');
  });
});

describe('normalized decision margin', () => {
  it.each([
    [67, 'hot', 1 / 34], [49.5, 'warm', 1], [0, 'cold', 1], [100, 'hot', 1],
    [33, 'warm', 0], [66, 'warm', 0]
  ] as const)('intent score %s', (score, expectedClass, margin) => {
    expect(classify(score, t)).toBe(expectedClass);
    expect(decisionMargin(score, t)).toBeCloseTo(margin, 10);
  });
  it('handles a zero-width warm interval and clamps to the unit interval', () => {
    expect(decisionMargin(50, { low: 50, high: 50 })).toBe(0);
    expect(decisionMargin(-1, t)).toBe(1);
    expect(decisionMargin(101, t)).toBe(1);
  });
});

describe('extractDigitDistribution', () => {
  it('normalises over digits, ignoring letters', () => {
    const probs = extractDigitDistribution([tok('5', 0.5), tok(' 7', 0.3), tok('A', 0.2)]);
    expect(probs.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(probs.filter(p => p === 0)).toHaveLength(8);
    expect(probs[5]).toBeCloseTo(0.5 / 0.8, 6);
    expect(probs[7]).toBeCloseTo(0.3 / 0.8, 6);
  });
  it('sums duplicate digits', () => {
    const probs = extractDigitDistribution([tok('3', 0.4), tok(' 3', 0.2)]);
    expect(probs[3]).toBeCloseTo(1, 10);
  });
  it('tolerates missing/invalid logprobs', () => {
    const top = [
      { token: '4', logprob: Math.log(0.6) },
      { token: '5', logprob: NaN as unknown as number },
      { token: '6', logprob: Math.log(0.4) }
    ];
    const probs = extractDigitDistribution(top);
    expect(probs[4] + probs[6]).toBeCloseTo(1, 10);
    expect(probs[5]).toBe(0);
  });
  it('throws when no digit present', () => {
    expect(() => extractDigitDistribution([tok('A', 0.5), tok('B', 0.5)])).toThrow(/invalid.*no digit/);
  });
});

describe('scoreFromDigits expectation', () => {
  it('score = 100 * E[d] / 9', () => {
    const probs = new Array(10).fill(0);
    probs[9] = 1;
    const r = scoreFromDigits(probs, t);
    expect(r.score).toBeCloseTo(100, 10);
    expect(r.classPredicted).toBe('hot');
  });
  it('class range probability mass uses fixed 0-3/4-6/7-9 ranges', () => {
    const probs = new Array(10).fill(0);
    probs[5] = 1;
    const r = scoreFromDigits(probs, t);
    expect(r.classPredicted).toBe('warm');  // score ~55.5
    expect(r.classRangeMass).toBeCloseTo(1, 10); // all mass in 4-6
  });
  it('threshold shift can move class away from digit range', () => {
    const probs = new Array(10).fill(0);
    probs[3] = 1;  // score ~33.3
    const r = scoreFromDigits(probs, { low: 20, high: 66 });
    expect(r.classPredicted).toBe('warm');   // threshold-defined
    expect(r.classRangeMass).toBeCloseTo(0, 10); // range 4-6 excludes digit 3
  });
});

describe('scoreDigit end-to-end', () => {
  it('sums fixed ranges even for very small probabilities', () => {
    const r = scoreDigit(['3', '4', '6', '7'].map(token => ({ token, logprob: -1000 })), t);
    expect(r.classProbs).toEqual({ cold: 0.25, warm: 0.5, hot: 0.25 });
    expect(Object.values(r.classProbs).reduce((sum, p) => sum + p, 0)).toBeCloseTo(1);
    expect(r.classRangeMass).toBe(0.5);
    expect(r.margin).toBeCloseTo(decisionMargin(100 * 5 / 9, t));
  });
  it('matches hand-computed expectation', () => {
    const r = scoreDigit([tok('4', 0.5), tok('6', 0.5)], t);
    expect(r.expectation).toBeCloseTo(5, 10);
    expect(r.score).toBeCloseTo(100 * 5 / 9, 10);
    expect(r.topDigit === 4 || r.topDigit === 6).toBe(true);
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

describe('fuse (fusion rules)', () => {
  const d: DigitResult = { margin: 4 / 34, classProbs: { cold: 0.2, warm: 0.2, hot: 0.6 }, score: 70, expectation: 7, topDigit: 7, probs: new Array(10).fill(0), classPredicted: 'hot', classRangeMass: 0.6 };
  const a: AbcResult = { pCold: 0.1, pWarm: 0.2, pHot: 0.7, classPredicted: 'hot', classRangeMass: 0.7 };
  const aCold: AbcResult = { pCold: 0.8, pWarm: 0.1, pHot: 0.1, classPredicted: 'cold', classRangeMass: 0.8 };

  it('agreement: agree + gap 0', () => {
    const f = fuse(d, a, 'agreement');
    expect(f.agree).toBe(true);
    expect(f.gap).toBe(0);
    expect(f.finalClass).toBe('hot');
  });
  it('agreement: disagreement → review', () => {
    const f = fuse(d, aCold, 'agreement');
    expect(f.agree).toBe(false);
    expect(f.gap).toBe(2);
    expect(f.finalClass).toBe('review');
  });
  it('digit rule: always picks method 1', () => {
    expect(fuse(d, aCold, 'digit').finalClass).toBe('hot');
  });
  it('highestClassRangeMass: picks the highest class range probability mass', () => {
    expect(fuse(d, { ...aCold, classRangeMass: d.classRangeMass }, 'highestClassRangeMass').finalClass).toBe('hot');
    expect(fuse(d, aCold, 'highestClassRangeMass').finalClass).toBe('cold'); // 0.8 > 0.6
  });
});
