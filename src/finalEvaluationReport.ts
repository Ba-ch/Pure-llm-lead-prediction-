import { decimal, percent, missingClass, missingPrediction, rareNote, SMALL_SAMPLE_N } from './articleConfig';
import { supportingIntervals } from './articleSupport';
import { ablationReport, providerComparison, type RunGroup } from './articleRuns';
import type { FinalEvaluation, IntervalAudit } from './finalEvaluation';
import { CLASSES } from './types';
import { FIELD_HELP } from './fieldHelp';

export type Cell = string | number | boolean | null | (string | number)[];
export type TableRow = Record<string, Cell>;
export interface ReportTable {
  id: string;
  title: string;
  columns: string[];
  rows: TableRow[];
  n: number;
  section: 'main' | 'support' | 'providers' | 'download';
  notes: string[];
  matrix?: keyof FinalEvaluation['matrices'];
  view?: 'raw' | 'normalized';
}
export interface ReportContext {
  group: RunGroup;
  peers: RunGroup[];
  audit: IntervalAudit;
}
export const measures = ['macroF1', 'accuracy', 'weightedKappa'] as const;
const methods = ['m1', 'm2'] as const;
const systems = [...methods, 'final'] as const;
export const names = { human: 'Human', m1: 'Method 1', m2: 'Method 2', final: 'Final class', majority: 'Majority baseline' };
const measureLabel = (key: string) => FIELD_HELP[key].label;
const onlyDescriptive = 'Descriptive only, not used to select parameters.';
const classes = ([coldValue, warmValue, hotValue]: (number | null)[]) => ({ coldValue, warmValue, hotValue });

export function reportNotes(r: FinalEvaluation, group?: RunGroup) {
  const m = r.metadata;
  const notes: string[] = [];
  if (m.compared && m.compared < SMALL_SAMPLE_N) notes.push(`Small sample (n = ${m.compared}). Estimates and intervals may be unstable.`);
  if (m.reviews) notes.push(`Sent to review (n = ${m.reviews}). Reviewed cases stay in the coverage denominator and are excluded from final class quality metrics.`);
  if (m.n > m.labeledCount) notes.push(`Unlabeled conversations (n = ${m.n - m.labeledCount}) contribute to prediction counts, coverage, step and gap counts, and sensitivity change counts where available. Quality metrics use human labels.`);
  if (m.n) notes.push('Method 1 sums digit probabilities within 1–3 (cold), 4–6 (warm) and 7–9 (hot). The largest total determines the class and its percentage is the score.');
  if (m.n) notes.push(`Matching classes are kept. Opposite classes go to review. Neighboring classes use a soft vote with Method 1 weight w = ${m.w} and Method 2 weight ${decimal(1 - m.w)}.`);
  if (m.submitted) notes.push(`Global coverage uses all ${m.submitted} submitted conversations, including ${m.excluded} invalid or failed rows. Valid-case coverage uses the ${m.n} successful pairs.`);
  const run = group?.rows.find(row => row.run)?.run;
  const versions = new Set(group?.rows.flatMap(row => [row.digitModelVersion, row.abcModelVersion]).filter(Boolean));
  if (versions.size) notes.push(`Model identifiers returned by the provider · ${[...versions].join(', ')}.`);
  if (run?.scoringVersion) notes.push(`Scoring ${run.scoringVersion} · temperature ${run.temperature} · candidate counts M1 ${run.top_logprobs}, M2 ${run.abcTopLogprobs ?? run.top_logprobs} · order ${run.abcOrder} · bias seed ${run.biasSeed ?? 'unrecorded'}.`);
  if (run?.digitPromptHash && run.abcPromptHash) notes.push(`Prompt fingerprints (SHA-256) · Method 1 ${run.digitPromptHash} · Method 2 ${run.abcPromptHash}.`);
  if (run && run.fusionParams.w !== m.w) {
    notes.push(`The saved scoring weight was ${run.fusionParams.w}. This report uses the evaluation weight shown above.`);
  }
  if (group?.rows.some(row => row.fusionWeightOverride !== undefined)) {
    notes.push('The fusion weights were adjusted on Results. Treat this comparison as exploratory.');
  }
  if (m.labeledCount) notes.push(`${m.intervalLevel * 100}% percentile intervals use ${m.resamples} bootstrap draws with seed ${m.seed}. Estimates are observed scores. Paired comparisons use identical sampled indices. Cohen’s kappa uses quadratic weights. Classes with no support or predictions contribute zero to macro-F1.`);
  if (m.compared) notes.push(`Shared comparisons use ${m.compared} labeled, classified conversations. The majority baseline predicts ${m.majority}, the most frequent human label on these rows, for every draw. Ties follow ${CLASSES.join(', ')} order.`);
  if (r.supporting.hot.m1.n) notes.push('Hot detection uses the sum of digit probabilities from 7 to 9 for Method 1 and the hot probability for Method 2 on labeled automatic decisions.');
  return notes;
}

