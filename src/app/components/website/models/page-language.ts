import { HttpClient } from '@angular/common/http';
import { Provider } from '@angular/core';
import { TranslateLoader, TranslateModule, TranslateService } from '@ngx-translate/core';
import { createTranslateLoader } from 'app/translate-loader';

/**
 * Language of a coach's public page (website or contact form), chosen by the coach: the fixed labels of the page
 * (buttons, form fields, consent) are shown in it, whatever language the visitor's browser or the coach's app is in.
 * Only the languages the app has translations for (assets/i18n). Arabic is for the pages only: the app itself
 * stays in French or English.
 */
export type PageLanguage = 'fr' | 'en' | 'ar';

export const PAGE_LANGUAGES: readonly PageLanguage[] = ['fr', 'en', 'ar'];

/** Each language in its own name, as language pickers show them. */
export const PAGE_LANGUAGE_NAMES: Record<PageLanguage, string> = { fr: 'Français', en: 'English', ar: 'العربية' };

/** Arabic is written right to left: the page turns around (not the app around a preview of it). */
export function pageDirection(lang: PageLanguage): 'rtl' | 'ltr' {
  return lang === 'ar' ? 'rtl' : 'ltr';
}

/** "EN", "en-US" give "en"; anything else gives the fallback (French, as the pages saved before the choice). */
export function pageLanguage(value: unknown, fallback: PageLanguage = 'fr'): PageLanguage {
  const code = typeof value === 'string' ? value.trim().slice(0, 2).toLowerCase() : '';
  return (PAGE_LANGUAGES as readonly string[]).includes(code) ? (code as PageLanguage) : fallback;
}

/**
 * A TranslateService of its own for a page component: in the coach's editor, the preview speaks the page's
 * language while the rest of the app stays in the coach's. Put in the component's `providers`.
 */
export function pageTranslateProviders(): Provider[] {
  return TranslateModule.forChild({
    isolate: true,
    loader: { provide: TranslateLoader, useFactory: createTranslateLoader, deps: [HttpClient] },
  }).providers as Provider[];
}

/** Language files a page component downloaded, for the next page components (the editor shows two previews). */
const downloaded = new Map<PageLanguage, object>();

/** Switches the page's labels, reusing a copy of the language file already in the browser (no second download). */
export function usePageLanguage(page: TranslateService, app: TranslateService, lang: PageLanguage): void {
  if (!page.translations[lang]) {
    const known = app.translations?.[lang] || downloaded.get(lang);
    if (known) page.setTranslation(lang, known);
  }
  page.use(lang).subscribe({
    next: (translations) => { if (translations && !app.translations?.[lang]) downloaded.set(lang, translations); },
    error: () => undefined, // the labels stay as they were: the page still works
  });
}
