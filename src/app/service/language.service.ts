import { Injectable } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import {
  APP_LANGS,
  DEFAULT_LANG,
  applyDocumentLang,
  langToServerName,
  normalizeLang,
  serverNameToLang,
  storedLang,
} from '@shared/i18n/app-lang';

@Injectable({
  providedIn: 'root',
})
export class LanguageService {
  public languages: string[] = [...APP_LANGS];

  constructor(public translate: TranslateService) {
    translate.addLangs(this.languages);

    // Every way of changing the language (this service, the header, translate.use elsewhere) also turns the page
    // right to left in Arabic.
    this.translate.onLangChange.subscribe((event) => applyDocumentLang(event.lang));

    const lang = storedLang();
    this.translate.setDefaultLang(DEFAULT_LANG);
    this.translate.use(lang);
    applyDocumentLang(lang);
  }

  public setLanguage(lang: string): void {
    const safeLang = this.languages.includes(lang) ? lang : DEFAULT_LANG;

    this.translate.use(safeLang);
    localStorage.setItem('lang', safeLang);
    applyDocumentLang(safeLang);
  }

  public getCurrentLanguage(): string {
    const lang = localStorage.getItem('lang');
    return lang && this.languages.includes(lang) ? lang : DEFAULT_LANG;
  }

  /** "English" / "French" / "Arabic" (server values) → 'en' / 'fr' / 'ar'. */
  public languageNameToCode(language: string | null | undefined): string {
    return serverNameToLang(language);
  }

  /** 'en' / 'fr' / 'ar' → "English" / "French" / "Arabic" (server values). */
  public languageCodeToName(code: string | null | undefined): string {
    return langToServerName(normalizeLang(code));
  }
}
