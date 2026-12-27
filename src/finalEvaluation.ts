import { bootstrapCI, pairedBootstrapDiff } from './bootstrap';
import { fuseCascade, isFusionParams } from './fusion';
import { accuracy, auc, brier, confusionMatrix, ece, kappaQuadratic, macroF1, rawAgreement } from './metrics';
import { positionBias } from './positionBias';
import { CLASSES, CLASS_INDEX, type ClassName, type RowResult, type DigitResult, type AbcResult } from './types';

import { PROTOCOL } from './protocol';

// Replay each run at the same configured weight for paired scientific comparisons.
export const ARTICLE_CONFIG = Object.freeze({ w: PROTOCOL.w, seed: PROTOCOL.seed, resamples: PROTOCOL.resamples });
export type FinalEvaluationConfig = Partial<typeof ARTICLE_CONFIG>;
type Code = 0 | 1 | 2;
type Step = 'agreement' | 'softVote' | 'review';
type Id = string | number;
export interface EvaluationConversation {
  id: Id;
  human: Code | null;
  m1: Code;
  m2: Code;
  final: Code | 'review';
  step: Step;
  gap: number;
  // Optional evidence for replay and supporting analyses.
  digit?: DigitResult;
  abc?: AbcResult;
  m1Hot?: number;
  pHot?: number;
  human2?: Code | null;
  biasClass?: Code | null;
}

type Case = Omit<EvaluationConversation, 'human' | 'm1' | 'm2' | 'final' | 'human2' | 'biasClass'> & {
  human?: ClassName;
  human2?: ClassName;
  m1: ClassName;
  m2: ClassName;
  final: ClassName | 'review';
  biasClass?: ClassName;
  biasSampled: boolean;
};
type Labeled = Case & { human: ClassName };
type Compared = Labeled & { final: ClassName };
const finite = (x: number) => Number.isFinite(x) ? x : null;
const ratio = (n: number, total: number) => total ? n / total : null;

function asCase(row: RowResult | EvaluationConversation, w: number): Case[] {
  if ('status' in row) {
    const { digit, abc } = row;
    if (row.status !== 'ok' || !digit || !abc) return [];
    const result = fuseCascade(digit, abc, { w });
    if (result.gap === null) return [];
    return [{
      id: row.id, human: row.label, human2: row.label2, digit, abc,
      m1: digit.classPredicted, m2: abc.classPredicted, final: result.finalClass,
      gap: result.gap, m1Hot: digit.classProbs.hot, pHot: abc.pHot,
      step: result.step === 'contradiction' || result.step === 'missing' ? 'review' : result.step,
      biasSampled: !!row.biasStatus, biasClass: row.biasStatus === 'ok' ? row.biasClass : undefined
    }];
  }
  const { human, human2, m1, m2, final, biasClass, digit, abc } = row;
  if (![m1, m2, final === 'review' ? 0 : final, human ?? 0, human2 ?? 0, biasClass ?? 0]
      .every(code => Number.isInteger(code) && CLASSES[code]) ||
      row.gap !== Math.abs(m1 - m2) ||
      row.step !== (row.gap === 0 ? 'agreement' : row.gap === 1 ? 'softVote' : 'review') ||
      (row.gap === 2) !== (final === 'review') ||
      (row.gap === 0 && final !== m1) ||
      (digit && abc && fuseCascade(digit, abc, ARTICLE_CONFIG).finalClass !== (final === 'review' ? final : CLASSES[final])) ||
      (digit && digit.classPredicted !== CLASSES[m1]) ||
      (abc && abc.classPredicted !== CLASSES[m2])) {
    throw new Error(`Inconsistent classes, gap or review status in row ${row.id}.`);
  }
  if (row.gap === 1 && w !== ARTICLE_CONFIG.w && (!digit || !abc)) {
    throw new Error('Changing fusion weights requires both class probability distributions.');
  }
  const decision = digit && abc ? fuseCascade(digit, abc, { w }).finalClass : final === 'review' ? final : CLASSES[final];
  return [{
    ...row, human: human == null ? undefined : CLASSES[human], human2: human2 == null ? undefined : CLASSES[human2],
    m1: CLASSES[m1], m2: CLASSES[m2], final: decision,
    m1Hot: digit?.classProbs.hot ?? row.m1Hot, pHot: abc?.pHot ?? row.pHot,
    biasSampled: biasClass != null, biasClass: biasClass == null ? undefined : CLASSES[biasClass]
  }];
}

