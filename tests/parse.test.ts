import { describe, it, expect } from 'vitest';
import { parseConversation, normaliseLabel, normaliseLabels } from '../src/parse';

describe('parseConversation', () => {
  it('parses bot/user markers in lower case', () => {
    const t = parseConversation('bot: bonjour\nuser: salut');
    expect(t).toEqual([
      { role: 'bot', content: 'bonjour' },
      { role: 'user', content: 'salut' }
    ]);
  });

  it('is case-insensitive and tolerates spaces', () => {
    const t = parseConversation('  BOT :   hi  \nUser :  hey ');
    expect(t).toEqual([
      { role: 'bot', content: 'hi' },
      { role: 'user', content: 'hey' }
    ]);
  });

  it('wraps marker-less text as a single user turn', () => {
    expect(parseConversation('juste du texte')).toEqual([
      { role: 'user', content: 'juste du texte' }
    ]);
  });

  it('returns [] for empty input', () => {
    expect(parseConversation('')).toEqual([]);
  });

  it('handles consecutive markers with empty bodies', () => {
    const t = parseConversation('bot:\nuser:\nbot: ok');
    expect(t).toEqual([
      { role: 'bot', content: '' },
      { role: 'user', content: '' },
      { role: 'bot', content: 'ok' }
    ]);
  });

  it('accepts assistant/prospect as role aliases', () => {
    const t = parseConversation('assistant: a\nprospect: b');
    expect(t[0].role).toBe('bot');
    expect(t[1].role).toBe('user');
  });
});

describe('normaliseLabel', () => {
  it('maps French and numeric synonyms', () => {
    expect(normaliseLabel('COLD')).toBe('cold');
    expect(normaliseLabel(' Froid ')).toBe('cold');
    expect(normaliseLabel('Tiède')).toBe('warm');
    expect(normaliseLabel('chaud')).toBe('hot');
    expect(normaliseLabel(2)).toBe('hot');
  });
  it('accepts the default lead labels regardless of case or spacing', () => {
    expect(normaliseLabels([' Cold Lead ', 'WARM   LEAD', 'Hot\u00a0Lead']).labels).toEqual(['cold', 'warm', 'hot']);
  });
  it('applies the same normalization to custom aliases and imported labels', () => {
    const aliases = { cold: ['Not Interested'], warm: ['Follow Up'], hot: ['Ready to Buy'] };
    expect(normaliseLabel(' ready TO  buy ', aliases)).toBe('hot');
    expect(normaliseLabels(['Not interested', 'FOLLOW UP', 'Ready   to buy', ' '], aliases)).toEqual({
      labels: ['cold', 'warm', 'hot', null], unknown: []
    });
  });
  it('returns null for unknown', () => {
    expect(normaliseLabel('rouge')).toBeNull();
    expect(normaliseLabel('')).toBeNull();
    expect(normaliseLabel(null)).toBeNull();
  });
});

describe('normaliseLabels', () => {
  it('rejects aliases that map to different classes after normalization', () => {
    const aliases = { cold: ['review later'], warm: ['Review  Later'], hot: ['hot lead'] };
    expect(() => normaliseLabels(['review later'], aliases)).toThrow('matches both cold and warm');
  });

  it('lists unknowns with row numbers', () => {
    const { labels, unknown } = normaliseLabels(['cold', 'xyz', 'hot']);
    expect(labels).toEqual(['cold', null, 'hot']);
    expect(unknown).toEqual([{ row: 2, value: 'xyz' }]);
  });
});
