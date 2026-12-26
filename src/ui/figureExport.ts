import { caption, fileName, type Identity } from '../articleExports';
import { downloadBlob } from '../csv';
import type { EvaluationFigure } from './evaluationFigures';

const DPI = 300;
const CSS_PPI = 96;

/** PNG canvas encoders normally tag images at screen resolution. Replace that chunk at print resolution. */
export function printPng(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const chunk = new Uint8Array(21);
  const fields = new DataView(chunk.buffer);
  fields.setUint32(0, 9);
  chunk.set([112, 72, 89, 115], 4); // pHYs
  const perMetre = Math.round(DPI / 0.0254);
  fields.setUint32(8, perMetre);
  fields.setUint32(12, perMetre);
  chunk[16] = 1;
  let crc = 0xffffffff;
  for (const byte of chunk.subarray(4, 17)) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  fields.setUint32(17, crc ^ 0xffffffff);
  const parts = [bytes.slice(0, 8)];
  for (let offset = 8; offset < bytes.length;) {
    const end = offset + view.getUint32(offset) + 12;
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    if (type !== 'pHYs') parts.push(bytes.slice(offset, end));
    if (type === 'IHDR') parts.push(chunk);
    offset = end;
  }
  return new Blob(parts, { type: 'image/png' });
}

async function downloadPng(svg: string, filename: string) {
  const image = new Image();
  image.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.naturalWidth * DPI / CSS_PPI);
    canvas.height = Math.round(image.naturalHeight * DPI / CSS_PPI);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas unavailable');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const png = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG unavailable')), 'image/png'));
    const link = document.createElement('a');
    link.href = URL.createObjectURL(printPng(new Uint8Array(await png.arrayBuffer())));
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  } finally {
    URL.revokeObjectURL(image.src);
  }
}

export function figureCard(figure: EvaluationFigure, group: Identity, n: number) {
  const card = document.createElement('figure');
  card.dataset.figure = figure.id;
  card.innerHTML = figure.svg;
  const svg = card.querySelector('svg')!;
  const width = Number(svg.getAttribute('width')), height = Number(svg.getAttribute('height'));
  const source = caption(group, n);
  const legend = figure.id.startsWith('matrix-') ? 'Darker cells indicate larger values. Outlined cells match.' : '';
  const lines = [legend, group.dataset, `${group.provider} · ${group.model} · n = ${n}`].filter(Boolean).flatMap(text => {
    const segments: string[] = [];
    let rest = text;
    const limit = Math.floor((width - 36) / 9);
    while (rest.length > limit) {
      const split = rest.lastIndexOf(' ', limit);
      const end = split > 0 ? split : limit;
      segments.push(rest.slice(0, end));
      rest = rest.slice(end).trimStart();
    }
    if (rest) segments.push(rest);
    return segments;
  });
  const h = height + 20 * lines.length + 12;
  svg.setAttribute('height', String(h));
  svg.setAttribute('viewBox', `0 0 ${width} ${h}`);
  lines.forEach((text, i) => {
    const line = document.createElementNS(svg.namespaceURI, 'text');
    line.setAttribute('x', '18');
    line.setAttribute('y', String(height + 13 + 20 * i));
    line.setAttribute('font-size', '14');
    line.setAttribute('fill', '#384960');
    line.textContent = text;
    svg.querySelector('g')!.append(line);
  });
  const xml = new XMLSerializer().serializeToString(svg);
  const controls = document.createElement('figcaption');
  controls.setAttribute('aria-label', source);
  for (const format of ['svg','png']) {
    const button = document.createElement('button');
    button.className = 'secondary';
    button.textContent = format === 'png' ? `PNG · ${DPI} dpi` : 'SVG';
    button.setAttribute('aria-label', 'Download ' + figure.title + ' ' + format.toUpperCase());
    button.onclick = async () => {
      const filename = fileName(group, n, figure.id, format);
      if (format === 'svg') downloadBlob(filename, xml, 'image/svg+xml;charset=utf-8');
      else try { await downloadPng(xml, filename); }
      catch { button.textContent = 'PNG unavailable · retry'; }
    };
    controls.append(button);
  }
  card.append(controls);
  return card;
}
