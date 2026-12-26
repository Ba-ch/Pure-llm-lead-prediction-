import { toCsv } from './csv';
import type { RowResult } from './types';

/** Keep text that begins with a spreadsheet formula marker readable as a literal. */
function spreadsheetText(text: string | undefined): string {
  if (!text) return '';
  return /^[\s\uFEFF]*[=+@\-＝＋＠－]|^[\t\r\n]/u.test(text) ? `'${text}` : text;
}

export function exportResultsCsv(results: readonly RowResult[], options?: { includeOriginal: boolean }): string {
  const detailed = options !== undefined;
  return toCsv(results.map(r => {
    const digit = r.digit;
    const abc = r.abc;
    const fusion = r.fusion;
    const run = r.run;
    const summary = {
      id: detailed ? spreadsheetText(r.id) : r.id,
      excerpt: detailed ? spreadsheetText(r.excerpt) : r.excerpt,
      score: detailed ? digit?.score : digit?.score?.toFixed(2),
      class_digit: digit?.classPredicted,
      confidence_digit: detailed ? digit?.confidence : digit?.confidence?.toFixed(4),
      p_cold: detailed ? abc?.pCold : abc?.pCold?.toFixed(4),
      p_warm: detailed ? abc?.pWarm : abc?.pWarm?.toFixed(4),
      p_hot: detailed ? abc?.pHot : abc?.pHot?.toFixed(4),
      class_abc: abc?.classPredicted,
      confidence_abc: detailed ? abc?.confidence : abc?.confidence?.toFixed(4),
      agreement: detailed && !fusion ? '' : fusion?.agree ? 'yes' : 'no',
      gap: fusion?.gap,
      final_class: fusion?.finalClass,
      label: r.label,
      label_2: r.label2,
      error: detailed ? spreadsheetText(r.error) : r.error
    };
    if (!detailed) return summary;

    const digitProbabilities = Object.fromEntries(Array.from({ length: 10 }, (_, index) => [
      `p_digit_${index}`, digit?.probs?.[index]
    ]));
    return {
      ...summary,
      digit_expectation: digit?.expectation,
      top_digit: digit?.topDigit,
      ...digitProbabilities,
      threshold_low: run?.thresholds?.low,
      threshold_high: run?.thresholds?.high,
      abc_order: run?.abcOrder,
      fusion_rule: run?.fusionRule,
      provider: run?.provider,
      model: spreadsheetText(run?.model),
      conversation_as_scored: spreadsheetText(r.textAnonymised),
      ...(options.includeOriginal ? { conversation_original: spreadsheetText(r.textOriginal) } : {})
    };
  }));
}

export function exportResultsJson(results: readonly RowResult[], includeOriginal: boolean): string {
  return JSON.stringify(results, (key, value) => key === 'textOriginal' && !includeOriginal ? undefined : value, 2);
}
