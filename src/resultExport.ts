import { activeWeight, DEFAULT_FUSION_PARAMS, fuseCascade, isFusionParams } from './fusion';
import { dataDictionary } from './fieldHelp';
import { positionBias } from './positionBias';
import { abcFromProbabilities, DIGITS, scoreFromDigits } from './scoring';
import { downloadBlob, toCsv } from './csv';
import { CLASSES, type RowResult } from './types';

/** Keep text that begins with a spreadsheet formula marker readable as a literal. */
export function spreadsheetText(text: string | undefined): string {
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
      provider: run?.provider,
      model: spreadsheetText(run?.model),
      scoringVersion: spreadsheetText(run?.scoringVersion),
      digitPromptHash: spreadsheetText(run?.digitPromptHash),
      abcPromptHash: spreadsheetText(run?.abcPromptHash),
      abc_order: run?.abcOrder,
      excerpt: spreadsheetText(r.excerpt),
      score: detailed ? digit?.score : digit?.score?.toFixed(2),
      status: r.status,
      top_digit: digit?.topDigit,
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
      step: fusion?.step,
      fusedMass: fusion?.fusedMass,
      w: activeWeight(r),
      fusionValidated: r.fusionWeightOverride === undefined ? run?.fusionValidated : false,
      label: r.label,
      label_2: r.label2,
      error: spreadsheetText(r.error),
      rowsToScore: run?.rowsToScore,
      N: run?.N,
      biasClass: r.biasClass,
      biasStatus: r.biasStatus,
      biasError: spreadsheetText(r.biasError),
      ...bias
    };
    if (!detailed) return summary;

    const digitProbabilities = Object.fromEntries(DIGITS.map((value, index) => [
      `p_digit_${value}`, digit?.probs?.[index]
    ]));
    return {
      ...summary,
      ...digitProbabilities,
      biasSeed: run?.biasSeed,
      digitModelVersion: spreadsheetText(r.digitModelVersion),
      abcModelVersion: spreadsheetText(r.abcModelVersion),
      top_logprobs: run?.top_logprobs,
      abcTopLogprobs: run?.abcTopLogprobs ?? run?.top_logprobs,
      logprobs: run?.logprobs,
      max_tokens: run?.max_tokens,
      temperature: run?.temperature,
      conversation_as_scored: spreadsheetText(r.textAnonymised),
      ...(options.includeOriginal ? { conversation_original: spreadsheetText(r.textOriginal) } : {})
    };
  }));
}

export function exportResultsJson(results: readonly RowResult[], includeOriginal: boolean): string {
  const payload = { results, positionBias: positionBias(results), dataDictionary: dataDictionary() };
  return JSON.stringify(payload, (key, value) => key === 'fusionRule' || (key === 'textOriginal' && !includeOriginal) ? undefined : value, 2);
}

export function downloadDictionary(filename = 'data-dictionary.csv'): void {
  downloadBlob(filename, toCsv(dataDictionary()));
}

export function downloadResultsCsv(rows: readonly RowResult[], options?: { includeOriginal: boolean }, filename?: string): void {
  downloadBlob(filename ?? (options ? 'results-detailed.csv' : 'results.csv'), exportResultsCsv(rows, options));
  downloadDictionary(filename?.replace(/\.csv$/, '_dictionary.csv'));
}

