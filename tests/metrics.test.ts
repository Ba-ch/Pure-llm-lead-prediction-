import { describe, it, expect } from 'vitest';
import { accuracy, auc, brier, confusionMatrix, ece, kappaQuadratic, macroF1 } from '../src/metrics';
import type { ClassName } from '../src/types';

describe('auc', () => {
  it('perfect separation = 1', () => {
    expect(auc([0.1, 0.2, 0.3, 0.9, 0.95], [0, 0, 0, 1, 1])).toBeCloseTo(1, 10);
  });
  it('reversed separation = 0', () => {
    expect(auc([0.9, 0.95, 0.1, 0.2, 0.3], [0, 0, 1, 1, 1])).toBeCloseTo(0, 10);
  });
  it('tied scores get average ranks', () => {
    // 2 pos, 2 neg, all same score → AUC should be 0.5
    expect(auc([0.5, 0.5, 0.5, 0.5], [1, 0, 1, 0])).toBeCloseTo(0.5, 10);
  });
  it('NaN when only one class', () => {
    expect(auc([0.1, 0.2], [1, 1])).toBeNaN();
  });
});

describe('brier', () => {
  it('zero for perfect probabilities', () => {
    expect(brier([1, 0, 1, 0], [1, 0, 1, 0])).toBeCloseTo(0, 10);
  });
  it('one for inverse probabilities', () => {
    expect(brier([0, 1, 0, 1], [1, 0, 1, 0])).toBeCloseTo(1, 10);
  });
});

describe('ece', () => {
  it('zero when probs = labels (mean probability matches accuracy per bin)', () => {
    // bin 0 (p=0): acc=0; bin 9 (p≈1): acc=1 → |mean probability - acc| = 0 in every used bin.
    const probs = [0, 0, 1, 1];
    const labels: (0|1)[] = [0, 0, 1, 1];
    // The 0.9999999 clamp in ece() introduces a ~1e-7 gap when p=1; small enough.
    expect(ece(probs, labels, 10)).toBeCloseTo(0, 5);
  });
  it('known value for a simple split', () => {
    // bin 1 (0.1–0.2) has [0,0], mean probability 0.15 → gap 0.15
    // bin 8 (0.8–0.9) has [1,1], mean probability 0.85 → gap 0.15
    // ECE = 0.5*0.15 + 0.5*0.15 = 0.15
    const probs = [0.15, 0.15, 0.85, 0.85];
    const labels: (0|1)[] = [0, 0, 1, 1];
    expect(ece(probs, labels, 10)).toBeCloseTo(0.15, 10);
  });
});

describe('confusion matrix / accuracy', () => {
  it('accuracy counts matches', () => {
    const t: ClassName[] = ['cold', 'warm', 'hot'];
    const p: ClassName[] = ['cold', 'warm', 'cold'];
    expect(accuracy(t, p)).toBeCloseTo(2/3, 10);
    expect(confusionMatrix(t, p)).toEqual([[1,0,0],[0,1,0],[1,0,0]]);
  });
});

describe('macroF1', () => {
  it('= 1 for perfect prediction', () => {
    const t: ClassName[] = ['cold','cold','warm','hot'];
    expect(macroF1(t, t)).toBeCloseTo(1, 10);
  });
  it('known tiny case', () => {
    // truth cold cold warm hot, pred cold warm warm hot
    const t: ClassName[] = ['cold','cold','warm','hot'];
    const p: ClassName[] = ['cold','warm','warm','hot'];
    // cold: TP=1 FP=0 FN=1 → P=1 R=0.5 F1=2/3
    // warm: TP=1 FP=1 FN=0 → P=0.5 R=1 F1=2/3
    // hot:  TP=1 FP=0 FN=0 → F1=1
    expect(macroF1(t, p)).toBeCloseTo((2/3 + 2/3 + 1) / 3, 6);
  });
});

describe('kappaQuadratic', () => {
  it('= 1 for perfect agreement', () => {
    const a: ClassName[] = ['cold','warm','hot','cold','hot'];
    expect(kappaQuadratic(a, a)).toBeCloseTo(1, 10);
  });
  it('< 1 for partial disagreement', () => {
    const a: ClassName[] = ['cold','warm','hot','cold','hot'];
    const b: ClassName[] = ['cold','warm','warm','cold','hot'];
    const k = kappaQuadratic(a, b);
    expect(k).toBeLessThan(1);
    expect(k).toBeGreaterThan(0);
  });
  it('penalises distant errors more than adjacent ones', () => {
    // Truth must vary across classes so expected agreement < 1 and kappa is defined.
    const a: ClassName[] = ['cold','cold','warm','warm','hot','hot'];
    const close: ClassName[] = ['cold','warm','warm','warm','hot','hot']; // cold→warm
    const far:   ClassName[] = ['cold','hot', 'warm','warm','hot','hot']; // cold→hot
    expect(kappaQuadratic(a, close)).toBeGreaterThan(kappaQuadratic(a, far));
  });
});

it('quadratic weighted Cohen’s kappa gives partial credit for an adjacent class', () => {
  expect(kappaQuadratic(['cold', 'warm', 'hot'], ['cold', 'hot', 'hot'])).toBeCloseTo(0.8, 10);
});