function counts(values: readonly ClassName[]) {
  const result = { cold: 0, warm: 0, hot: 0 };
  for (const value of values) result[value]++;
  return result;
}

const metrics = { macroF1, accuracy, weightedKappa: kappaQuadratic };
type Metric = keyof typeof metrics;

export function quality(truth: ClassName[], pred: ClassName[]) {
  return {
    macroF1: truth.length ? macroF1(truth, pred) : null,
    accuracy: finite(accuracy(truth, pred)), weightedKappa: finite(kappaQuadratic(truth, pred))
  };
}

function sampled(truth: ClassName[], pred: ClassName[], name: Metric) {
  const actual = new Array<ClassName>(truth.length);
  const predicted = new Array<ClassName>(truth.length);
  return (indices: Uint32Array) => {
    for (let i = 0; i < indices.length; i++) {
      actual[i] = truth[indices[i]];
      predicted[i] = pred[indices[i]];
    }
    return metrics[name](actual, predicted);
  };
}

/** Optional display diagnostics, keyed by the returned estimate without changing its schema. */
export type IntervalAudit = Map<object, { omitted: number; mean: number }>;

export function performance(truth: ClassName[], pred: ClassName[], coverage: number | null, audit?: IntervalAudit) {
  const point = quality(truth, pred);
  function estimate(name: Metric) {
    let omitted = 0;
    const { lo, hi, mean } = bootstrapCI(truth.length, sampled(truth, pred, name), ARTICLE_CONFIG.resamples, ARTICLE_CONFIG.seed,
      undefined, count => { omitted = count; });
    const estimate = { point: point[name], lo: finite(lo), hi: finite(hi) };
    audit?.set(estimate, { omitted, mean });
    return estimate;
  }
  return { n: truth.length, coverage, macroF1: estimate('macroF1'), accuracy: estimate('accuracy'),
    weightedKappa: estimate('weightedKappa') };
}

export function paired(truth: ClassName[], final: ClassName[], method: ClassName[], audit?: IntervalAudit) {
  const a = quality(truth, final);
  const b = quality(truth, method);
  function difference(name: Metric) {
    let omitted = 0;
    const { lo, hi, mean } = pairedBootstrapDiff(truth.length, sampled(truth, final, name),
      sampled(truth, method, name), ARTICLE_CONFIG.resamples, ARTICLE_CONFIG.seed, undefined, count => { omitted = count; });
    const point = a[name] === null || b[name] === null ? null : a[name] - b[name];
    const estimate = { point, lo: finite(lo), hi: finite(hi),
      excludesZero: Number.isFinite(lo) && Number.isFinite(hi) ? lo > 0 || hi < 0 : null };
    audit?.set(estimate, { omitted, mean });
    return estimate;
  }
  return { n: truth.length, macroF1: difference('macroF1'), accuracy: difference('accuracy'),
    weightedKappa: difference('weightedKappa') };
}

export function matrix(truth: ClassName[], pred: ClassName[]) {
  const raw = confusionMatrix(truth, pred);
  const normalized = raw.map(row => {
    const support = row.reduce((sum, n) => sum + n, 0);
    return row.map(n => ratio(n, support));
  });
  return { raw, normalized };
}

export function perClass(raw: number[][]) {
  return CLASSES.map((label, i) => {
    const support = raw[i].reduce((sum, n) => sum + n, 0);
    const predicted = raw.reduce((sum, row) => sum + row[i], 0);
    const tp = raw[i][i];
    return { label, precision: ratio(tp, predicted), recall: ratio(tp, support),
      f1: ratio(2 * tp, support + predicted) ?? 0, support };
  });
}

