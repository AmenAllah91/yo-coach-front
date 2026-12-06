import { CommonModule } from '@angular/common';
import { AfterViewInit, Component } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { LanguageService } from 'app/service/language.service';

/**
 * Terms shown to a visitor before they send a message through a coach's contact form or website, and to a client
 * who pays a coach through a payment link (2026-11-30: section 8, payments made directly to the coach).
 * Public, no sign-in: the text lives here (in French and English) rather than in the i18n files, which are loaded
 * for the whole app; a legal page reads better as full paragraphs than as scattered keys.
 */
@Component({
  selector: 'app-public-terms',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  templateUrl: './public-terms.component.html',
  styleUrls: ['./public-terms.component.scss'],
})
export class PublicTermsComponent implements AfterViewInit {
  readonly updated = '2026-11-30';
  lang: 'fr' | 'en';

  constructor(private translate: TranslateService, private languageService: LanguageService, title: Title, route: ActivatedRoute) {
    // Opened from a coach's page (?lang=): the language of the page whose terms the visitor is asked to accept.
    const asked = route.snapshot.queryParamMap.get('lang');
    this.lang = asked === 'en' || asked === 'fr' ? asked : (this.languageService.getCurrentLanguage() === 'en' ? 'en' : 'fr');
    this.translate.use(this.lang);
    title.setTitle(this.lang === 'en' ? 'Terms of use · YoCoach' : 'Conditions d’utilisation · YoCoach');
  }

  /** Opened on a section (/terms#paiements from a payment page): shown at once, once the page is drawn. */
  ngAfterViewInit(): void {
    const id = window.location.hash.slice(1);
    if (id) setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }));
  }

  setLang(lang: 'fr' | 'en'): void {
    this.lang = lang;
    this.languageService.setLanguage(lang);
  }

  goBack(): void {
    if (window.history.length > 1) window.history.back(); else window.close();
  }
}