export function sensitivitySummary(r: FinalEvaluation) {
  const grid = r.sensitivity;
  if (grid.length < 2) return [];
  const fixed = grid.find(row => row.w === r.metadata.w);
  return ([...measures, 'changed'] as const).flatMap(key => {
    const values = grid.map(row => row[key]).filter((v): v is number => v !== null);
    if (!values.length) return [];
    const minimum = Math.min(...values), maximum = Math.max(...values);
    const reference = fixed?.[key] ?? null;
    const location = reference === null ? null : reference === minimum || reference === maximum ? 'On edge' : 'Inside';
    return [{ metric: measureLabel(key), minimum, maximum, spread: maximum - minimum, reference, location }];
  });
}

/** Single ordered table list shared by the screen, the individual files and both manuscripts. */
export function reportTables(r: FinalEvaluation, context?: ReportContext): ReportTable[] {
  const m = r.metadata;
  const tables: ReportTable[] = [];
  let section: ReportTable['section'] = 'main';
  function add(id: string, title: string, n: number, rows: TableRow[], notes: string[] = [], options: Partial<ReportTable> = {}) {
    if (!n || !rows.length) return;
    const columns = Object.keys(rows[0]).filter(c => c !== 'coverage' || rows.some(row => typeof row.coverage === 'number' && row.coverage < 1));
    tables.push({ id, title, n, rows, columns, section, notes, ...options });
  }
  const distribution = (['human', ...systems] as const).map(key => ({
    system: names[key], n: key === 'human' ? m.labeledCount : key === 'final' ? m.n - m.reviews : m.n,
    ...classes(CLASSES.map(c => r.distributions[key][c]))
  }));
  add('distributions', 'Class distributions', m.n, distribution.filter(row => row.n > 0));
  if (m.excluded || m.reviews) {
    add('coverage', 'Automatic classification coverage', m.submitted, [{
      submitted: m.submitted, excluded: m.excluded, reviews: m.reviews, classified: m.n - m.reviews,
      coverage: r.overall.final.coverage, validCoverage: r.overall.final.validCoverage
    }]);
  }
  const level = m.intervalLevel * 100;
  const interval = (v: FinalEvaluation['overall']['m1']['accuracy']) =>
    v.point === null ? null : `${decimal(v.point)} [${v.lo === null ? '—' : decimal(v.lo)}, ${v.hi === null ? '—' : decimal(v.hi)}]`;
  function performance(id: string, title: string, keys: (keyof typeof r.overall)[], shared: boolean) {
    const notes: string[] = [];
    const rows: TableRow[] = [];
    for (const key of keys) {
      const system = key === 'majority' ? `${names[key]} (${m.majority})` : names[key];
      const s = shared || key === 'majority' ? r.overall[key] : r.standalone[key];
      if (!s.n) continue;
      const row: TableRow = { system, n: s.n, coverage: s.coverage };
      for (const metric of measures) {
        row[metric] = interval(s[metric]);
        const omitted = context?.audit.get(s[metric])?.omitted;
        if (omitted) notes.push(`${system} · ${measureLabel(metric)} omitted ${omitted} undefined bootstrap draws.`);
      }
      rows.push(row);
    }
    const majority = r.overall.majority.accuracy.point;
    if (shared && majority !== null && systems.some(k => (r.overall[k].accuracy.point ?? Infinity) < majority)) {
      notes.push('The majority baseline reaches a higher accuracy because of class imbalance. Macro-F1 and weighted kappa are more informative.');
    }
    add(id, `${title} · ${level}% CI`, shared ? m.compared : m.labeledCount, rows, notes);
  }
  performance('overall', 'Performance on shared conversations', [...systems, 'majority'], true);
  if (m.labeledCount !== m.compared) performance('standalone', 'Standalone performance on all labeled conversations', [...methods], false);
  const differences = methods.flatMap(key => measures.map(metric => {
    const value = r.paired[key][metric];
    return { system: names[key], metric: measureLabel(metric), point: value.point, lo: value.lo, hi: value.hi,
      excludesZero: value.excludesZero, omitted: context?.audit.get(value)?.omitted ?? 0 };
  }));
  add('paired', 'Paired differences · final class minus method', m.compared, differences);
  function matrix(key: keyof FinalEvaluation['matrices']) {
    for (const view of ['raw', 'normalized'] as const) {
      add(`matrix-${key}-${view}`, `${names[key]} confusion matrix · ${view === 'raw' ? 'counts' : 'row percentages'}`,
        m.compared, CLASSES.map((label, i) => ({ label, ...classes(r.matrices[key][view][i]) })), [], { view, matrix: key });
    }
  }
  matrix('final');
  add('per-class', 'Final class by human label', m.compared, r.perClass);
  const stepRows = r.cascade.steps.filter(s => s.count).map(s => {
    const quality = r.cascade.byStep.find(a => a.step === s.step);
    return { ...s, labeled: quality?.n ?? 0, correct: quality?.n ? quality.correct : null, accuracy: quality?.accuracy ?? null };
  });
  add('steps', 'Cascade decisions', m.n, stepRows, [
    `Counts include all ${m.n} successful conversations. Correct counts and accuracy use ${m.compared} labeled decisions.`]);
  const categories = { corrected: 'Corrected', degraded: 'Degraded', stillWrong: 'Still wrong' };
  add('changes', 'Changed conversations', m.compared, methods.flatMap(key =>
    (Object.keys(categories) as (keyof typeof categories)[]).map(category => ({
      system: names[key], category: categories[category], ...r.changes[key][category]
    }))), methods.map(key => `${names[key]} · ${r.changes[key].changed.count} changed decisions.`));
  add('distance', 'Final class error distance', m.compared, r.distance);

  section = 'support';
  methods.forEach(matrix);
  const hotN = r.supporting.hot.m1.n;
  const hotSupport = r.supporting.hotSupport;
  if (context && hotN) {
    const intervals = supportingIntervals(context.group.rows, r);
    add('hot', `Hot versus non-hot · ${level}% CI`, hotN, intervals.hot, intervals.notes);
    add('calibration', 'Hot probability calibration by occupied bin', hotN, intervals.calibration);
    add('method-differences', 'Paired bootstrap means · Method 1 minus Method 2', hotN, intervals.paired);
  } else {
    add('hot', 'Hot versus non-hot', hotN, methods.map(key => ({
      system: names[key], support: hotSupport, ...r.supporting.hot[key]
    })));
  }
  add('gaps', 'Prediction gaps', m.n, r.cascade.gaps.filter(g => g.count).map(g => {
    const quality = r.cascade.byGap.find(a => a.gap === g.gap);
    return { ...g, labeled: quality?.n ?? 0, correct: quality?.n ? quality.correct : null, accuracy: quality?.accuracy ?? null };
  }), r.cascade.agreementRate === null ? [] : [`Method agreement rate ${percent(r.cascade.agreementRate)}.`]);
  if (context && m.n) {
    const ablations = ablationReport(context.group.rows, m);
    add('ablations', 'Ablations', m.n, ablations.rows, ['Quality metrics use each variant’s own labeled automatic decisions.', ...ablations.notes]);
  }
  const summary = sensitivitySummary(r);
  if (summary.length && m.n) {
    add('sensitivity', 'Sensitivity to the soft vote weight', m.n, summary,
      [onlyDescriptive, `${r.sensitivity.length} settings · quality metrics use ${m.compared} labeled decisions. Change counts use all successful conversations.`]);
    add('sensitivity-grid', 'Sensitivity grid', m.n, r.sensitivity, [onlyDescriptive], { section: 'download' });
  }
  add('raters', 'Inter-annotator agreement', r.supporting.interAnnotator.n, [r.supporting.interAnnotator]);
  add('position-bias', 'Position bias across option orders', r.supporting.positionBias.n, [r.supporting.positionBias]);
  if (context) {
    const comparison = providerComparison(context.peers, context.group, m.w);
    add('providers', 'Final class on shared provider rows', comparison[0]?.n ?? 0, comparison, [], { section: 'providers' });
  }
  for (const t of tables) {
    t.columns = t.columns.filter(key => !['omitted', 'missingVotes'].includes(key) || t.rows.some(row => row[key]));
  }
  return tables;
}

