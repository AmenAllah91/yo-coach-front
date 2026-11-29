import { Injectable } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { APP_LANGS, DEFAULT_LANG, applyDocumentLang, storedLang } from '@shared/i18n/app-lang';

@Injectable({
  providedIn: 'root',
})
export class LanguageService {
  public languages: string[] = [...APP_LANGS];

  constructor(public translate: TranslateService) {
    translate.addLangs(this.languages);
    this.translate.onLangChange.subscribe((event) => applyDocumentLang(event.lang));

    const lang = storedLang();
    localStorage.setItem('lang', lang);
    this.translate.use(lang);
    applyDocumentLang(lang);
  }

  public setLanguage(lang: string) {
    const safeLang = this.languages.includes(lang) ? lang : DEFAULT_LANG;
    this.translate.use(safeLang);
    localStorage.setItem('lang', safeLang);
    applyDocumentLang(safeLang);
  }
}
