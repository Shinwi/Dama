import { DOCUMENT, Injectable, computed, effect, inject, signal } from '@angular/core';
import { STRINGS, Strings } from './strings';

export type Lang = 'en' | 'ar';

const STORAGE_KEY = 'dama.lang.v1';

/**
 * The app's language: English or Moroccan Darija, switchable at any time. `t()` is the
 * current dictionary. The first launch follows the phone's language (Arabic → Darija),
 * after that the player's choice is kept. Sets `lang` and `dir` on <html>, so the page reads
 * right to left in Darija; the board itself never mirrors (a1 stays bottom-left).
 */
@Injectable({ providedIn: 'root' })
export class I18n {
  private readonly document = inject(DOCUMENT);
  readonly lang = signal<Lang>(initialLang());
  readonly t = computed<Strings>(() => STRINGS[this.lang()]);

  constructor() {
    effect(() => {
      const lang = this.lang();
      const html = this.document.documentElement;
      html.lang = lang;
      html.dir = lang === 'ar' ? 'rtl' : 'ltr';
      try {
        localStorage.setItem(STORAGE_KEY, lang);
      } catch {
        // Private mode or storage full: the choice lasts until the page closes.
      }
    });
  }

  toggle(): void {
    this.lang.update((lang) => (lang === 'ar' ? 'en' : 'ar'));
  }
}

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'ar') return saved;
  } catch {
    // No storage: fall through to the phone's language.
  }
  const phone = typeof navigator === 'undefined' ? '' : navigator.language ?? '';
  return phone.toLowerCase().startsWith('ar') ? 'ar' : 'en';
}