export function cellNote(t: ReportTable, row: TableRow, key: string): string {
  const value = row[key];
  if (t.id === 'per-class' && ['precision','recall','f1'].includes(key) || t.id === 'hot' && ['auc','brier','ece'].includes(key)) {
    if (!row.support) return missingClass;
    if (key === 'precision' && value === null) return missingPrediction;
    if (key === 'auc' && value === null) return 'AUC requires both hot and non-hot cases.';
    return rareNote(Number(row.support));
  }
  if (t.view === 'normalized' && value === null) return missingClass;
  if (value === null) {
    if (key === 'validCoverage') return 'No successful pair of predictions.';
    if (key === 'weightedKappa' || row.metric === measureLabel('weightedKappa')) return 'Quadratic kappa requires variation in the ratings.';
    if (row.step === 'review' || row.gap === 2) return 'No automatic classification for these conversations.';
    if (key === 'changed') return 'The original probabilities are required for these votes.';
    return 'No eligible labeled decisions or defined bootstrap draws.';
  }
  return '';
}

const integers = new Set(['n','count','support','submitted','excluded','reviews','classified','correct','labeled','sampleCount','gap','changed','missingVotes','omitted','runNumber','coldValue','warmValue','hotValue']);
export function displayCell(t: ReportTable, row: TableRow, key: string): string {
  const value = row[key];
  if (value === null || cellNote(t, row, key) === missingClass) return '—';
  if (Array.isArray(value)) return JSON.stringify(value);
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value !== 'number') return value;
  if (t.view === 'normalized' || ['coverage','validCoverage','matchedCoverage','modelAgreement','share','agreementRate'].includes(key)) return percent(value);
  if (t.id === 'matching') return String(value);
  if (integers.has(key) || row.metric === measureLabel('changed')) return String(value);
  return decimal(value);
}
