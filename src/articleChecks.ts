import { decimal } from './articleConfig';
import { fuseCascade } from './fusion';
import { CLASSES } from './types';
import type { FinalEvaluation } from './finalEvaluation';
import { measures, names, type ReportContext, type ReportTable } from './finalEvaluationReport';
import { FIELD_HELP } from './fieldHelp';

/** Check the supplied values as-is. A warning never replaces a measured statistic. */
export function checkReport(r: FinalEvaluation, tables: ReportTable[], context: ReportContext) {
  const m = r.metadata;
  const warnings: string[] = [], footnotes: string[] = [];
  const verify = (name: string, actual: number, expected: number) => {
    if (actual !== expected) warnings.push(`${name} totals ${actual}, expected ${expected}.`);
  };
  const sum = (a: number[]) => a.reduce((total, v) => total + v, 0);
  const valid = context.group.rows.filter(row => row.status === 'ok' && row.digit && row.abc);
  verify('Successful conversations', m.n, valid.length);
  verify('Labeled conversations', m.labeledCount, valid.filter(row => row.label).length);
  const sharedRows = valid.filter(row => row.label && fuseCascade(row.digit, row.abc, m).finalClass !== 'review');
  verify('Labeled decisions', m.compared, sharedRows.length);
  CLASSES.forEach((c, i) => verify('Human support · ' + c, r.perClass[i].support, sharedRows.filter(row => row.label === c).length));
  const expected = { human: m.labeledCount, m1: m.n, m2: m.n, final: m.n - m.reviews };
  for (const key of Object.keys(expected) as (keyof typeof expected)[]) {
    verify(names[key] + ' distribution', sum(Object.values(r.distributions[key])), expected[key]);
  }
  for (const key of ['m1', 'm2', 'final'] as const) {
    const raw = r.matrices[key].raw;
    verify(names[key] + ' matrix', sum(raw.flat()), m.compared);
    CLASSES.forEach((cls, i) => verify(names[key] + ' · ' + cls, sum(raw[i]), r.perClass[i].support));
  }
  verify('Decision steps', sum(r.cascade.steps.map(row => row.count)), m.n);
  for (const row of r.cascade.byStep) {
    const count = r.cascade.steps.find(s => s.step === row.step)?.count ?? 0;
    if (row.correct > row.n || row.n > count) warnings.push(`${row.step} has ${row.correct} correct, ${row.n} labeled and ${count} total.`);
  }
  for (const t of tables) {
    if (t.id === 'overall' || t.id === 'standalone') {
      for (const row of t.rows) {
        const system = (['m1','m2','final','majority'] as const).find(key => String(row.system).startsWith(names[key]));
        if (!system) continue;
        const estimates = t.id === 'overall' || system === 'majority' ? r.overall[system] : r.standalone[system];
        for (const key of measures) {
          const { point, lo, hi } = estimates[key];
          const format = (n: number | null) => n === null ? '—' : decimal(n);
          const expected = point === null ? null : `${format(point)} [${format(lo)}, ${format(hi)}]`;
          if (row[key] !== expected) warnings.push(`${row.system} · ${FIELD_HELP[key].label} on n = ${row.n}. Table ${row[key] ?? '—'}, evaluation ${expected ?? '—'}. Check precision and undefined-class handling.`);
        }
      }
    }
    if (t.id === 'steps') {
      verify('Displayed decision counts', sum(t.rows.map(row => Number(row.count))), m.n);
      for (const row of t.rows) {
        if (Number(row.correct) > Number(row.count)) warnings.push(`${row.step} shows ${row.correct} correct for ${row.count} cases.`);
      }
    }
  }
  const ablations = tables.find(t => t.id === 'ablations');
  const fixed = r.sensitivity.find(v => v.tau === m.tau && v.w === m.w);
  for (const key of ['m1', 'm2', 'final'] as const) {
    const shared = r.overall[key], standalone = r.standalone[key];
    const variant = key === 'final' ? 'Fixed cascade' : names[key] + ' alone';
    const ablation = ablations?.rows.find(row => row.variant === variant);
    for (const metric of measures) {
      const point = standalone[metric].point;
      const other = shared[metric].point;
      const label = names[key] + ' · ' + FIELD_HELP[metric].label;
      if (point !== other && point !== null && other !== null) {
        if (shared.n !== standalone.n) {
          footnotes.push(`${label} is ${decimal(other)} on shared rows (n = ${shared.n}) and ${decimal(point)} on standalone rows (n = ${standalone.n}). The row sets differ because of reviewed cases.`);
        } else warnings.push(`${label} differs on the same rows. Shared ${other}, standalone ${point}. Check undefined-class handling and rounding.`);
      }
      if (ablation && ablation[metric] !== point) {
        const settings = valid[0]?.run?.fusionParams;
        if (key === 'final' && settings && (settings.tau !== m.tau || settings.w !== m.w)) {
          footnotes.push(`${label} differs between the article protocol (${point}) and saved scoring settings (${ablation[metric]}).`);
        } else warnings.push(`${label} differs between standalone (${point}) and ablation (${ablation[metric]}) on n = ${standalone.n}. Check the row set and class handling.`);
      }
      if (key === 'final' && fixed && fixed[metric] !== other) warnings.push(`${label} is ${other} in performance and ${fixed[metric]} in the reference grid cell. Check the replay inputs.`);
      if (key !== 'final' && metric === 'macroF1') {
        const mean = context.audit.get(standalone[metric])?.mean;
        if (point !== null && mean !== undefined && Number.isFinite(mean) && decimal(mean) !== decimal(point)) {
          footnotes.push(`${label} on n = ${standalone.n} is ${decimal(point)} observed. The earlier label evaluation displayed the bootstrap mean of ${decimal(mean)}.`);
        }
      }
    }
  }
  for (const warning of warnings) console.warn('[Results]', warning);
  for (const note of footnotes) console.info('[Results]', note);
  return { warnings, footnotes };
}
