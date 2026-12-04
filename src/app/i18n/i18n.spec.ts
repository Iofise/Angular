import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { LeiPipe, EuroPipe } from '../pipes/lei.pipe';
import { I18n } from './i18n';

describe('I18n', () => {
  let i18n: I18n;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    i18n = TestBed.inject(I18n);
    i18n.apply('ro');
  });

  afterEach(() => {
    i18n.apply('ro');
    document.cookie = 'lang=; Path=/; Max-Age=0';
  });

  it('keeps the Romanian text as it is, and fills in {0} values', () => {
    expect(i18n.tr('Cabane')).toBe('Cabane');
    expect(i18n.tr('Sejurul minim este de {0} nopți.', 3)).toBe('Sejurul minim este de 3 nopți.');
  });

  it('translates to English, fills in values, and sets the page language', () => {
    i18n.apply('en');

    expect(i18n.tr('Cabane')).toBe('Cabins');
    expect(i18n.tr('Sejurul minim este de {0} nopți.', 3)).toBe('The minimum stay is 3 nights.');
    expect(document.documentElement.lang).toBe('en');
  });

  it('shows a text without a translation in Romanian and reports it once', () => {
    const warn = spyOn(console, 'warn');
    i18n.apply('en');

    expect(i18n.tr('Text fără traducere (test)')).toBe('Text fără traducere (test)');
    i18n.tr('Text fără traducere (test)');
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('remembers the visitor’s choice in a cookie the server can read, and restores it', () => {
    i18n.set('en');
    expect(document.cookie).toContain('lang=en');

    i18n.apply('ro');
    i18n.restore();
    expect(i18n.lang()).toBe('en');
  });

  it('keeps a pinned language (the admin panel) when the saved one is restored afterwards, and goes back on unpin', () => {
    document.cookie = 'lang=en; Path=/';
    i18n.pin('ro');
    i18n.restore();
    expect(i18n.lang()).toBe('ro');

    i18n.unpin();
    expect(i18n.lang()).toBe('en');
  });

  it('shows prices in lei, and in RON with an approximate euro amount in English', () => {
    const lei = TestBed.runInInjectionContext(() => new LeiPipe());
    const euro = TestBed.runInInjectionContext(() => new EuroPipe());

    expect(lei.transform(1650)).toBe('1.650 lei');
    expect(euro.transform(1650)).toBe('');

    i18n.apply('en');
    expect(lei.transform(1650)).toBe('1,650 RON (≈ €330)');
    expect(lei.transform(1650, true, false)).toBe('1,650 RON');
    expect(euro.transform(1650)).toBe('(≈ €330)');
  });
});
