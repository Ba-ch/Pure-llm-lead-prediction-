import Papa from 'papaparse';
import { normaliseLabel } from './parse';
import type { ClassName } from './types';

export interface ComparisonRow {
  id: string;
  label: ClassName | null;
  final: ClassName | null;
  review: boolean;
  digit: ClassName | null;
  abc: ClassName | null;
  conversation: string;
  excerpt: string;
}

export interface ComparisonRun {
  file: string;
  name: string;
  provider: string;
  model: string;
  w: number | null;
  digitPromptHash: string;
  abcPromptHash: string;
  order: string;
  scoringVersion: string;
  rows: Map<string, ComparisonRow>;
}

// Read recorded predictions directly. Summary files have rounded probabilities and
// do not contain enough evidence to reproduce the original soft vote exactly.
export function parseComparisonCsv(file: string, csv: string): ComparisonRun {
  const parsed = Papa.parse<string[]>(csv.replace(/^\uFEFF/, ''), { skipEmptyLines: 'greedy' });
  const error = parsed.errors.find(e => e.code !== 'UndetectableDelimiter');
  if (error) throw new Error('CSV read error. ' + error.message);
  const [header, ...records] = parsed.data;
  const keys = header?.map(h => h.trim().toLowerCase()) ?? [];
  if (!keys.includes('id') || !keys.includes('final_class')) {
    throw new Error('Choose a conversation results CSV with id and final_class columns. Summary tables and data dictionaries cannot be compared.');
  }
  if (new Set(keys).size !== keys.length) throw new Error('Duplicate column names. Each CSV column must be unique.');
  if (!records.length) throw new Error('No conversations found.');
  const columns = new Map(keys.map((key, i) => [key, i]));
  const rows = new Map<string, ComparisonRow>();
  const metadata = new Map<string, string>();
  for (const [index, cells] of records.entries()) {
    const fail = (message: string) => new Error('Record ' + (index + 1) + ' — ' + message);
    if (cells.length !== keys.length) throw fail('Column count differs from the header.');
    const value = (key: string) => cells[columns.get(key) ?? -1]?.trim() ?? '';
    const id = value('id');
    if (!id) throw fail('Missing conversation ID.');
    if (rows.has(id)) throw fail('Duplicate conversation ID ' + id + '. Use one row per conversation.');
    const status = value('status').toLowerCase();
    if (columns.has('status') && !['ok', 'invalid', 'invalid_output', 'error'].includes(status)) {
      throw fail('Expected status ok, invalid, invalid_output or error.');
    }
    const ok = !status || status === 'ok';
    const readClass = (key: string, required = false) => {
      const raw = value(key);
      if (!raw && !required) return null;
      const cls = normaliseLabel(raw);
      if (!cls) throw fail('Check ' + key + '. Expected cold, warm or hot (0, 1 or 2).');
      return cls;
    };
    const review = ok && value('final_class').toLowerCase() === 'review';
    const final = ok && !review ? readClass('final_class', true) : null;
    for (const key of ['provider', 'model', 'w', 'digitprompthash', 'abcprompthash', 'abc_order', 'scoringversion']) {
      const cell = value(key);
      if (!cell) continue;
      if (key === 'w' && !(Number(cell) >= 0 && Number(cell) <= 1)) throw fail('Weight w must be between 0 and 1.');
      const entry = key === 'w' ? String(Number(cell)) : cell;
      if (metadata.has(key) && metadata.get(key) !== entry) throw fail('Mixed ' + key + ' values. Upload one run per CSV.');
      metadata.set(key, entry);
    }
    rows.set(id, {
      id, label: readClass('label'), final, review,
      digit: ok ? readClass('class_digit') : null, abc: ok ? readClass('class_abc') : null,
      conversation: value('conversation_as_scored').replace(/\r\n?/g, '\n'),
      excerpt: value('excerpt').replace(/\s+/g, ' ')
    });
  }
  const model = metadata.get('model') ?? '';
  return {
    file, name: model || file.replace(/\.csv$/i, ''), provider: metadata.get('provider') ?? '', model,
    w: metadata.has('w') ? Number(metadata.get('w')) : null,
    digitPromptHash: metadata.get('digitprompthash') ?? '', abcPromptHash: metadata.get('abcprompthash') ?? '',
    order: metadata.get('abc_order') ?? '', scoringVersion: metadata.get('scoringversion') ?? '', rows
  };
}