function distance(rows: Compared[]) {
  const totals = [0, 0, 0];
  for (const row of rows) totals[Math.abs(CLASS_INDEX[row.human] - CLASS_INDEX[row.final])]++;
  return ['exact', 'adjacent', 'distant'].map((distance, i) =>
    ({ distance, count: totals[i], share: ratio(totals[i], rows.length) }));
}

function changes(rows: Compared[], method: 'm1' | 'm2') {
  const changed: Id[] = [], corrected: Id[] = [], degraded: Id[] = [], stillWrong: Id[] = [];
  for (const row of rows) {
    if (row.final === row[method]) continue;
    changed.push(row.id);
    if (row.final === row.human) corrected.push(row.id);
    else if (row[method] === row.human) degraded.push(row.id);
    else stillWrong.push(row.id);
  }
  const group = (ids: Id[]) => ({ count: ids.length, ids });
  return { changed: group(changed), corrected: group(corrected), degraded: group(degraded), stillWrong: group(stillWrong) };
}

function hits(rows: Labeled[], system: 'm1' | 'final') {
  const correct = rows.filter(row => row[system] === row.human).length;
  return { n: rows.length, correct, accuracy: ratio(correct, rows.length) };
}

function behavior(rows: Case[], compared: Compared[]) {
  const gaps = [0, 1, 2].map(gap => ({ gap, count: rows.filter(r => r.gap === gap).length }));
  const steps = (['agreement', 'softVote', 'review'] as const).map(step =>
    ({ step, count: rows.filter(r => r.step === step).length }));
  return {
    agreementRate: ratio(gaps[0].count, rows.length), gaps, steps,
    byStep: steps.filter(s => s.step !== 'review').map(({ step }) => ({ step, ...hits(compared.filter(r => r.step === step), 'final') })),
    byGap: [0, 1].map(gap => ({ gap, ...hits(compared.filter(r => r.gap === gap), 'final') }))
  };
}

// A compact record can replay a stored soft vote only at its original weight.
function replay(row: Case, w: number) {
  if (row.digit && row.abc) return fuseCascade(row.digit, row.abc, { w }).finalClass;
  if (row.gap === 2) return 'review';
  if (row.gap === 0) return row.m1;
  return row.step === 'softVote' && w === ARTICLE_CONFIG.w ? row.final : null;
}

function sensitivity(rows: Case[], submitted: number, referenceWeight: number) {
  const reference = rows.map(row => row.final);
  const labeled = rows.filter(r => r.human && r.gap !== 2).length;
  const weights = new Set<number>([...PROTOCOL.sensitivityWeights, referenceWeight]);
  return [...weights].sort((a, b) => a - b).map(w => {
    const truth: ClassName[] = [], pred: ClassName[] = [];
    let changed = 0, classified = 0, missingVotes = 0;
    rows.forEach((row, i) => {
      const result = replay(row, w);
      if (result === 'review') return;
      classified++;
      if (result === null || reference[i] === null) missingVotes++;
      else if (result !== reference[i]) changed++;
      if (row.human && result !== null) {
        truth.push(row.human);
        pred.push(result);
      }
    });
    // Never report quality on an arbitrary subset with missing votes.
    const estimates = pred.length === labeled ? quality(truth, pred) : quality([], []);
    return { w, n: labeled, missingVotes,
      ...estimates,
      coverage: ratio(classified, submitted), validCoverage: ratio(classified, rows.length), changed: missingVotes ? null : changed };
  });
}

