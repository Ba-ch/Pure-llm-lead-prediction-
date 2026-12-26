/** Presentation settings. These never enter scoring or resampling. */
export const SMALL_SAMPLE_N = 100;
export const RARE_CLASS_N = 5;
export const DECIMALS_METRICS = 3;
export const DECIMALS_PERCENT = 1;

export const decimal = (n: number) => n.toFixed(DECIMALS_METRICS);
export const percent = (n: number) => (100 * n).toFixed(DECIMALS_PERCENT) + '%';
export const missingClass = 'No case in this class.';
export const missingPrediction = 'No prediction in this class.';
export const rareNote = (support: number) => support > 0 && support < RARE_CLASS_N
  ? `Based on ${support} cases. Exploratory only.` : '';
