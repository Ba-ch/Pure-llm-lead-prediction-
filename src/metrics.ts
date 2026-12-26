import type { ClassName } from './types';
import { CLASSES, CLASS_INDEX } from './types';

/** Binary AUC (ROC) using the Mann-Whitney U formulation with tie correction. */
export function auc(scores: readonly number[], labels: readonly (0 | 1)[]): number {
  if (scores.length !== labels.length) throw new Error("longueur scores ≠ labels");
  const n = scores.length;
  if (n === 0) return NaN;
  const pos = labels.filter(l => l === 1).length;
  const neg = n - pos;
  if (pos === 0 || neg === 0) return NaN;

  const idx = scores.map((s, i) => ({ s, l: labels[i], i }));
  idx.sort((a, b) => a.s - b.s);

  // Average ranks for ties.
  const ranks = new Array<number>(n);
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && idx[j + 1].s === idx[i].s) j++;
    const avg = (i + j + 2) / 2; // 1-indexed mean rank
    for (let k = i; k <= j; k++) ranks[k] = avg;
    i = j + 1;
  }
  let sumRanksPos = 0;
  for (let k = 0; k < n; k++) if (idx[k].l === 1) sumRanksPos += ranks[k];
  return (sumRanksPos - (pos * (pos + 1)) / 2) / (pos * neg);
}

/** Brier score for binary targets. */
export function brier(probs: readonly number[], labels: readonly (0 | 1)[]): number {
  if (probs.length !== labels.length) throw new Error("longueur probs ≠ labels");
  if (probs.length === 0) return NaN;
  let s = 0;
  for (let i = 0; i < probs.length; i++) {
    const d = probs[i] - labels[i];
    s += d * d;
  }
  return s / probs.length;
}

/** Expected calibration error with equal-width bins. */
export function ece(probs: readonly number[], labels: readonly (0 | 1)[], nBins = 10): number {
  if (probs.length !== labels.length) throw new Error("longueur probs ≠ labels");
  const n = probs.length;
  if (n === 0) return NaN;
  const bins = Array.from({ length: nBins }, () => ({ n: 0, probabilitySum: 0, hits: 0 }));
  for (let i = 0; i < n; i++) {
    const p = Math.min(0.9999999, Math.max(0, probs[i]));
    const b = Math.min(nBins - 1, Math.floor(p * nBins));
    bins[b].n++;
    bins[b].probabilitySum += p;
    bins[b].hits += labels[i];
  }
  let e = 0;
  for (const b of bins) {
    if (b.n === 0) continue;
    const meanProbability = b.probabilitySum / b.n;
    const acc = b.hits / b.n;
    e += (b.n / n) * Math.abs(meanProbability - acc);
  }
  return e;
}

/** Points for a reliability diagram. */
export function reliability(
  probs: readonly number[], labels: readonly (0 | 1)[], nBins = 10
): { meanProbability: number; accuracy: number; count: number }[] {
  const bins = Array.from({ length: nBins }, () => ({ n: 0, probabilitySum: 0, hits: 0 }));
  for (let i = 0; i < probs.length; i++) {
    const p = Math.min(0.9999999, Math.max(0, probs[i]));
    const b = Math.min(nBins - 1, Math.floor(p * nBins));
    bins[b].n++;
    bins[b].probabilitySum += p;
    bins[b].hits += labels[i];
  }
  return bins.map(b => ({
    meanProbability: b.n ? b.probabilitySum / b.n : 0,
    accuracy: b.n ? b.hits / b.n : 0,
    count: b.n
  }));
}

/** Confusion matrix (rows = true, cols = predicted) in CLASSES order. */
export function confusionMatrix(
  truth: readonly ClassName[], pred: readonly ClassName[]
): number[][] {
  const m = [[0,0,0],[0,0,0],[0,0,0]];
  for (let i = 0; i < truth.length; i++) {
    m[CLASS_INDEX[truth[i]]][CLASS_INDEX[pred[i]]]++;
  }
  return m;
}

export function accuracy(truth: readonly ClassName[], pred: readonly ClassName[]): number {
  if (!truth.length) return NaN;
  let ok = 0;
  for (let i = 0; i < truth.length; i++) if (truth[i] === pred[i]) ok++;
  return ok / truth.length;
}

/** Macro-F1 over the three classes. Classes with no support contribute 0. */
export function macroF1(truth: readonly ClassName[], pred: readonly ClassName[]): number {
  const cm = confusionMatrix(truth, pred);
  let sum = 0;
  for (let c = 0; c < 3; c++) {
    const tp = cm[c][c];
    const fn = cm[c][0] + cm[c][1] + cm[c][2] - tp;
    const fp = cm[0][c] + cm[1][c] + cm[2][c] - tp;
    const prec = tp + fp === 0 ? 0 : tp / (tp + fp);
    const rec  = tp + fn === 0 ? 0 : tp / (tp + fn);
    const f1 = prec + rec === 0 ? 0 : (2 * prec * rec) / (prec + rec);
    sum += f1;
  }
  return sum / 3;
}

/**
 * Cohen's kappa with quadratic weights for 3 ordered classes.
 * w_ij = 1 - ((i-j)^2 / (K-1)^2), so observed agreement is sum w_ij * p_ij.
 */
export function kappaQuadratic(
  a: readonly ClassName[], b: readonly ClassName[]
): number {
  if (a.length !== b.length) throw new Error("longueur a ≠ b");
  const K = 3;
  const n = a.length;
  if (n === 0) return NaN;
  const cm = confusionMatrix(a, b);
  const rows = cm.map(r => r.reduce((s, x) => s + x, 0));
  const cols = [0, 1, 2].map(j => cm[0][j] + cm[1][j] + cm[2][j]);
  const denom = (K - 1) ** 2;
  let num = 0, den = 0;
  for (let i = 0; i < K; i++) {
    for (let j = 0; j < K; j++) {
      const w = 1 - ((i - j) ** 2) / denom;
      const obs = cm[i][j] / n;
      const exp = (rows[i] * cols[j]) / (n * n);
      num += w * obs;
      den += w * exp;
    }
  }
  if (den >= 1) return NaN;
  return (num - den) / (1 - den);
}

/** Raw agreement between two annotators. */
export function rawAgreement(a: readonly ClassName[], b: readonly ClassName[]): number {
  if (a.length !== b.length) throw new Error("longueur a ≠ b");
  if (!a.length) return NaN;
  let ok = 0;
  for (let i = 0; i < a.length; i++) if (a[i] === b[i]) ok++;
  return ok / a.length;
}

export { CLASSES };
