import { dataDictionary } from './fieldHelp';
import { positionBias } from './positionBias';
import { scoreFromDigits } from './scoring';
import { downloadBlob, toCsv } from './csv';
import { CLASSES, type RowResult } from './types';

/** Keep text that begins with a spreadsheet formula marker readable as a literal. */
function spreadsheetText(text: string | undefined): string {
  if (!text) return '';
  return /^[\s\uFEFF]*[=+@\-＝＋＠－]|^[\t\r\n]/u.test(text) ? `'${text}` : text;
}

export function exportResultsCsv(results: readonly RowResult[], options?: { includeOriginal: boolean }): string {
  const detailed = options !== undefined;
  const bias = positionBias(results);
  return toCsv(results.map(r => {
    const digit = r.digit;
    const abc = r.abc;
    const fusion = r.fusion;
    const run = r.run;
    const summary = {
      id: spreadsheetText(r.id),
      excerpt: spreadsheetText(r.excerpt),
      score: detailed ? digit?.score : digit?.score?.toFixed(2),
      status: r.status,
      margin: digit?.margin,
      class_prob_cold: digit?.classProbs.cold,
      class_prob_warm: digit?.classProbs.warm,
      class_prob_hot: digit?.classProbs.hot,
      class_digit: digit?.classPredicted,
      class_range_mass_digit: detailed ? digit?.classRangeMass : digit?.classRangeMass?.toFixed(4),
      p_cold: detailed ? abc?.pCold : abc?.pCold?.toFixed(4),
      p_warm: detailed ? abc?.pWarm : abc?.pWarm?.toFixed(4),
      p_hot: detailed ? abc?.pHot : abc?.pHot?.toFixed(4),
      class_abc: abc?.classPredicted,
      class_range_mass_abc: detailed ? abc?.classRangeMass : abc?.classRangeMass?.toFixed(4),
      agreement: !fusion ? '' : fusion?.agree ? 'yes' : 'no',
      gap: fusion?.gap,
      final_class: fusion?.finalClass,
      label: r.label,
      label_2: r.label2,
      error: spreadsheetText(r.error),
      N: run?.N,
      biasClass: r.biasClass,
      biasStatus: r.biasStatus,
      biasError: spreadsheetText(r.biasError),
      ...bias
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
      top_logprobs: run?.top_logprobs,
      logprobs: run?.logprobs,
      max_tokens: run?.max_tokens,
      temperature: run?.temperature,
      provider: run?.provider,
      model: spreadsheetText(run?.model),
      conversation_as_scored: spreadsheetText(r.textAnonymised),
      ...(options.includeOriginal ? { conversation_original: spreadsheetText(r.textOriginal) } : {})
    };
  }));
}

export function exportResultsJson(results: readonly RowResult[], includeOriginal: boolean): string {
  const payload = { results, positionBias: positionBias(results), dataDictionary: dataDictionary() };
  return JSON.stringify(payload, (key, value) => key === 'textOriginal' && !includeOriginal ? undefined : value, 2);
}

export function downloadDictionary(): void {
  downloadBlob('data-dictionary.csv', toCsv(dataDictionary()));
}

export function downloadResultsCsv(rows: readonly RowResult[], options?: { includeOriginal: boolean }): void {
  downloadBlob(options ? 'results-detailed.csv' : 'results.csv', exportResultsCsv(rows, options));
  downloadDictionary();
}

/** Read current exports and earlier arrays. Rebuild old method fields from saved probabilities. */
export function importResultsJson(text: string): RowResult[] {
  const payload = JSON.parse(text);
  const rows: RowResult[] = Array.isArray(payload) ? payload : payload?.results;
  if (!Array.isArray(rows)) throw new Error('Choose a JSON export containing a results array.');
  return rows.map((row, index) => {
    const fail = () => new Error(`Result ${index + 1} is incomplete or has invalid field values. Choose a scoring export.`);
    if (!row || typeof row.id !== 'string') throw fail();
    const { digit, abc, fusion, run, label, label2, biasClass, biasStatus } = row;
    const status = row.status ?? (row.error ? 'error' : 'ok');
    const statuses = ['ok', 'invalid', 'error'];
    if (!statuses.includes(status) || (biasStatus !== undefined && !statuses.includes(biasStatus)) ||
        (status === 'ok' && (!digit || !abc || !fusion || row.error)) ||
        [label, label2, biasClass].some(value => value != null && !CLASSES.includes(value)) ||
        [row.textAnonymised, row.textOriginal, row.excerpt, row.error, row.biasError].some(value =>
          value != null && typeof value !== 'string')) throw fail();

    const result: RowResult = {
      id: row.id, status, excerpt: row.excerpt ?? '', textAnonymised: row.textAnonymised ?? '',
      textOriginal: row.textOriginal, label, label2, error: row.error, biasClass, biasStatus, biasError: row.biasError
    };
    if (run) {
      const { model, provider, thresholds, abcOrder, fusionRule, N, temperature, max_tokens, logprobs, top_logprobs } = run;
      if (!['abc', 'cba'].includes(abcOrder) || !Number.isFinite(thresholds?.low) ||
          !Number.isFinite(thresholds?.high) || typeof model !== 'string' ||
          !['openai', 'vertex_gemini', 'ollama'].includes(provider)) throw fail();
      result.run = {
        model, provider, thresholds: { low: thresholds.low, high: thresholds.high }, abcOrder,
        fusionRule: fusionRule === 'digit' || fusionRule === 'agreement' ? fusionRule : 'highestClassRangeMass',
        N, temperature, max_tokens, logprobs, top_logprobs
      };
    }

    const validDistribution = (values: number[]) => values.every(p => Number.isFinite(p) && p >= 0) &&
      Math.abs(values.reduce((sum, p) => sum + p, 0) - 1) < 1e-6;
    if (digit) {
      const { probs, classPredicted } = digit;
      if (!CLASSES.includes(classPredicted) || !Array.isArray(probs) || probs.length !== 10 ||
          !validDistribution(probs)) throw fail();
      const rebuilt = scoreFromDigits(probs, run?.thresholds ?? { low: 33, high: 66 });
      // Keep the recorded prediction and fusion for historical runs, including the old upper boundary.
      result.digit = { ...rebuilt, classPredicted, classRangeMass: rebuilt.classProbs[classPredicted] };
    }
    if (abc) {
      const { pCold, pWarm, pHot, classPredicted } = abc;
      if (!CLASSES.includes(classPredicted) || !validDistribution([pCold, pWarm, pHot])) throw fail();
      result.abc = { pCold, pWarm, pHot, classPredicted, classRangeMass: Math.max(pCold, pWarm, pHot) };
    }
    if (fusion) {
      const { agree, gap, finalClass } = fusion;
      if (typeof agree !== 'boolean' || ![0, 1, 2].includes(gap) ||
          (finalClass !== 'review' && !CLASSES.includes(finalClass))) throw fail();
      result.fusion = { agree, gap, finalClass };
    }
    return result;
  });
}
