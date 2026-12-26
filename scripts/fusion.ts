import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DEFAULT_MU, evaluateAblations } from '../src/ablation';
import { evaluateCascade } from '../src/evaluation';
import { DEFAULT_FUSION_PARAMS, FUSION_VALIDATED } from '../src/fusion';
import { importResultsJson } from '../src/resultExport';
import { selectMu, selectParams } from '../src/selection';

function main(args: string[]): void {
  const [mode, file] = args;
  if (args.length !== 2 || (mode !== 'validate' && mode !== 'evaluate')) {
    throw new Error('Use fusion:validate with a validation JSON export or fusion:evaluate with a separate test JSON export.');
  }
  const rows = importResultsJson(readFileSync(resolve(file), 'utf8').replace(/^\uFEFF/, ''));
  if (mode === 'validate') {
    const params = selectParams(rows);
    const mu = selectMu(rows, params);
    const config = { ...params, mu, validated: true };
    writeFileSync(resolve('src/fusionParams.json'), JSON.stringify(config, null, 2) + '\n');
    console.log(JSON.stringify({ config, validation: evaluateCascade(rows, params) }, null, 2));
    return;
  }
  // Evaluation reads the frozen file even if the test predictions were exported earlier.
  const params = DEFAULT_FUSION_PARAMS;
  console.log(JSON.stringify({
    params, mu: DEFAULT_MU, provisional: !FUSION_VALIDATED,
    cascade: evaluateCascade(rows, params),
    ablations: evaluateAblations(rows, params, DEFAULT_MU)
  }, null, 2));
}

main(process.argv.slice(2));
