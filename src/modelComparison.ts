import type { ComparisonRow, ComparisonRun } from './comparisonCsv';
import { matrix, paired, perClass, performance, quality, type IntervalAudit } from './finalEvaluation';
import { kappaQuadratic, rawAgreement } from './metrics';
import { SMALL_SAMPLE_N } from './articleConfig';
import { PROTOCOL } from './protocol';
import type { ClassName } from './types';

type Classified = ComparisonRow & { final: ClassName; label: ClassName };
const classified = (row: ComparisonRow): row is Classified => !!row.label && !!row.final;
const ratio = (n: number, total: number) => total ? n / total : null;
const differs = (values: string[]) => new Set(values.filter(Boolean)).size > 1;

/** Match by ID and check every available text and label before comparing predictions. */
function align(runs: readonly ComparisonRun[]) {
  const ids = new Set(runs.flatMap(run => [...run.rows.keys()]));
  const counts = { uniqueIds: ids.size, unmatched: 0, textConflict: 0, labelConflict: 0,
    matched: 0, partialText: 0, unlabeled: 0, notClassified: 0, compared: 0 };
  const shared: Classified[][] = [];
  const matched: ComparisonRow[][] = [];
  // Keep the bootstrap sample order independent of file order and CSV sorting.
  for (const id of [...ids].sort()) {
    const group = runs.flatMap(run => run.rows.get(id) ?? []);
    if (group.length < runs.length) { counts.unmatched++; continue; }
    const full = group.map(row => row.conversation);
    if (differs(full) || (full.includes('') && differs(group.map(row => row.excerpt)))) {
      counts.textConflict++;
      continue;
    }
    if (differs(group.map(row => row.label ?? ''))) { counts.labelConflict++; continue; }
    if (full.includes('')) counts.partialText++;
    matched.push(group);
    if (group.some(row => !row.label)) { counts.unlabeled++; continue; }
    if (!group.every(classified)) { counts.notClassified++; continue; }
    shared.push(group);
  }
  counts.matched = matched.length;
  counts.compared = shared.length;
  return { counts, shared, matched };
}

export function compareRuns(runs: readonly ComparisonRun[]) {
  if (runs.length < 2) throw new Error('Add at least two run CSVs to compare models.');
  const { counts, shared, matched } = align(runs);
  const truth = shared.map(group => group[0].label);
  const audit: IntervalAudit = new Map();
  const warnings: string[] = [];
  if (!counts.matched) warnings.push('No matching conversations. Check the source dataset, IDs, conversation text and human labels.');
  else if (!truth.length) warnings.push('No shared labeled automatic decisions. Quality metrics require a human label and a final class in every run.');
  else if (truth.length < SMALL_SAMPLE_N) warnings.push('Small shared sample (n = ' + truth.length + '). Estimates and intervals may be unstable.');
  if (counts.unmatched) warnings.push(counts.unmatched + ' IDs are absent from at least one file. Check row limits and export filters.');
  if (counts.textConflict || counts.labelConflict) warnings.push('Excluded mismatches · ' + counts.textConflict + ' conversation texts, ' + counts.labelConflict + ' human labels.');
  if (counts.partialText) warnings.push('Full text unavailable for ' + counts.partialText + ' matched IDs. Verify the source rows are identical. Detailed CSVs allow full text checks.');
  if (differs(runs.map(r => String(r.w ?? ''))) || differs(runs.map(r => r.digitPromptHash)) ||
      differs(runs.map(r => r.abcPromptHash)) || differs(runs.map(r => r.order)) || differs(runs.map(r => r.scoringVersion))) {
    warnings.push('Weights, prompts, option order or scoring versions differ. Differences may reflect settings as well as models.');
  }
  if (runs.some(r => !r.digitPromptHash || !r.abcPromptHash || r.w === null)) {
    warnings.push('Some files lack prompt fingerprints or weights. Check the original settings before attributing differences to the models.');
  }

  const predictions = runs.map((_, i) => shared.map(group => group[i].final));
  const results = runs.map((run, i) => {
    const rows = [...run.rows.values()];
    const own = rows.filter(classified);
    const automatic = rows.filter(row => row.final).length;
    const reviews = rows.filter(row => row.review).length;
    const valid = automatic + reviews;
    const matchedCoverage = ratio(matched.filter(group => group[i].final).length, matched.length);
    const cm = matrix(truth, predictions[i]);
    const sharedQuality = performance(truth, predictions[i], matchedCoverage, audit);
    const methods = (['digit', 'abc'] as const).flatMap(method => {
      const values = shared.flatMap(group => group[i][method] ?? []);
      return values.length && values.length === truth.length
        ? [{ system: method === 'digit' ? 'Method 1' : 'Method 2', ...quality(truth, values) }] : [];
    });
    return {
      runName: 'R' + (i + 1) + ' · ' + run.name, fileName: run.file, model: run.model,
      provider: run.provider, w: run.w, digitPromptHash: run.digitPromptHash, abcPromptHash: run.abcPromptHash,
      order: run.order, scoringVersion: run.scoringVersion,
      submitted: rows.length, excluded: rows.length - valid, reviews, classified: automatic,
      coverage: automatic / rows.length, validCoverage: ratio(automatic, valid), matchedCoverage,
      standalone: { n: own.length, ...quality(own.map(row => row.label), own.map(row => row.final)) },
      shared: sharedQuality, methods, matrix: cm, classes: perClass(cm.raw)
    };
  });
  const comparisons = results.flatMap((left, i) => results.slice(i + 1).map((right, offset) => {
    const j = i + 1 + offset;
    const common = matched.filter(group => group[i].final && group[j].final);
    const a = common.map(group => group[i].final!), b = common.map(group => group[j].final!);
    const kappa = kappaQuadratic(a, b);
    return {
      firstRun: left.runName, secondRun: right.runName,
      differences: paired(truth, predictions[i], predictions[j], audit),
      n: a.length, modelAgreement: a.length ? rawAgreement(a, b) : null,
      modelKappa: Number.isFinite(kappa) ? kappa : null
    };
  }));
  if ([...audit.values()].some(value => value.omitted)) warnings.push('Some resamples have undefined metrics. Intervals use the defined draws only. See omitted counts below.');
  return { counts, warnings, results, comparisons, audit, seed: PROTOCOL.seed,
    resamples: PROTOCOL.resamples, intervalLevel: 1 - PROTOCOL.alpha };
}

export type ModelComparison = ReturnType<typeof compareRuns>;
