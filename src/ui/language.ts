export type Language = 'en' | 'fr';

const storageKey = 'scoring-ui-language';
let language: Language = 'en';
const englishLabels = new WeakMap<HTMLElement, string>();

export function initializeLanguage(): Language {
  try {
    language = localStorage.getItem(storageKey) === 'fr' ? 'fr' : 'en';
  } catch {
    language = 'en';
  }
  document.documentElement.lang = language;
  return language;
}

export function setLanguage(next: Language): void {
  language = next;
  document.documentElement.lang = next;
  try { localStorage.setItem(storageKey, next); } catch { /* The current session still uses the choice. */ }
}

export function text(en: string, fr: string): string {
  return language === 'fr' ? fr : en;
}

/** Update labels that opt into translation without rebuilding forms or resetting open reports. */
export function refreshInterfaceLabels(root: ParentNode): void {
  for (const label of root.querySelectorAll<HTMLElement>('[data-ui-fr]')) {
    const english = englishLabels.get(label) ?? label.textContent ?? '';
    englishLabels.set(label, english);
    label.textContent = text(english, label.dataset.uiFr!);
  }
}

export function setInterfaceLabel(label: HTMLElement, en: string, fr: string): void {
  englishLabels.set(label, en);
  label.dataset.uiFr = fr;
  label.textContent = text(en, fr);
}
