import { manuscriptTable } from './articleExports';
import { toCsv } from './csv';
import { FIELD_HELP } from './fieldHelp';
import { measures, type ReportTable, type TableRow } from './finalEvaluationReport';
import type { ModelComparison } from './modelComparison';
import { CLASSES } from './types';

export function comparisonReport(result: ModelComparison) {
  const { counts, results, comparisons, warnings, audit, seed, resamples, intervalLevel } = result;
  const tables: ReportTable[] = [];
  function add(id: string, title: string, n: number, rows: TableRow[], note: string, view?: ReportTable['view']) {
    if (!rows.length) return;
    tables.push({ id, title, n, rows, columns: Object.keys(rows[0]), notes: [note], section: 'main', view });
  }
  const n = counts.compared;
  if (n) {
    add('performance', 'Final class on shared conversations', n, results.map(({ runName, shared, matchedCoverage }) => ({
      runName, n, macroF1: shared.macroF1.point, accuracy: shared.accuracy.point,
      weightedKappa: shared.weightedKappa.point, matchedCoverage
    })), 'Quality uses ' + n + ' labeled automatic decisions shared by all runs. Coverage uses all ' + counts.matched + ' matched IDs.');
    add('pairs', 'Paired differences in final class performance', n, comparisons.flatMap(pair => measures.map(key => {
      const estimate = pair.differences[key];
      const { point, lo, hi, excludesZero } = estimate;
      return { firstRun: pair.firstRun, secondRun: pair.secondRun, metric: FIELD_HELP[key].label, n, difference: point, lo, hi,
        excludesZero, omitted: audit.get(estimate)!.omitted };
    })), 'First run minus second run. Positive values favor the first run. Intervals are unadjusted for multiple comparisons.');
    add('intervals', 'Final class estimates and 95% intervals', n, results.flatMap(r => measures.map(key => {
      const estimate = r.shared[key];
      return { runName: r.runName, metric: FIELD_HELP[key].label, n, ...estimate, omitted: audit.get(estimate)!.omitted };
    })), 'Percentile intervals use the defined draws. A dash indicates an unavailable estimate.');
    add('methods', 'Method 1 and Method 2 on shared conversations', n,
      results.flatMap(r => r.methods.map(method => ({ runName: r.runName, n, ...method }))),
      'The same shared subset is used as for the final class. Methods with missing predictions are omitted.');
    add('classes', 'Final class by human label', n, results.flatMap(r => r.classes.map(cls => ({ runName: r.runName, ...cls }))),
      'Support counts human labels. F1 is zero for a class with no examples or no predictions.');
    for (const view of ['raw', 'normalized'] as const) {
      add('matrix-' + view, 'Confusion matrices · ' + (view === 'raw' ? 'counts' : 'row percentages'), n,
        results.flatMap(r => CLASSES.map((label, i) => {
          const [coldValue, warmValue, hotValue] = r.matrix[view][i];
          return { runName: r.runName, label, coldValue, warmValue, hotValue };
        })), 'Rows represent human labels. Columns represent predicted final classes.', view);
    }
  }
  add('coverage', 'Coverage across uploaded rows', counts.uniqueIds, results.map(r => ({
    runName: r.runName, submitted: r.submitted, excluded: r.excluded, reviews: r.reviews,
    classified: r.classified, coverage: r.coverage, validCoverage: r.validCoverage
  })), 'Global coverage includes every uploaded row. Valid-case coverage excludes invalid rows and errors. Both include reviews in the denominator.');
  add('standalone', 'Final class within each run', counts.uniqueIds, results.filter(r => r.standalone.n).map(r => ({
    runName: r.runName, ...r.standalone
  })), 'Each run uses its own labeled automatic decisions. These samples can differ across runs.');
  add('agreement', 'Agreement between final predictions', counts.matched, comparisons.filter(p => p.n).map(p => ({
    firstRun: p.firstRun, secondRun: p.secondRun, n: p.n, modelAgreement: p.modelAgreement, modelKappa: p.modelKappa
  })), 'Each pair uses matched conversations classified by both runs, including unlabeled ones. Agreement measures consistency between predictions.');
  add('matching', 'Conversation matching', counts.uniqueIds, [{ ...counts }],
    'IDs are checked in order for presence, text conflicts and conflicting human labels. Limited text checks are a subset of matched IDs.');
  add('sources', 'Run settings and sources', results.length, results.map(r => ({
    runName: r.runName, fileName: r.fileName, provider: r.provider || '—', model: r.model || '—',
    w: r.w ?? '—', abc_order: r.order || '—', scoringVersion: r.scoringVersion || '—',
    digitPromptHash: r.digitPromptHash || '—', abcPromptHash: r.abcPromptHash || '—'
  })), 'Predictions and weights are taken from each CSV as recorded. A dash means the file lacked this setting.');
  const notes = [
    'Final classes are compared against human labels on the intersection of labeled automatic decisions across all files. No weights were fitted.',
    'Macro-F1 averages cold, warm and hot equally. All kappa values use quadratic weights.',
    intervalLevel * 100 + '% percentile intervals use ' + resamples + ' bootstrap resamples with seed ' + seed + '. Paired differences use identical draws for both runs, with rows sorted by conversation ID.',
    ...warnings
  ];
  return { tables, notes, metadata: { ...counts, seed, resamples, intervalLevel } };
}

type ComparisonReport = ReturnType<typeof comparisonReport>;

export function comparisonManuscript(report: ComparisonReport, format: 'md' | 'tex') {
  const tex = format === 'tex';
  const title = tex ? '% Requires booktabs and graphicx\n\\section*{Model comparison}' : '## Model comparison';
  const notes = report.notes.map(note => tex ? note.replaceAll('%', '\\%') : note);
  return [title, ...notes, ...report.tables.map(t => manuscriptTable(t, t.title, format))].join('\n\n') + '\n';
}

export function comparisonCsv(report: ComparisonReport, table: ReportTable) {
  const { seed, resamples, intervalLevel } = report.metadata;
  return toCsv(table.rows.map(row => {
    const cells = Object.entries(row).map(([key, value]) => [
      key, typeof value === 'string' && /^\s*[=+@-]/.test(value) ? "'" + value : value
    ]);
    return { ...Object.fromEntries(cells), seed, resamples, intervalLevel };
  }));
}