/** Read current exports and earlier arrays. Rebuild old method fields from saved probabilities. */
export function importResultsJson(text: string, sourceName?: string): RowResult[] {
  const payload: unknown = JSON.parse(text);
  const data: unknown = payload && typeof payload === 'object' && 'results' in payload ? payload.results : payload;
  const rows = data as RowResult[];
  if (!Array.isArray(rows)) throw new Error('Choose a JSON export containing a results array.');
  return rows.map((row, index) => {
    const fail = () => new Error(`Result ${index + 1} is incomplete or has invalid field values. Choose a scoring export.`);
    if (!row || typeof row.id !== 'string') throw fail();
    const { digit, abc, run, label, label2, biasClass, biasStatus } = row;
    const status = row.status ?? (row.error ? 'error' : 'ok');
    const statuses = ['ok', 'invalid', 'invalid_output', 'error'];
    if (!statuses.includes(status) || (biasStatus !== undefined && !statuses.includes(biasStatus)) ||
        (status === 'invalid_output' && digit) ||
        (status === 'ok' && (!digit || !abc || row.error)) ||
        [label, label2, biasClass].some(value => value != null && !CLASSES.includes(value)) ||
        [row.textAnonymised, row.textOriginal, row.excerpt, row.error, row.biasError, row.digitModelVersion, row.abcModelVersion,
          run?.scoringVersion, run?.digitPromptHash, run?.abcPromptHash].some(value =>
          value != null && typeof value !== 'string')) throw fail();

    if (row.fusionWeightOverride !== undefined && !isFusionParams({ w: row.fusionWeightOverride })) throw fail();
    const result: RowResult = {
      fusionWeightOverride: row.fusionWeightOverride,
      id: row.id, status, excerpt: row.excerpt ?? '', textAnonymised: row.textAnonymised ?? '',
      digitModelVersion: row.digitModelVersion, abcModelVersion: row.abcModelVersion,
      textOriginal: row.textOriginal, label, label2, error: row.error, biasClass, biasStatus, biasError: row.biasError
    };
    if (run) {
      const { model, provider, abcOrder, fusionParams, rowsToScore, N, temperature, max_tokens, logprobs, top_logprobs } = run;
      if (fusionParams !== undefined && !isFusionParams(fusionParams)) throw fail();
      if (rowsToScore !== undefined && (!Number.isSafeInteger(rowsToScore) || rowsToScore < 1)) throw fail();
      if (!['abc', 'cba'].includes(abcOrder) || typeof model !== 'string' ||
          !['openai', 'vertex_gemini', 'ollama'].includes(provider)) throw fail();
      if (run.abcTopLogprobs !== undefined && (!Number.isInteger(run.abcTopLogprobs) || run.abcTopLogprobs < 10 || run.abcTopLogprobs > 20)) throw fail();
      if (run.biasSeed !== undefined && !Number.isSafeInteger(run.biasSeed)) throw fail();
      result.run = {
        scoringVersion: run.scoringVersion, biasSeed: run.biasSeed,
        digitPromptHash: run.digitPromptHash, abcPromptHash: run.abcPromptHash,
        dataset: typeof run.dataset === 'string' && run.dataset.trim() ? run.dataset : sourceName,
        model, provider, abcOrder,
        fusionParams: fusionParams ? { w: fusionParams.w } : { ...DEFAULT_FUSION_PARAMS },
        fusionValidated: typeof run.fusionValidated === 'boolean' ? run.fusionValidated : undefined,
        rowsToScore, N, temperature, max_tokens, logprobs, top_logprobs, abcTopLogprobs: run.abcTopLogprobs
      };
    }

    const validDistribution = (values: number[]) => values.every(p => Number.isFinite(p) && p >= 0 && p <= 1) &&
      Math.abs(values.reduce((sum, p) => sum + p, 0) - 1) < 1e-6;
    if (digit) {
      const { probs } = digit;
      if (!Array.isArray(probs) || !validDistribution(probs)) throw fail();
      if (probs.length === DIGITS.length) {
        result.digit = scoreFromDigits(probs);
      } else if (probs.length === 10) {
        // Legacy exports stored digits 0–9. Sum the retained entries directly to preserve tiny probabilities.
        const retained = probs.slice(1);
        const total = retained.reduce((sum, p) => sum + p, 0);
        if (total > 0) {
          result.digit = scoreFromDigits(retained.map(p => p / total));
        } else {
          result.status = 'invalid';
          result.error = 'Conversation is invalid because the saved probabilities only cover digit 0. Run scoring again for digits 1–9.';
        }
      } else throw fail();
    }
    if (abc) {
      const { pCold, pWarm, pHot, classPredicted } = abc;
      if (!CLASSES.includes(classPredicted) || !validDistribution([pCold, pWarm, pHot])) throw fail();
      result.abc = abcFromProbabilities(pCold, pWarm, pHot);
    }
    // Replaying the fixed cascade also upgrades historical rows that have no step.
    if (result.status === 'ok' || result.status === 'invalid_output' || (row.fusion && result.status === status)) {
      result.fusion = fuseCascade(result.digit, result.abc, { w: activeWeight(result) });
    }
    return result;
  });
}
