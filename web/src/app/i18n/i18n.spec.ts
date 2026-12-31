import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { I18n } from './i18n';
import { AR, EN, Strings } from './strings';

describe('I18n', () => {
  afterEach(() => localStorage.clear());

  function create(): I18n {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    return TestBed.inject(I18n);
  }

  it('switches language, sets lang and dir on <html>, and remembers the choice', () => {
    const i18n = create();
    expect(i18n.lang()).toBe('en');
    i18n.toggle();
    TestBed.tick();
    expect(i18n.t()).toBe(AR);
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('ar');
    expect(localStorage.getItem('dama.lang.v1')).toBe('ar');

    expect(create().lang()).toBe('ar'); // a new visit keeps it
  });
});

describe('the dictionaries', () => {
  /** Every key of a dictionary, nested ones as "home.play". */
  function keys(value: object, prefix = ''): string[] {
    return Object.entries(value).flatMap(([key, v]) =>
      v && typeof v === 'object' && !Array.isArray(v) ? keys(v, `${prefix}${key}.`) : [`${prefix}${key}`],
    );
  }

  it('Darija has every string English has, none left empty', () => {
    expect(keys(AR)).toEqual(keys(EN));
    const empty = (d: Strings) => keys(d).filter((k) => k.split('.').reduce<unknown>((o, p) => (o as Record<string, unknown>)[p], d) === '');
    expect(empty(AR)).toEqual([]);
    expect(AR.game.rulesList).toHaveLength(EN.game.rulesList.length);
  });
});
