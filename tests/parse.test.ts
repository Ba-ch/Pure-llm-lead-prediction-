import { describe, it, expect } from 'vitest';
import { conversationTurns, formatConversation, parseConversation, normaliseLabel, normaliseLabels } from '../src/parse';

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

  it('leaves unlabeled text for contextual attribution instead of assuming it is the customer', () => {
    expect(parseConversation('juste du texte')).toEqual([
      { role: 'unattributed', content: 'juste du texte' }
    ]);
    expect(parseConversation('Should I book it?\nNo thanks.')).toEqual([
      { role: 'unattributed', content: 'Should I book it?\nNo thanks.' }
    ]);
  });

  it('recognizes roles across languages, timestamps, handoffs and consecutive turns', () => {
    const turns = parseConversation([
      '[10:23] CUSTOMER: I need evening classes.',
      '[Chatbot] Please wait.',
      '10:25:10 - Sales rep: Is Tuesday OK?',
      'Alex (conseillère) : À 19 h ?',
      'Cliente — Parfait.',
      '12/12/2025, 10:27 - Client: Je confirme.'
    ].join('\r\n'));
    expect(turns.map(t => t.role)).toEqual(['user', 'bot', 'bot', 'bot', 'user', 'user']);
    expect(turns.map(t => t.content)).toEqual([
      'I need evening classes.', 'Please wait.', 'Is Tuesday OK?', 'À 19 h ?', 'Parfait.', 'Je confirme.'
    ]);
    expect(parseConversation(formatConversation(turns))).toEqual(turns);
  });

  it('uses the same role aliases in structured messages without reparsing message content', () => {
    expect(conversationTurns([
      { role: 'sales_representative', content: 'I suggest Monday.' },
      { role: 'BUYER', content: 'Your agent: Monday is full.' },
      { role: 'commerciale', content: 'Mardi ?' },
      { role: 'Acheteuse', content: 'Oui' }
    ])).toEqual([
      { role: 'bot', content: 'I suggest Monday.' },
      { role: 'user', content: 'Your agent: Monday is full.' },
      { role: 'bot', content: 'Mardi ?' },
      { role: 'user', content: 'Oui' }
    ]);
    expect(() => conversationTurns([{ role: 'system', content: 'Test' }])).toThrow('Invalid role');
  });

  it('keeps distinct speakers stable without exposing names or inferring roles from order', () => {
    const participants = parseConversation('Jo Martin: Can I help?\nSam: I need a room.\nJo Martin: When?');
    const numbered = conversationTurns([
      { role: 'SPEAKER_02', content: 'Can I help?' },
      { role: 'SPEAKER_01', content: 'I need a room.' },
      { role: 'SPEAKER_02', content: 'When?' }
    ]);
    expect(participants).toEqual(numbered);
    expect(participants.map(t => t.role)).toEqual(['speaker 1', 'speaker 2', 'speaker 1']);
    const scored = formatConversation(participants);
    expect(scored).not.toMatch(/Martin|Sam/);
    expect(parseConversation(scored)).toEqual(participants);
  });

  it('keeps metadata and multi-line text intact and handles traditional inline markers', () => {
    expect(parseConversation('Subject: Appointment\nSales: Hello! Customer: Hi\nNote: Afternoon only.')).toEqual([
      { role: 'unattributed', content: 'Subject: Appointment' },
      { role: 'bot', content: 'Hello!' },
      { role: 'user', content: 'Hi\nNote: Afternoon only.' }
    ]);
  });

  it('distinguishes quoted text from a customer response on the same line', () => {
    expect(parseConversation('Sales (Jo): Quoting the customer: book it.')).toEqual([
      { role: 'bot', content: 'Quoting the customer: book it.' }
    ]);
    expect(parseConversation('Conseiller 2: Je confirme ? Client: Non.')).toEqual([
      { role: 'bot', content: 'Je confirme ?' }, { role: 'user', content: 'Non.' }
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
