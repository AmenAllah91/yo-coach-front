import {
  applyDocumentLang,
  enOrAr,
  intlLocale,
  isRtlLang,
  langToServerName,
  normalizeLang,
  pickText,
  rangeArrow,
  serverNameToLang,
} from './app-lang';
import { INLINE_AR } from './inline-ar';

describe('app-lang (French, English, Arabic)', () => {
  const savedDir = document.documentElement.getAttribute('dir');
  const savedLang = document.documentElement.getAttribute('lang');

  afterEach(() => applyDocumentLang('fr'));
  afterAll(() => {
    document.documentElement.setAttribute('dir', savedDir || 'ltr');
    document.documentElement.setAttribute('lang', savedLang || 'en');
  });

  it('knows the three languages and falls back on French', () => {
    expect(normalizeLang('ar')).toBe('ar');
    expect(normalizeLang('en-GB')).toBe('en');
    expect(normalizeLang('es')).toBe('fr');
    expect(normalizeLang(null)).toBe('fr');
    expect(isRtlLang('ar')).toBeTrue();
    expect(isRtlLang('fr')).toBeFalse();
  });

  it('maps the server values, Arabic included', () => {
    expect(serverNameToLang('Arabic')).toBe('ar');
    expect(serverNameToLang('English')).toBe('en');
    expect(serverNameToLang('French')).toBe('fr');
    expect(serverNameToLang(undefined)).toBe('fr');
    expect(langToServerName('ar')).toBe('Arabic');
    expect(langToServerName('en')).toBe('English');
    expect(langToServerName('fr')).toBe('French');
  });

  it('formats Arabic dates and numbers with Latin digits', () => {
    const locale = intlLocale('ar');
    expect(locale).toBe('ar-u-nu-latn');
    expect(intlLocale('en', 'en-GB')).toBe('en-GB');
    expect(intlLocale('fr')).toBe('fr-FR');
    const text = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(2026, 10, 28));
    expect(text).toContain('28');
    expect(text).toContain('2026');
    expect(text).not.toMatch(/[٠-٩]/);
    expect(new Intl.NumberFormat(locale).format(1234.5)).not.toMatch(/[٠-٩]/);
  });

  it('puts dir and lang on <html>', () => {
    applyDocumentLang('ar');
    expect(document.documentElement.getAttribute('dir')).toBe('rtl');
    expect(document.documentElement.getAttribute('lang')).toBe('ar');
    applyDocumentLang('en');
    expect(document.documentElement.getAttribute('dir')).toBe('ltr');
    expect(document.documentElement.getAttribute('lang')).toBe('en');
  });

  it('gives the Arabic of an English / French pair written in the code', () => {
    expect(pickText('fr', 'Close', 'Fermer')).toBe('Fermer');
    expect(pickText('en', 'Close', 'Fermer')).toBe('Close');
    expect(pickText('ar', 'Close', 'Fermer')).toBe(INLINE_AR['Close']);
    expect(pickText('ar', 'A text nobody translated', 'Un texte')).toBe('A text nobody translated');
  });

  it('fills the values of a text with values inside', () => {
    applyDocumentLang('ar');
    const pattern = Object.keys(INLINE_AR).find((key) => key === 'Week {0} of {1}');
    expect(pattern).toBeDefined();
    const arabic = enOrAr('Week 2 of 6');
    expect(arabic).toBe(INLINE_AR['Week {0} of {1}'].replace('{0}', '2').replace('{1}', '6'));
    applyDocumentLang('en');
    expect(enOrAr('Week 2 of 6')).toBe('Week 2 of 6');
  });

  it('draws « start → end » the other way in Arabic', () => {
    applyDocumentLang('ar');
    expect(rangeArrow()).toBe('←');
    applyDocumentLang('fr');
    expect(rangeArrow()).toBe('→');
  });

  it('has only Latin digits in the Arabic texts', () => {
    const indic = Object.values(INLINE_AR).filter((text) => /[٠-٩۰-۹]/.test(text));
    expect(indic).toEqual([]);
  });
});
