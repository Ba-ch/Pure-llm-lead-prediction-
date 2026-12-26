import { evaluateCascade, type Evaluation } from './evaluation';
import { evaluateAblations, withMassRequirement } from './ablation';
import { ARTICLE_CONFIG, type FinalEvaluation } from './finalEvaluation';
import { fuseCascade } from './fusion';
import type { RowResult, ClassName } from './types';

export interface RunGroup {
  dataset: string;
  provider: string;
  model: string;
  rows: RowResult[];
}

/** Partition each import separately. Even repeated uploads of the same file remain distinct runs. */
export function groupRuns(sets: readonly (readonly RowResult[])[]) {
  return sets.flatMap((rows, index) => {
    const groups = new Map<string, RunGroup>();
    const known = new Map(rows.flatMap(row => row.run ? [[JSON.stringify(row.run), row.run] as const] : []));
    for (const row of rows) {
      const run = row.run ?? (row.status !== 'ok' && known.size === 1 ? [...known.values()][0] : undefined);
      const dataset = run?.dataset || `Unnamed dataset · run ${index + 1}`;
      const provider = run?.provider ?? 'Unknown provider';
      const model = run?.model ?? 'Unknown model';
      const key = JSON.stringify([dataset, provider, model, run?.fusionParams, run?.mu, run?.thresholds, run?.abcOrder]);
      const group: RunGroup = groups.get(key) ?? { dataset, provider, model, rows: [] };
      group.rows.push(row);
      groups.set(key, group);
    }
    return Array.from(groups.values());
  });
}

export function providerComparison(groups: RunGroup[], selected: RunGroup) {
  const peers = groups.filter(g => g.dataset === selected.dataset);
  if (new Set(peers.map(g => g.provider)).size < 2) return [];
  const maps = peers.map(g => {
    const map = new Map<string, RowResult>();
    const seen = new Set<string>();
    for (const row of g.rows) {
      if (seen.has(row.id)) { map.delete(row.id); continue; }
      seen.add(row.id);
      if (row.status === 'ok' && row.label && row.digit && row.abc &&
          fuseCascade(row.digit, row.abc, ARTICLE_CONFIG).finalClass !== 'review') map.set(row.id, row);
    }
    return map;
  });
  const ids = [...maps[0].keys()].filter(id => {
    const text = new Set<string>();
    for (const map of maps) {
      const row = map.get(id);
      if (!row || row.label !== maps[0].get(id)!.label) return false;
      if (row.textAnonymised) text.add(row.textAnonymised);
    }
    return text.size <= 1;
  });
  if (!ids.length) return [];
  return peers.map(({provider, model}, i) => {
    const { macroF1, accuracy, weightedKappa } = evaluateCascade(ids.map(id => maps[i].get(id)!), ARTICLE_CONFIG);
    return { provider, model, runNumber: i + 1, n: ids.length, macroF1, accuracy, weightedKappa };
  });
}

type Prediction = ClassName | 'review';
export function equalPredictions(vectors: Record<string, Prediction[]>) {
  const names = Object.keys(vectors);
  return names.flatMap((a, i) => names.slice(i + 1).filter(b =>
    vectors[a].length && vectors[a].length === vectors[b].length &&
    vectors[a].every((value, j) => value === vectors[b][j])
  ).map(b => `${a} gives the same predictions as ${b}.`));
}

export function ablationReport(rows: readonly RowResult[], params: FinalEvaluation['metadata']) {
  const valid = rows.filter(r => r.status === 'ok' && r.abc && r.digit);
  const saved = valid[0]?.run;
  const config = saved?.fusionParams ?? params;
  const mu = saved?.mu ?? params.mu;
  const metrics = evaluateAblations(valid, config, mu);
  const variants: [string, Evaluation, (r: RowResult) => Prediction][] = [
    ['Fixed cascade', evaluateCascade(valid, config), r => fuseCascade(r.digit, r.abc, config).finalClass],
    ['Method 1 alone', metrics.method1, r => r.digit!.classPredicted],
    ['Method 2 alone', metrics.method2, r => r.abc!.classPredicted],
    ['Without soft voting', metrics.withoutSoftVoting, r => fuseCascade(r.digit, r.abc, config, { softVoting: false }).finalClass],
    ['Without review', metrics.withoutReview, r => fuseCascade(r.digit, r.abc, config, { review: false }).finalClass],
    ['Mass requirement', metrics.massRequirement, r => withMassRequirement(r, config, mu).finalClass]
  ];
  const vectors = Object.fromEntries(variants.map(([name, , predict]) => [name, valid.map(predict)]));
  return {
    notes: [...(config.tau !== params.tau || config.w !== params.w || mu !== params.mu
      ? ['Ablations use the saved scoring settings listed in Evaluation methods and parameters.'] : []), ...equalPredictions(vectors)],
    rows: variants.map(([variant, m]) => ({ variant, n: m.labeled, classified: m.classified, coverage: m.coverage,
      macroF1: m.macroF1, accuracy: m.accuracy, weightedKappa: m.weightedKappa }))
  };
}
