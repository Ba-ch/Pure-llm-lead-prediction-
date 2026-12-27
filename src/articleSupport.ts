import { fuseCascade } from './fusion';
import { bootstrapCI, pairedBootstrapDiff } from './bootstrap';
import { auc, brier, ece, macroF1, reliability } from './metrics';
import { decimal } from './articleConfig';
import type { FinalEvaluation } from './finalEvaluation';
import type { RowResult } from './types';
import { FIELD_HELP } from './fieldHelp';

/** Use the same labeled automatic decisions as the main comparisons. */
export function supportingIntervals(rows: readonly RowResult[], r: FinalEvaluation) {
  const labeled = rows.filter(row => row.status === 'ok' && row.label && row.digit && row.abc &&
    fuseCascade(row.digit, row.abc, r.metadata).finalClass !== 'review');
  const truth = labeled.map(row => row.label!);
  const y = truth.map(c => c === 'hot' ? 1 : 0);
  const values = { m1: labeled.map(row => row.digit!.classProbs.hot), m2: labeled.map(row => row.abc!.pHot) };
  const predictions = { m1: labeled.map(row => row.digit!.classPredicted), m2: labeled.map(row => row.abc!.classPredicted) };
  const indexed = <T>(v: T[], idx: Uint32Array) => Array.from(idx, i => v[i]);
  const { resamples, seed } = r.metadata;
  const metrics = { auc, brier, ece };
  const notes: string[] = [];
  const hot = (['m1','m2'] as const).map(key => {
    const system = FIELD_HELP[key === 'm1' ? 'digit' : 'abc'].label;
    const data = r.supporting.hot[key];
    function estimate(metric: keyof typeof metrics) {
      const { lo, hi } = bootstrapCI(y.length, idx => metrics[metric](indexed(values[key], idx), indexed(y, idx)),
        resamples, seed, undefined, omitted => {
          if (omitted) notes.push(`${system} · ${FIELD_HELP[metric].label} omitted ${omitted} undefined bootstrap draws.`);
        });
      const point = data[metric];
      return point === null ? null : `${decimal(point)} [${decimal(lo)}, ${decimal(hi)}]`;
    }
    return { system, support: y.filter(Boolean).length, n: y.length, auc: estimate('auc'), brier: estimate('brier'), ece: estimate('ece') };
  });
  const paired = (['auc','macroF1'] as const).map(metric => {
    const stat = (key: 'm1' | 'm2') => (idx: Uint32Array) => metric === 'auc'
      ? auc(indexed(values[key],idx), indexed(y,idx)) : macroF1(indexed(truth,idx), indexed(predictions[key],idx));
    let omitted = 0;
    const { mean, lo, hi } = pairedBootstrapDiff(y.length, stat('m1'), stat('m2'), resamples, seed, undefined, count => { omitted = count; });
    const finite = (v: number) => Number.isFinite(v) ? v : null;
    return { metric: FIELD_HELP[metric].label, bootstrapMean: finite(mean), lo: finite(lo), hi: finite(hi), omitted };
  }).filter(row => row.bootstrapMean !== null);
  const calibration = (['m1','m2'] as const).flatMap(key => reliability(values[key], y).filter(p => p.count)
    .map(point => ({ system: FIELD_HELP[key === 'm1' ? 'digit' : 'abc'].label, ...point })));
  return { hot, notes, paired, calibration };
}
