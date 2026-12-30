import { fuseCascade } from '../fusion';
import { decimal as formatNumber, missingClass, percent, rareNote } from '../articleConfig';
import type { FinalEvaluation } from '../finalEvaluation';
import { reliability } from '../metrics';
import type { ModelComparison } from '../modelComparison';
import { CLASSES, type RowResult } from '../types';

export interface EvaluationFigure {
  id: string;
  title: string;
  svg: string;
}

const ink = '#172d45';
const muted = '#485f76';
const blue = '#17639a';
const teal = '#0c303f';
const violet = '#794f86';
const classColors = { cold: blue, warm: '#d39017', hot: '#492b45' };
const systemNames = { human: 'Human', m1: 'Method 1', m2: 'Method 2', final: 'Final class', majority: 'Majority' };
const decimal = (value: number | null) => value === null ? '—' : formatNumber(value);

// Figures contain only fixed labels and aggregate statistics. Inline styling keeps downloads standalone.
function label(x: number, y: number, text: string, anchor = 'start', size = 14, color = muted, weight = 400) {
  return `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="${Math.max(size, 14)}" fill="${color}" font-weight="${weight}">${text}</text>`;
}

function figure(id: string, title: string, note: string, width: number, height: number, body: string): EvaluationFigure {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${title}">
    <title>${title}</title><desc>${note}</desc>
    <rect width="100%" height="100%" fill="white"/>
    <g font-family="Arial, sans-serif">
      ${label(18, 28, title, 'start', 18, ink, 700)}
      ${label(18, 50, note, 'start', 13)}
      ${body}
    </g></svg>`;
  return { id, title, svg };
}

function performancePlot(result: FinalEvaluation) {
  const systems = ['final', 'm1', 'm2', 'majority'] as const;
  const colors = { final: teal, m1: blue, m2: violet, majority: muted };
  return intervalPlot(systems.map(system => ({
    name: systemNames[system], color: colors[system], estimates: result.overall[system]
  })), result.metadata.compared, result.metadata.intervalLevel);
}

type Series = { name: string; color: string; estimates: FinalEvaluation['overall']['m1'] };

export function comparisonPlot(results: Series['estimates'][], n: number, level: number) {
  return intervalPlot(results.map((estimates, i) => ({
    name: 'R' + (i + 1), color: [teal, blue, violet, muted][i % 4], estimates
  })), n, level);
}

function intervalPlot(series: Series[], n: number, level: number) {
  const height = series.length * 20 + 42;
  const measures = { macroF1: 'Macro-F1', accuracy: 'Accuracy', weightedKappa: 'Quadratic weighted kappa' };
  let body = '';
  (Object.keys(measures) as (keyof typeof measures)[]).forEach((key, group) => {
    const y = 79 + group * height;
    const signed = key === 'weightedKappa';
    const x = (v: number) => 118 + (signed ? (v + 1) / 2 : v) * 292;
    body += label(18, y, measures[key], 'start', 14, ink, 700);
    for (const tick of signed ? [-1, -0.5, 0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]) {
      body += `<path d="M${x(tick)} ${y + 10}v${height - 44}" stroke="${tick === 0 ? '#97a8ba' : '#e1e8f0'}"/>`;
      body += label(x(tick), y + height - 18, String(tick), 'middle', 12);
    }
    series.forEach(({ name, color, estimates }, i) => {
      const { point, lo, hi } = estimates[key];
      const cy = y + 19 + i * 20;
      body += label(18, cy + 5, name, 'start', 14, color, i === 0 ? 700 : 400);
      body += label(492, cy + 5, decimal(point), 'end', 14, ink);
      if (point === null) return;
      body += `<g stroke="${color}"><title>${name} · ${measures[key]} ${decimal(point)} · ${level * 100}% CI [${decimal(lo)}, ${decimal(hi)}]</title>`;
      if (lo !== null && hi !== null) {
        body += `<path d="M${x(lo)} ${cy}H${x(hi)} M${x(lo)} ${cy - 4}v8 M${x(hi)} ${cy - 4}v8" stroke-width="2"/>`;
      }
      body += `<circle cx="${x(point)}" cy="${cy}" r="4.5" fill="${color}"/></g>`;
    });
  });
  return figure('performance', 'Performance on shared conversations',
    `n = ${n} · Points show estimates, lines show ${level * 100}% intervals.`, 510, 82 + 3 * height, body);
}

type Bar = { name: string; value: number | null; color: string };
type Group = { name: string; bars: Bar[] };

function bars(id: string, title: string, note: string, groups: Group[], proportions = false) {
  const max = proportions ? 1 : Math.max(1, ...groups.flatMap(group => group.bars.map(bar => bar.value ?? 0)));
  const layout = groups.map(group => 33 + 22 * group.bars.length);
  let top = 78;
  let body = '';
  groups.forEach((group, i) => {
    const y = top;
    top += layout[i];
    body += label(18, y, group.name, 'start', 14, ink, 700);
    group.bars.forEach(({ name, value, color }, j) => {
      const cy = y + (j + 1) * 22;
      const display = proportions ? decimal(value) : String(value ?? '—');
      body += label(18, cy + 5, name);
      body += label(492, cy + 5, display, 'end', 14, ink);
      if (value === null) return;
      body += `<rect x="118" y="${cy - 6}" width="292" height="12" fill="#eef2f7" rx="3"/>
        <rect x="118" y="${cy - 6}" width="${292 * value / max}" height="12" fill="${color}" rx="3"><title>${group.name} · ${name} ${display}</title></rect>`;
    });
  });
  return figure(id, title, note, 510, top - 10, body);
}

export function comparisonCoveragePlot(results: ModelComparison['results']) {
  return bars('comparison-coverage', 'Coverage by run', 'Share of rows assigned a final class.',
    ([
      { name: 'All uploaded rows', key: 'coverage', color: blue },
      { name: 'Valid rows', key: 'validCoverage', color: teal },
      { name: 'Matched conversations', key: 'matchedCoverage', color: violet }
    ] as const).map(({ name, key, color }) => ({
      name,
      bars: results.map((run, i) => ({ name: 'R' + (i + 1), value: run[key], color }))
    })), true);
}

export function comparisonClassPlot(results: ModelComparison['results'], n: number) {
  return bars('comparison-class-f1', 'F1 by human label', `Shared labeled decisions · n = ${n}`,
    CLASSES.map((cls, index) => ({
      name: `${cls} · n = ${results[0].classes[index].support}`,
      bars: results.map((run, i) => ({
        name: 'R' + (i + 1), value: run.classes[index].f1, color: classColors[cls]
      }))
    })), true);
}

export function evaluationGraphs(r: FinalEvaluation) {
  const distributions = (['human', 'm1', 'm2', 'final'] as const).filter(key =>
    key === 'human' ? r.metadata.labeledCount : key === 'final' ? r.metadata.n - r.metadata.reviews : true);
  const max = Math.max(1, ...distributions.map(key => CLASSES.reduce((sum, c) => sum + r.distributions[key][c], 0)));
  let distributionBars = CLASSES.map((c,i) => `<rect x="${118+i*126}" y="69" width="14" height="14" rx="2" fill="${classColors[c]}"/>` +
    label(139+i*126,81,c)).join('');
  distributions.forEach((key,i) => {
    const y = 112 + 38 * i;
    distributionBars += label(18, y + 5, systemNames[key], 'start', 14, ink);
    let x = 118;
    for (const cls of CLASSES) {
      const count = r.distributions[key][cls];
      const width = count * 370 / max;
      distributionBars += `<rect x="${x}" y="${y-12}" width="${width}" height="24" fill="${classColors[cls]}"><title>${cls} · ${count}</title></rect>`;
      if (width > String(count).length * 9 + 10) {
        distributionBars += label(x + width / 2, y + 5, String(count), 'middle', 14, cls === 'warm' ? ink : 'white', 700);
      }
      x += width;
    }
  });
  const steps = { agreement: 'Agreement', softVote: 'Soft vote', review: 'Review' };
  const decisions = [
    { name: 'Decisions by step', bars: r.cascade.steps.filter(s => s.count).map(({ step, count }) =>
      ({ name: steps[step], value: count, color: step === 'review' ? violet : blue })) },
    { name: 'Gap between methods', bars: r.cascade.gaps.map(({ gap, count }) =>
      ({ name: ['Same', 'Adjacent', 'Opposite'][gap], value: count, color: teal })) },
    { name: 'Final class error distance · labeled decisions', bars: r.distance.map(({ distance, count }) =>
      ({ name: distance, value: count, color: muted })) }
  ];
  const classMetrics = r.perClass.map(row => ({
    name: `${row.label} · n = ${row.support} ${row.support ? rareNote(row.support) : missingClass}`,
    bars: (['precision', 'recall', 'f1'] as const).map(key => ({
      name: key === 'f1' ? 'F1' : key, value: row.support ? row[key] : null, color: classColors[row.label]
    }))
  }));
  const graphs = [figure('class-distributions', 'Class distributions', 'Conversation counts by source and class.', 510, 108 + 38 * distributions.length, distributionBars)];
  if (r.metadata.compared) {
    graphs.unshift(performancePlot(r));
    graphs.push(bars('class-metrics', 'Final class by human label', 'Precision, recall and F1 on a 0–1 scale. A dash means undefined.', classMetrics, true));
  }
  graphs.push(bars('decisions', r.metadata.compared ? 'Cascade decisions and errors' : 'Cascade decisions',
    `Counts · ${r.metadata.n} successful conversations · ${r.metadata.compared} labeled decisions`, r.metadata.compared ? decisions : decisions.slice(0, 2)));
  return graphs;
}

/** A shared color scale across all three systems keeps equal values visually comparable. */
export function matrixFigure(r: FinalEvaluation, system: keyof FinalEvaluation['matrices'], view: 'raw' | 'normalized') {
  return matrixPlot(r.matrices[system], system, view, r.metadata.compared,
    Math.max(1, ...Object.values(r.matrices).flatMap(m => m.raw.flat())));
}

export function matrixPlot(matrix: FinalEvaluation['matrices']['final'], system: keyof FinalEvaluation['matrices'],
  view: 'raw' | 'normalized', n: number, maxCount: number) {
  const normalized = view === 'normalized';
  const max = normalized ? 1 : maxCount;
  let body = label(211, 78, 'Predicted class', 'middle', 14, ink, 700);
  body += label(14, 102, 'Human', 'start', 14, ink, 700);
  CLASSES.forEach((human, i) => {
    const y = 114 + i * 66;
    const support = matrix.raw[i].reduce((sum, value) => sum + value, 0);
    body += label(119 + i * 92, 102, human, 'middle');
    body += label(14, y + 28, human, 'start', 14, ink);
    body += label(14, y + 46, 'n=' + support, 'start', 12);
    CLASSES.forEach((predicted, j) => {
      const value = matrix[view][i][j];
      const x = 75 + j * 92;
      const text = value === null ? '—' : normalized ? percent(value) : String(value);
      const t = (value ?? 0) / max;
      const fill = value === null ? '#f2f3f5' : `rgb(${Math.round(235 - 210 * t)},${Math.round(244 - 167 * t)},${Math.round(255 - 106 * t)})`;
      body += `<g><title>Human ${human} · predicted ${predicted} · ${value === null ? missingClass : text} (${matrix.raw[i][j]} of ${support})</title>
        <rect x="${x}" y="${y}" width="88" height="62" rx="4" fill="${fill}" ${i === j ? 'stroke="#10283f" stroke-width="2"' : ''}/>
        ${label(x + 44, y + 37, text, 'middle', 17, t >= 0.665 ? 'white' : '#040e1a', 700)}</g>`;
    });
  });
  return figure(`matrix-${system}-${view}`, systemNames[system] + ' confusion matrix',
    `n = ${n} · ${normalized ? 'Percentage within each human label' : 'Conversation counts'}`, 364, 326, body);
}

/** Preserve the original score histogram and occupied-bin calibration curves in the supplement. */
export function supportingGraphs(rows: readonly RowResult[]) {
  const scored = rows.filter(row => row.status === 'ok' && row.digit && row.abc);
  const labeled = scored.filter(row => row.label && fuseCascade(row.digit, row.abc).finalClass !== 'review');
  const bins = Array<number>(10).fill(0);
  for (const row of scored) bins[Math.min(bins.length - 1, Math.floor(row.digit!.score / 10))]++;
  const maximum = Math.max(...bins, 1);
  let histogram = '';
  bins.forEach((count, i) => {
    const h = count * 150 / maximum;
    const x = 25 + 46 * i;
    histogram += `<rect x="${x}" y="${235-h}" width="41" height="${h}" fill="${blue}"/>`;
    histogram += label(x+20, 228-h, String(count), 'middle', 14, ink);
    histogram += label(x, 256, String(i*10), 'middle');
  });
  histogram += label(484, 256, '100', 'middle');
  const score = figure('method-1-scores', 'Method 1 score distribution', 'Bars show conversation counts by score interval.', 510, 271, histogram);
  if (!labeled.length) return { score };
  const y = labeled.map(row => row.label === 'hot' ? 1 : 0);
  let plot = label(48, 83, 'Observed hot share');
  plot += label(270, 361, 'Mean estimated probability of hot', 'middle');
  for (const tick of [0, 0.25, 0.5, 0.75, 1]) {
    const x = 55 + tick * 415, cy = 314 - tick * 210;
    plot += `<path d="M55 ${cy}H470 M${x} 104V314" stroke="#dbe2eb"/>`;
    plot += label(x, 334, String(tick), 'middle') + label(45, cy+5, String(tick), 'end');
  }
  plot += '<path d="M55 314L470 104" stroke="#68737d" stroke-width="2" stroke-dasharray="4 6"/>';
  for (const method of ['m1','m2'] as const) {
    const scores = labeled.map(r => method === 'm1' ? r.digit!.classProbs.hot : r.abc!.pHot);
    const points = reliability(scores, y).filter(p => p.count).map(p => [55+415*p.meanProbability, 314-210*p.accuracy]);
    const color = method === 'm1' ? blue : ink;
    plot += `<polyline points="${points.map(p => p.join(',')).join(' ')}" stroke="${color}" fill="none" stroke-width="2"/>`;
    for (const [x,cy] of points) {
      plot += method === 'm1' ? `<circle cx="${x}" cy="${cy}" r="6" fill="${color}"/>` :
        `<rect x="${x-4}" y="${cy-4}" width="8" height="8" fill="white" stroke="${color}" stroke-width="2"/>`;
    }
  }
  return { score, calibration: figure('calibration', 'Hot probability calibration',
    'Circles = Method 1 · Squares = Method 2 · Dashed line = ideal', 510, 375, plot) };
}
