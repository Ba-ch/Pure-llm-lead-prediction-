import type { ClassName, Turn } from './types';
import { CLASSES } from './types';

/**
 * Parse a conversation written with "bot:" / "user:" markers (case-insensitive,
 * tolerant to spaces, colons variants and line breaks).
 *
 * - Missing marker: wraps the whole text as a single "user" turn.
 * - Empty text: returns an empty array.
 * - Consecutive markers: each marker starts a new turn (content may be empty).
 */
export function parseConversation(text: string): Turn[] {
  if (!text) return [];
  const normalised = text.replace(/\r\n/g, '\n');

  // Match "bot" or "user" at line start, followed by a colon variant (":" or "：").
  // Allow surrounding spaces and the French non-breaking space.
  const markerRe = /(^|\n)[ \t\u00A0]*(bot|user|agent|assistant|prospect|client)[ \t\u00A0]*[:：][ \t\u00A0]*/gi;

  const matches: { role: 'bot' | 'user'; start: number; end: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = markerRe.exec(normalised)) !== null) {
    const raw = m[2].toLowerCase();
    const role: 'bot' | 'user' = (raw === 'user' || raw === 'prospect' || raw === 'client')
      ? 'user'
      : 'bot';
    matches.push({ role, start: m.index + (m[1] ? m[1].length : 0), end: markerRe.lastIndex });
  }

  if (matches.length === 0) {
    return [{ role: 'user', content: normalised.trim() }];
  }

  const turns: Turn[] = [];
  const firstStart = matches[0].start;
  if (firstStart > 0) {
    const preamble = normalised.slice(0, firstStart).trim();
    if (preamble) turns.push({ role: 'bot', content: preamble });
  }
  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const next = matches[i + 1];
    const content = normalised.slice(cur.end, next ? next.start : normalised.length).trim();
    turns.push({ role: cur.role, content });
  }
  return turns;
}

/** Serialise turns back to the canonical bot:/user: form expected by the LLM. */
export function formatConversation(turns: Turn[]): string {
  return turns.map(t => `${t.role} : ${t.content}`).join('\n');
}

export interface LabelSynonyms {
  cold: string[];
  warm: string[];
  hot: string[];
}

export const DEFAULT_SYNONYMS: LabelSynonyms = {
  cold: ['cold', 'cold lead', 'froid', '0'],
  warm: ['warm', 'warm lead', 'tiede', 'tiède', '1'],
  hot: ['hot', 'hot lead', 'chaud', '2']
};

function labelKey(value: unknown): string {
  return String(value ?? '').normalize('NFC').toLowerCase().replace(/\s+/g, '');
}

function labelLookup(synonyms: LabelSynonyms): Map<string, ClassName> {
  const classes = new Map<string, ClassName>();
  for (const className of CLASSES) {
    for (const alias of synonyms[className]) {
      const key = labelKey(alias);
      if (!key) continue;
      const existing = classes.get(key);
      if (existing && existing !== className) {
        throw new Error(`“${alias.trim()}” matches both ${existing} and ${className}. Assign it to one class.`);
      }
      classes.set(key, className);
    }
  }
  return classes;
}

/** Return the canonical class or null if unknown. Case/whitespace-insensitive. */
export function normaliseLabel(raw: unknown, syn: LabelSynonyms = DEFAULT_SYNONYMS): ClassName | null {
  return labelLookup(syn).get(labelKey(raw)) ?? null;
}

/** Validate a batch of labels. Returns known labels and unknown (row, value) pairs. */
export function normaliseLabels(
  values: readonly unknown[],
  syn: LabelSynonyms = DEFAULT_SYNONYMS
): { labels: (ClassName | null)[]; unknown: { row: number; value: string }[] } {
  const labels: (ClassName | null)[] = [];
  const unknown: { row: number; value: string }[] = [];
  const classes = labelLookup(syn);
  values.forEach((v, i) => {
    const key = labelKey(v);
    if (!key) {
      labels.push(null);
      return;
    }
    const n = classes.get(key) ?? null;
    if (n === null) unknown.push({ row: i + 1, value: String(v) });
    labels.push(n);
  });
  return { labels, unknown };
}
