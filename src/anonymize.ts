/** Local, best-effort redaction. Review names and add dataset-specific patterns. */

export interface AnonConfig {
  emails: boolean;
  phones: boolean;
  /** Extra user-provided regex patterns (as strings) — `g` flag added automatically. */
  customPatterns: string[];
}

export const DEFAULT_ANON: AnonConfig = {
  emails: true,
  phones: true,
  customPatterns: []
};

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
// International-ish phone: optional +, 8+ digits, allow spaces, dots, dashes, parens.
const PHONE_RE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{1,4}\)[\s.-]?)?\d(?:[\s.-]?\d){7,}/g;

// Explicit introductions and capitalized names. Avoid treating a greeting as part of a name.
const INTRO = /(\b(?:je m['’]appelle|mon (?:pr[ée]nom|nom) est|my name is|nom\s*:|name\s*:|monsieur|madame|mme|mr|mrs|ms|m\.)\s+)([\p{L}’'-]+)/giu;
const PERSONAL_INTRO = /(\b(?:[Jj]e suis|[Ii]['’]m|[Ii] am|[Bb]onjour|[Hh]ello|[Hh]i)[ \t]+)\p{Lu}[\p{L}’'-]+/gu;
const FULL_NAME = /(?<![\p{L}’'-])(?!(?:Bonjour|Bonsoir|Merci|Hello|Dear|Hi|Soyez|Salut)\b)\p{Lu}[\p{L}’'-]+(?:[ \t]+(?:de |el |ben )?\p{Lu}[\p{L}’'-]+){1,3}(?![\p{L}’'-])/gu;

export function anonymise(text: string, cfg: AnonConfig = DEFAULT_ANON): string {
  if (!text) return '';
  let out = text;
  if (cfg.emails) out = out.replace(EMAIL_RE, '[EMAIL]');
  if (cfg.phones) out = out.replace(PHONE_RE, '[TEL]');
  out = out.replace(FULL_NAME, '[NAME]').replace(INTRO, '$1[NAME]').replace(PERSONAL_INTRO, '$1[NAME]');
  for (const pat of cfg.customPatterns) {
    if (!pat) continue;
    try {
      const re = new RegExp(pat, 'g');
      out = out.replace(re, '[REDACTED]');
    } catch {
      // Ignore invalid user regex — surfaced in the UI by compiling once up front.
    }
  }
  return out;
}

/** Validate each custom regex, return a list of errors keyed by the pattern index. */
export function validateCustomPatterns(patterns: readonly string[]): { index: number; error: string }[] {
  const errs: { index: number; error: string }[] = [];
  patterns.forEach((p, i) => {
    if (!p) return;
    try { new RegExp(p, 'g'); } catch (e) {
      errs.push({ index: i, error: (e as Error).message });
    }
  });
  return errs;
}
