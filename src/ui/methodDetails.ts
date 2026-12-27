import { activeWeight } from '../fusion';
import { DIGITS, DIGIT_CLASS_RANGE } from '../scoring';
import { positionBias } from '../positionBias';
import { CLASSES, type RowResult } from '../types';
import { fieldLabel } from './help';

function percent(value: number): string {
  return (100 * value).toFixed(1) + '%';
}

export function methodDetails(row: RowResult): string {
  const { digit, abc, fusion } = row;
  if (!digit || !abc || !fusion) return '';
  const bar = digit.probs.map((value, index) =>
    `<div class="digit-bar">${fieldLabel(`p_digit_${DIGITS[index]}`, String(DIGITS[index]))}
      <div style="height:${Math.max(2, value * 60)}px"></div>${percent(value)}
    </div>`).join('');
  const item = (field: string, value: string | number) =>
    `<div class="k">${fieldLabel(field)}</div><div>${value}</div>`;
  return `<div class="kv">
    ${item('score', digit.score.toFixed(2))}
    ${item('topDigit', digit.topDigit)}
    ${item('probs', `<div class="digit-bars">${bar}</div>`)}
    ${item('digit.classPredicted', digit.classPredicted)}
    ${item('classProbs', CLASSES.map(name => fieldLabel(name, name + ' (' + DIGIT_CLASS_RANGE[name].join('–') + ')') + ' ' + percent(digit.classProbs[name])).join(' · '))}
    ${item('digit.classRangeMass', percent(digit.classRangeMass))}
    ${row.run ? item('abcOrder', row.run.abcOrder) : ''}
    ${item('pCold', percent(abc.pCold))}
    ${item('pWarm', percent(abc.pWarm))}
    ${item('pHot', percent(abc.pHot))}
    ${item('abc.classPredicted', abc.classPredicted)}
    ${item('abc.classRangeMass', percent(abc.classRangeMass))}
    ${item('agree', fusion.agree ? 'Yes' : 'No')}
    ${item('gap', fusion.gap ?? '—')}
    ${item('step', fusion.step)}
    ${fusion.fusedMass === undefined ? '' : item('fusedMass', percent(fusion.fusedMass))}
    ${item('w', activeWeight(row))}
    ${item('finalClass', fusion.finalClass)}
  </div>`;
}

export function biasSummary(rows: readonly RowResult[]): string {
  const { sampleCount, pairCount, agreementRate, kappaQuadratic } = positionBias(rows);
  if (!sampleCount) return '';
  return `<div class="panel">
    <h3>${fieldLabel('positionBias')}</h3>
    <div class="kv">
      <div class="k">${fieldLabel('sampleCount')}</div><div>${sampleCount}</div>
      <div class="k">${fieldLabel('pairCount')}</div><div>${pairCount}</div>
      <div class="k">${fieldLabel('agreementRate')}</div><div>${agreementRate === null ? 'Unavailable' : percent(agreementRate)}</div>
      <div class="k">${fieldLabel('kappaQuadratic')}</div><div>${kappaQuadratic === null ? 'Undefined' : kappaQuadratic.toFixed(4)}</div>
    </div>
  </div>`;
}