function supporting(rows: Case[], labeled: Labeled[], inputs: readonly (RowResult | EvaluationConversation)[]) {
  function agreement(a: ClassName[], b: ClassName[]) {
    return { n: a.length, agreementRate: finite(rawAgreement(a, b)), weightedKappa: finite(kappaQuadratic(a, b)) };
  }
  const raters = labeled.filter(r => r.human2);
  const pairedOrders = rows.filter(r => r.biasClass);
  const orders = inputs.every((r): r is RowResult => 'status' in r) ? positionBias(inputs) : null;
  const binary = labeled.filter(r => r.final !== 'review' && Number.isFinite(r.m1Hot) && Number.isFinite(r.pHot));
  const hot = binary.map(r => r.human === 'hot' ? 1 : 0);
  function hotMetrics(scores: number[]) {
    return { n: hot.length, auc: finite(auc(scores, hot)), brier: finite(brier(scores, hot)), ece: finite(ece(scores, hot, 10)) };
  }
  return {
    interAnnotator: agreement(raters.map(r => r.human), raters.map(r => r.human2!)),
    positionBias: orders ? { sampleCount: orders.sampleCount, n: orders.pairCount,
      agreementRate: orders.agreementRate, weightedKappa: orders.kappaQuadratic } :
      { sampleCount: rows.filter(r => r.biasSampled).length,
        ...agreement(pairedOrders.map(r => r.m2), pairedOrders.map(r => r.biasClass!)) },
    hotSupport: hot.filter(Boolean).length,
    hot: { m1: hotMetrics(binary.map(r => r.m1Hot!)), m2: hotMetrics(binary.map(r => r.pHot!)) }
  };
}

/** All comparisons use the same labeled, classified conversations in input order. */
export function computeFinalEvaluation(inputs: readonly (RowResult | EvaluationConversation)[], config: FinalEvaluationConfig = {}, audit?: IntervalAudit) {
  const w = config.w ?? ARTICLE_CONFIG.w;
  if (!isFusionParams({ w })) throw new Error('Choose a weight from 0 to 1.');
  for (const key of ['seed', 'resamples'] as const) {
    if (config[key] !== undefined && config[key] !== ARTICLE_CONFIG[key]) throw new Error(`Fixed evaluation requires ${key} = ${ARTICLE_CONFIG[key]}.`);
  }
  const rows = inputs.flatMap(row => asCase(row, w));
  const labeled = rows.filter((r): r is Labeled => !!r.human);
  const classified = rows.filter((r): r is Case & { final: ClassName } => r.final !== 'review');
  const compared = labeled.filter((r): r is Compared => r.final !== 'review');
  const truth = compared.map(r => r.human);
  const m1 = compared.map(r => r.m1), m2 = compared.map(r => r.m2), final = compared.map(r => r.final);
  const support = counts(truth);
  const majority = truth.length ? CLASSES.reduce((a, b) => support[b] > support[a] ? b : a) : null;
  const full = ratio(rows.length, inputs.length);
  const coverage = ratio(classified.length, inputs.length);
  const validCoverage = ratio(classified.length, rows.length);
  const matrices = { m1: matrix(truth, m1), m2: matrix(truth, m2), final: matrix(truth, final) };
  const overall = {
    m1: performance(truth, m1, full, audit), m2: performance(truth, m2, full, audit),
    final: { ...performance(truth, final, coverage, audit), validCoverage },
    majority: performance(truth, majority ? truth.map(() => majority) : [], majority ? full : null, audit)
  };
  // Retain the existing standalone denominators for reporting historical figures.
  const allTruth = labeled.map(r => r.human);
  const standalone = (method: 'm1' | 'm2') => allTruth.length === truth.length ? overall[method] :
    performance(allTruth, labeled.map(r => r[method]), full, audit);
  return {
    metadata: { ...ARTICLE_CONFIG, w, submitted: inputs.length, n: rows.length, excluded: inputs.length - rows.length, labeledCount: labeled.length,
      compared: compared.length, reviews: rows.length - classified.length, majority, intervalLevel: 1 - PROTOCOL.alpha },
    distributions: { human: counts(allTruth), m1: counts(rows.map(r => r.m1)), m2: counts(rows.map(r => r.m2)),
      final: counts(classified.map(r => r.final)) },
    overall, standalone: { m1: standalone('m1'), m2: standalone('m2'), final: overall.final },
    matrices, perClass: perClass(matrices.final.raw), distance: distance(compared),
    paired: { m1: paired(truth, final, m1, audit), m2: paired(truth, final, m2, audit) },
    cascade: behavior(rows, compared), changes: { m1: changes(compared, 'm1'), m2: changes(compared, 'm2') },
    sensitivity: sensitivity(rows, inputs.length, w),
    supporting: supporting(rows, labeled, inputs)
  };
}

export type FinalEvaluation = ReturnType<typeof computeFinalEvaluation>;
