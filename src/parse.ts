import type { ClassName, Role, Turn } from './types';
import { CLASSES } from './types';

const customerLabels = new Set([
  'user', 'customer', 'client', 'cliente', 'prospect', 'buyer', 'lead', 'consumer', 'shopper',
  'end user', 'utilisateur', 'utilisatrice', 'acheteur', 'acheteuse', 'prospective customer'
]);
const providerLabels = new Set([
  'bot', 'chatbot', 'assistant', 'ai', 'ai assistant', 'virtual assistant', 'agent', 'human agent',
  'sales', 'salesperson', 'sales person', 'sales rep', 'sales representative', 'sales agent',
  'sales advisor', 'sales team', 'sales/bot', 'seller', 'advisor', 'rep', 'representative', 'support', 'support agent',
  'customer support', 'customer service', 'customer service agent', 'service client',
  'commercial', 'commerciale', 'agent commercial', 'conseiller', 'conseillere',
  'conseiller commercial', 'conseillere commerciale', 'vendeur', 'vendeuse', 'assistant virtuel'
]);

function labelKeyForRole(value: string): string {
  return value.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[\s_-]+/g, ' ');
}

function explicitRole(key: string): 'user' | 'bot' | undefined {
  const base = key.replace(/ #?\d+$/, '');
  if (customerLabels.has(base)) return 'user';
  if (providerLabels.has(base)) return 'bot';
  return undefined;
}

// A name or diarization ID identifies a speaker, not which side they represent.
// Replace it before anonymization so repeated turns stay linked without sending names.
function speakerResolver() {
  const speakers = new Map<string, number>();
  return (label: string): Role | undefined => {
    const key = labelKeyForRole(label);
    const tagged = key.match(/^(.+?) *\(([^()]+)\)$/);
    const role = tagged ? explicitRole(tagged[1]) ?? explicitRole(tagged[2]) : explicitRole(key);
    if (role) return role;
    if (key === 'unattributed') return 'unattributed';

    const numbered = /^(?:speaker|person|participant|intervenant|locuteur|s)\s*(?:\d+|[a-z])$/.test(key);
    const named = /^\p{Lu}[\p{L}'’.-]*(?: +\p{Lu}[\p{L}'’.-]*){0,2}$/u.test(label);
    if (!numbered && !named) return;
    if (/^(?:subject|objet|re|fw|fwd|from|de|to|cc|bcc|date|sent|envoye|name|nom|phone|tel|email|note|price|prix|order|system|redacted)$/.test(key)) return;
    const id = speakers.get(key) ?? speakers.size + 1;
    speakers.set(key, id);
    return `speaker ${id}`;
  };
}

const timestamp = /^(?:\[?\d{1,4}[./-]\d{1,2}[./-]\d{1,4}[, T]+|\[?)\d{1,2}:\d\d(?::\d\d(?:[.,]\d+)?)?(?:\s*[ap]m)?\]?\s*(?:[-–—]\s*)?/i;
const bracketLabel = /^\[([^\]]{1,60})\]\s*(?:[:：–—-]\s*)?(.*)$/;
const lineLabel = /^([^:：]{1,60}?)(?:\s*[:：]|\s+[-–—]\s+)\s*(.*)$/;
// Only the original bot/user format permits a change of speaker mid-sentence.
// A mention like "quoting the customer: ..." must stay with the author.
const inlineLabel = /(?:^|[ \t]+)(bot|user)\s*[:：]\s*|(?<=[.!?…])[ \t]+([\p{L}_-]+(?:[ \t]+[\p{L}_-]+){0,3})\s*[:：]\s*/giu;

export function parseConversation(text: string): Turn[] {
  if (!text.trim()) return [];
  const resolve = speakerResolver();
  const turns: Turn[] = [];
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    const body = line.trim().replace(timestamp, '');
    const match = bracketLabel.exec(body) ?? lineLabel.exec(body);
    const role = match && resolve(match[1].trim());
    if (!role || !match) {
      if (!turns.length) turns.push({ role: 'unattributed', content: line });
      else turns[turns.length - 1].content += '\n' + line;
      continue;
    }
    const message = match[2];
    let current = role;
    let start = 0;
    for (const marker of message.matchAll(inlineLabel)) {
      const next = explicitRole(labelKeyForRole(marker[1] ?? marker[2]));
      if (!next) continue;
      turns.push({ role: current, content: message.slice(start, marker.index) });
      current = next;
      start = marker.index! + marker[0].length;
    }
    turns.push({ role: current, content: message.slice(start) });
  }
  return turns.map(t => ({ role: t.role, content: t.content.trim() }))
    .filter(t => t.role !== 'unattributed' || t.content);
}

/** Preserve structured turns without reinterpreting role-like text inside a message. */
export function conversationTurns(cell: unknown): Turn[] {
  if (cell == null) return [];
  if (typeof cell === 'string' || typeof cell === 'number') return parseConversation(String(cell));
  if (!Array.isArray(cell)) throw new Error('Expected conversation text or a list of messages.');
  const resolve = speakerResolver();
  return cell.map((message: unknown, index) => {
    if (message && typeof message === 'object' && 'role' in message && 'content' in message &&
        typeof message.role === 'string' && typeof message.content === 'string') {
      const role = resolve(message.role.trim());
      if (role) return { role, content: message.content };
    }
    throw new Error('Invalid role or content in message ' + (index + 1) + '.');
  });
}

/** Keep unresolved speaker IDs available to both scoring prompts. */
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
