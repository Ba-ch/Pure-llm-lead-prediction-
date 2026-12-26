import { MU_GRID, withMassRequirement } from './ablation';
import { evaluateCascade, evaluatePredictions, type Evaluation } from './evaluation';
import type { FusionParams, RowResult } from './types';

function better(candidate: Evaluation, best?: Evaluation): boolean {
  if (candidate.macroF1 === null) return false;
  if (!best || best.macroF1 === null) return true;
  if (candidate.macroF1 !== best.macroF1) return candidate.macroF1 > best.macroF1;
  return (candidate.coverage ?? 0) > (best.coverage ?? 0);
}

/** Search only a dedicated validation export. Integer grid indices avoid drift in the tie-break. */
export function selectParams(validationRows: readonly RowResult[]): FusionParams {
  const rows = validationRows.filter(r => r.status === 'ok' && r.label);
  let best: Evaluation | undefined;
  let choice: FusionParams | undefined;
  let distance = Infinity;
  for (let i = 0; i <= 10; i++) {
    for (let j = 0; j <= 10; j++) {
      const params = { tau: i / 20, w: j / 10 };
      const metrics = evaluateCascade(rows, params);
      if (better(metrics, best) || (best && metrics.macroF1 === best.macroF1 &&
          metrics.coverage === best.coverage && Math.abs(j - 5) < distance)) {
        choice = params;
        best = metrics;
        distance = Math.abs(j - 5);
      }
    }
  }
  if (!choice) throw new Error('Validation requires labeled, successfully classified conversations outside review.');
  return choice;
}

/** Freeze tau and w before selecting the comparison-only cutoff. */
export function selectMu(validationRows: readonly RowResult[], params: FusionParams): number {
  const rows = validationRows.filter(r => r.status === 'ok' && r.label);
  let best: Evaluation | undefined;
  let choice: number | undefined;
  for (const mu of MU_GRID) {
    const metrics = evaluatePredictions(rows, row => withMassRequirement(row, params, mu));
    if (better(metrics, best)) {
      best = metrics;
      choice = mu;
    }
  }
  if (choice === undefined) throw new Error('Cannot select mu without classified validation labels.');
  return choice;
}
