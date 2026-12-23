import { describe, it, expect } from 'vitest';
import { anonymise, validateCustomPatterns } from '../src/anonymize';

describe('anonymise', () => {
  it('masks emails', () => {
    expect(anonymise('contact: foo.bar@example.com merci')).toContain('[EMAIL]');
  });
  it('masks phones in several formats', () => {
    expect(anonymise('appelle 06 12 34 56 78')).toContain('[TEL]');
    expect(anonymise('tel +33 (0)1 23 45 67 89 ok')).toContain('[TEL]');
    expect(anonymise('555-123-4567')).toContain('[TEL]');
  });
  it('applies custom patterns', () => {
    const r = anonymise('ref CLIENT-123 interne', { emails: false, phones: false, customPatterns: ['CLIENT-\\d+'] });
    expect(r).toContain('[REDACTED]');
  });
  it('ignores invalid custom regex silently', () => {
    expect(() => anonymise('x', { emails: false, phones: false, customPatterns: ['('] })).not.toThrow();
  });
  it('returns empty for empty input', () => {
    expect(anonymise('')).toBe('');
  });
});

describe('validateCustomPatterns', () => {
  it('flags invalid regex', () => {
    const e = validateCustomPatterns(['ok', '(']);
    expect(e).toHaveLength(1);
    expect(e[0].index).toBe(1);
  });
});
