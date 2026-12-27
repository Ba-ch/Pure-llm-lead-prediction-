import config from './fusionParams.json';

/** Shared by live scoring, bias sampling, bootstrap and the scientific report. */
export const PROTOCOL = Object.freeze({
  w: config.w,
  validated: config.validated,
  seed: 42,
  resamples: 1000,
  alpha: 0.05,
  sensitivityWeights: [0.3, 0.4, 0.5, 0.6, 0.7] as const,
  tieTolerance: 1e-12,
  scoringVersion: 'unicode-decimal-1-9-max-logprob-v3'
});
