import { conversationTurns, formatConversation, normaliseLabels, type LabelSynonyms } from './parse';
import type { ClassName } from './types';

export interface PredictionColumns {
  prediction: string;
  label: string;
  text: string;
  id: string;
}

/** A saved decision has no implied method probabilities or fusion step. */
export interface PredictionRow {
  id: string;
  text: string;
  prediction: ClassName | 'review' | null;
  label: ClassName | null;
}

export interface PredictionFile {
  name: string;
  columns: PredictionColumns;
  rows: PredictionRow[];
}

export function suggestPredictionColumns(headers: string[]): PredictionColumns {
  const find = (...names: string[]) => {
    for (const name of names) {
      const column = headers.find(h => h.toLowerCase().replace(/[\s_-]/g, '') === name);
      if (column) return column;
    }
    return '';
  };
  const text = find('conversationasscored', 'conversation', 'text', 'messages', 'message', 'transcript', 'excerpt');
  const id = find('id', 'conversationid', 'rowid');
  const human = find('humanlabel', 'groundtruth', 'truelabel', 'referencelabel', 'actual', 'ytrue');
  const label = find('label', 'label1');
  const prediction = find('finalclass', 'llmprediction', 'llmlabel', 'predictedlabel', 'prediction', 'predictedclass',
    'classpredicted', 'modelprediction', 'predicted', 'ypred', 'class', 'intent') || label;
  return { prediction, label: human || (label !== prediction ? label : ''), text, id };
}

function readText(value: unknown): string {
  if (Array.isArray(value)) {
    try { return formatConversation(conversationTurns(value)); } catch { /* Keep unrecognized transcripts readable. */ }
  }
  return value && typeof value === 'object' ? JSON.stringify(value) : String(value ?? '');
}

export function readPredictions(
  records: Record<string, unknown>[], columns: PredictionColumns, synonyms: LabelSynonyms
): PredictionRow[] {
  const { prediction, label, text, id } = columns;
  if (!prediction) throw new Error('Choose the column containing the LLM predictions.');
  if (label === prediction) throw new Error('Choose a separate human label column or leave it empty.');
  const values = records.map(row => {
    // Failed rows in the app's CSV can also have a fallback "review" decision.
    if (prediction === 'final_class' && ['invalid', 'invalid_output', 'error'].includes(String(row.status))) return '';
    return String(row[prediction] ?? '').trim();
  });
  const reviews = values.map(v => v.toLowerCase() === 'review');
  function mapColumn(column: string, cells: unknown[]) {
    const { labels, unknown } = normaliseLabels(cells, synonyms);
    if (unknown.length) {
      const examples = unknown.slice(0, 5).map(u => `row ${u.row} “${u.value}”`).join(', ');
      throw new Error(`Unrecognized values in “${column}” (${examples}). Check the column or edit the label mapping.`);
    }
    return labels;
  }
  const predictions = mapColumn(prediction, values.map((v, i) => reviews[i] ? '' : v));
  const labels = label ? mapColumn(label, records.map(row => row[label])) : [];
  return records.map((row, index) => ({
    id: (id && String(row[id] ?? '').trim()) || String(index + 1),
    text: text ? readText(row[text]) : '',
    prediction: reviews[index] ? 'review' : predictions[index],
    label: labels[index] ?? null
  }));
}

export function comparable(row: PredictionRow): row is PredictionRow & { prediction: ClassName; label: ClassName } {
  return !!row.label && !!row.prediction && row.prediction !== 'review';
}
