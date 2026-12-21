/**
 * 2026-11-28: the app speaks French, English and Arabic. Arabic is laid out right to left and keeps Latin digits (0-9).
 *
 * One place for what depends on the language outside the JSON translations:
 * - the language code kept in localStorage ('lang'),
 * - the locale given to Intl / toLocale*String (dates and numbers), with Latin digits in Arabic,
 * - the direction of the page (dir/lang on <html>),
 * - the short texts written in the code as an English/French pair (`t('Save', 'Enregistrer')`): in Arabic they are
 *   looked up by their English text in {@link INLINE_AR}, and fall back to English.
 */
import { INLINE_AR } from './inline-ar';
import { followLatinRuns } from './latin-runs';

export type AppLang = 'fr' | 'en' | 'ar';

export const APP_LANGS: AppLang[] = ['fr', 'en', 'ar'];
export const DEFAULT_LANG: AppLang = 'fr';

export function normalizeLang(lang: string | null | undefined): AppLang {
  const code = (lang || '').slice(0, 2).toLowerCase();
  return code === 'en' || code === 'ar' || code === 'fr' ? (code as AppLang) : DEFAULT_LANG;
}

/** The language chosen in this browser ('fr' when none). */
export function storedLang(): AppLang {
  try {
    return normalizeLang(localStorage.getItem('lang'));
  } catch {
    return DEFAULT_LANG;
  }
}

export function isRtlLang(lang: string | null | undefined): boolean {
  return normalizeLang(lang) === 'ar';
}

/**
 * Locale for Intl.DateTimeFormat / Intl.NumberFormat / toLocale*String.
 * Arabic: month and day names in Arabic, digits 0-9 (`-u-nu-latn`), never ٠١٢.
 * `en` lets a screen keep its English variant (en-US or en-GB), `fr` its French one.
 */
export function intlLocale(lang: string | null | undefined, en = 'en-US', fr = 'fr-FR'): string {
  switch (normalizeLang(lang)) {
    case 'ar':
      return 'ar-u-nu-latn';
    case 'en':
      return en;
    default:
      return fr;
  }
}

/** Locale id registered for Angular's date / number pipes ('fr', 'en-US' or 'ar'). */
export function angularLocale(lang: string | null | undefined, en = 'en-US'): string {
  switch (normalizeLang(lang)) {
    case 'ar':
      return 'ar';
    case 'en':
      return en;
    default:
      return 'fr';
  }
}

/** Language shown now (kept in step by {@link applyDocumentLang}, called on every language change). */
let activeLang: AppLang = storedLang();

export function currentLang(): AppLang {
  return activeLang;
}

/** Text written in the code as an English / French pair, in the given language (Arabic looked up by its English). */
export function pickText(lang: string | null | undefined, en: string, fr: string): string {
  switch (normalizeLang(lang)) {
    case 'en':
      return en;
    case 'ar':
      return arabicOf(en);
    default:
      return fr;
  }
}

/**
 * The English branch of an English / French pair (`fr ? 'Enregistrer' : enOrAr('Save')`): Arabic when Arabic is shown,
 * otherwise the English unchanged.
 */
export function enOrAr(en: string): string {
  return activeLang === 'ar' ? arabicOf(en) : en;
}

/** The English locale of a `fr ? 'fr-FR' : arLocaleOr('en-US')` pair: Arabic with digits 0-9 when Arabic is shown. */
export function arLocaleOr(enLocale: string): string {
  return activeLang === 'ar' ? 'ar-u-nu-latn' : enLocale;
}

/** « start → end » arrow, drawn the other way when the page reads right to left. */
export function rangeArrow(): string {
  return activeLang === 'ar' ? '←' : '→';
}

/** Texts with values inside (`${n} days filled`) are kept as patterns: "{0} days filled". */
let patterns: { regex: RegExp; ar: string; weight: number }[] | null = null;

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function arabicOf(en: string): string {
  if (en == null) return en;
  const exact = INLINE_AR[en];
  if (exact !== undefined) return exact;
  if (!patterns) {
    patterns = Object.keys(INLINE_AR)
      .filter((key) => /\{\d+\}/.test(key))
      .map((key) => ({
        regex: new RegExp('^' + key.split(/\{\d+\}/).map(escapeRegex).join('([\\s\\S]*?)') + '$'),
        ar: INLINE_AR[key],
        order: (key.match(/\{(\d+)\}/g) ?? []).map((m) => Number(m.slice(1, -1))),
        // The most specific first: "Week {0} of {1}" before "{0} of {1}".
        weight: key.replace(/\{\d+\}/g, '').length,
      }))
      .map(({ regex, ar, order, weight }) => ({
        regex,
        // The values come in the English order; {0}, {1}… in the Arabic name them by that order.
        ar: order.reduce((text, index, position) => text.split(`{${index}}`).join(`{#${position}}`), ar),
        weight,
      }))
      .sort((a, b) => b.weight - a.weight);
  }
  for (const { regex, ar } of patterns) {
    const match = regex.exec(en);
    if (match) return ar.replace(/\{#(\d+)\}/g, (_, i) => match[Number(i) + 1] ?? '');
  }
  return en;
}

/** Server value of a language ("French", "English", "Arabic"). */
export function langToServerName(lang: string | null | undefined): 'French' | 'English' | 'Arabic' {
  switch (normalizeLang(lang)) {
    case 'en':
      return 'English';
    case 'ar':
      return 'Arabic';
    default:
      return 'French';
  }
}

/** Language code of a server value ("Arabic" → 'ar'), French when unknown. */
export function serverNameToLang(language: string | null | undefined): AppLang {
  switch ((language || '').trim().toLowerCase()) {
    case 'english':
    case 'en':
      return 'en';
    case 'arabic':
    case 'arabe':
    case 'العربية':
    case 'ar':
      return 'ar';
    default:
      return 'fr';
  }
}

/** Puts dir="rtl"/"ltr" and lang on <html>. */
export function applyDocumentLang(lang: string | null | undefined): void {
  const code = normalizeLang(lang);
  activeLang = code;
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('lang', code);
  root.setAttribute('dir', isRtlLang(code) ? 'rtl' : 'ltr');
  root.classList.toggle('is-rtl', isRtlLang(code));
  followLatinRuns(isRtlLang(code));
}
