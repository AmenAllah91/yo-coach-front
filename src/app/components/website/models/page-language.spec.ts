import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { CoachContactForm } from 'app/service/contact-form.service';
import { PublicContactFormComponent } from '../public-contact-form/public-contact-form.component';
import { pageLanguage } from './page-language';

describe('pageLanguage', () => {
  it('keeps French, English and Arabic, French otherwise', () => {
    expect(pageLanguage('EN')).toBe('en');
    expect(pageLanguage('en-US')).toBe('en');
    expect(pageLanguage('fr')).toBe('fr');
    expect(pageLanguage('ar')).toBe('ar');
    expect(pageLanguage('de')).toBe('fr');
    expect(pageLanguage(null)).toBe('fr');
    expect(pageLanguage(undefined, 'en')).toBe('en');
  });
});

describe('Contact form shown in its own language', () => {
  let storedLang: string | null;
  const form = (language: 'fr' | 'en' | 'ar'): CoachContactForm =>
    ({ slug: 'sami', coachName: 'Sami Ben', message: '', language, published: true });

  beforeEach(() => {
    storedLang = localStorage.getItem('lang');
    localStorage.setItem('lang', 'fr'); // the coach's app is in French
    TestBed.configureTestingModule({
      imports: [PublicContactFormComponent, TranslateModule.forRoot(), HttpClientTestingModule, FeatherModule.pick(allIcons)],
      providers: [{ provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({}) } } }],
    });
    const app = TestBed.inject(TranslateService);
    app.setTranslation('fr', { FULL_NAME: 'Nom complet', CONTACT_DEFAULT_MESSAGE: 'Bonjour !' });
    app.setTranslation('en', { FULL_NAME: 'Full name', CONTACT_DEFAULT_MESSAGE: 'Hi!' });
    app.setTranslation('ar', { FULL_NAME: 'الاسم الكامل', CONTACT_DEFAULT_MESSAGE: 'مرحبًا!' });
    app.use('fr');
  });

  afterEach(() => {
    if (storedLang === null) localStorage.removeItem('lang'); else localStorage.setItem('lang', storedLang);
  });

  it('previews the labels in the form language while the app stays in the coach language', () => {
    const fixture = TestBed.createComponent(PublicContactFormComponent);
    fixture.componentRef.setInput('preview', true);
    fixture.componentRef.setInput('previewForm', form('en'));
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Full name');
    expect(fixture.nativeElement.textContent).toContain('Hi!');
    expect(TestBed.inject(TranslateService).currentLang).toBe('fr');

    fixture.componentRef.setInput('previewForm', form('fr'));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Nom complet');
    expect(fixture.nativeElement.textContent).not.toContain('Full name');
  });

  it('turns an Arabic form right to left, and only the form', () => {
    const fixture = TestBed.createComponent(PublicContactFormComponent);
    fixture.componentRef.setInput('preview', true);
    fixture.componentRef.setInput('previewForm', form('ar'));
    fixture.detectChanges();

    const root = fixture.nativeElement.querySelector('main') as HTMLElement;
    expect(root.getAttribute('dir')).toBe('rtl');
    expect(root.getAttribute('lang')).toBe('ar');
    expect(root.textContent).toContain('الاسم الكامل');
    expect(document.documentElement.dir).not.toBe('rtl'); // a preview leaves the coach's app as it is

    fixture.componentRef.setInput('previewForm', form('fr'));
    fixture.detectChanges();
    expect(root.getAttribute('dir')).toBe('ltr');
  });

  it('links the terms in the form language', () => {
    const fixture = TestBed.createComponent(PublicContactFormComponent);
    fixture.componentRef.setInput('preview', true);
    fixture.componentRef.setInput('previewForm', form('en'));
    fixture.detectChanges();

    const links = Array.from(fixture.nativeElement.querySelectorAll('a')) as HTMLAnchorElement[];
    const terms = links.map((a) => a.getAttribute('href')).filter((href) => href?.startsWith('/terms'));
    expect(terms.length).toBeGreaterThan(0);
    terms.forEach((href) => expect(href).toBe('/terms?lang=en'));
  });
});
