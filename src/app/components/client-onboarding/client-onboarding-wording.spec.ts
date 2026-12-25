import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { ClientOnboardingState } from '../../models/client-onboarding.model';
import { ClientOnboardingService } from '../../service/client-onboarding.service';
import { LanguageService } from '../../service/language.service';
import { ClientOnboardingComponent } from './client-onboarding.component';

/** The real translation files, as the site loads them (whatever the language of the browser). */
const translations = async (lang: 'fr' | 'en' | 'ar'): Promise<any> => (await fetch(`/assets/i18n/${lang}.json`)).json();

/**
 * Audit client 2026-12-25: « {coach} vous a invité à le rejoindre » was wrong for a female coach (and in Arabic), and
 * the unit choices « Kilometers / Miles / Kg / Lbs / Cm / In » stayed in English.
 */
describe('ClientOnboardingComponent — wording', () => {
  const state: ClientOnboardingState = {
    clientId: 'client', currentStep: 'units', completedSteps: ['language', 'profile'], completed: false,
    language: 'French', birthDate: '1990-05-04', gender: 'FEMALE', currentWeight: 70, mainObjectives: ['LOSE_WEIGHT'],
    weightUnit: 'kg', distanceUnit: 'km', measurementUnit: 'cm', signupFormQuestions: [],
  };

  beforeEach(() => {
    sessionStorage.setItem('clientOnboardingOnWeb', '1');
    const service = jasmine.createSpyObj<ClientOnboardingService>('ClientOnboardingService', ['load', 'saveStep']);
    service.load.and.returnValue(of(state));
    const languages = jasmine.createSpyObj<LanguageService>('LanguageService',
      ['getCurrentLanguage', 'languageCodeToName', 'languageNameToCode', 'setLanguage']);
    languages.getCurrentLanguage.and.returnValue('fr');
    languages.languageCodeToName.and.returnValue('French');
    languages.languageNameToCode.and.returnValue('fr');
    TestBed.configureTestingModule({
      imports: [ClientOnboardingComponent, TranslateModule.forRoot()],
      providers: [
        { provide: ClientOnboardingService, useValue: service },
        { provide: LanguageService, useValue: languages },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate']) },
      ],
    });
  });

  afterEach(() => sessionStorage.removeItem('clientOnboardingOnWeb'));

  it('the unit buttons go through the translations', () => {
    const fixture = TestBed.createComponent(ClientOnboardingComponent);
    fixture.detectChanges();
    expect(fixture.componentInstance.step).toBe('units');

    const labels = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.unit-options button'))
      .map((button) => button.textContent?.trim());
    expect(labels).toEqual(['UNIT_KG', 'UNIT_LBS', 'UNIT_KILOMETERS', 'UNIT_MILES', 'UNIT_CM', 'UNIT_IN']);
  });

  it('the units are written in French and in Arabic', async () => {
    const fr = await translations('fr');
    const ar = await translations('ar');
    const en = await translations('en');
    expect(['UNIT_KILOMETERS', 'UNIT_MILES', 'UNIT_KG', 'UNIT_LBS', 'UNIT_CM', 'UNIT_IN', 'UNIT_KM'].map((key) => fr[key]))
      .toEqual(['Kilomètres', 'Miles', 'kg', 'lb', 'cm', 'po', 'km']);
    for (const key of ['UNIT_KILOMETERS', 'UNIT_MILES', 'UNIT_KG', 'UNIT_LBS', 'UNIT_CM', 'UNIT_IN', 'UNIT_KM']) {
      expect(en[key]).withContext(`en ${key}`).toBeTruthy();
      expect(ar[key]).withContext(`ar ${key}`).toMatch(/[\u0600-\u06FF]/);
    }
  });

  it('« invited by » does not say whether the coach is a man or a woman', async () => {
    const fr = (await translations('fr')).CLIENT_ONBOARDING.WELCOME_INVITED_BY as string;
    const en = (await translations('en')).CLIENT_ONBOARDING.WELCOME_INVITED_BY as string;
    const ar = (await translations('ar')).CLIENT_ONBOARDING.WELCOME_INVITED_BY as string;

    for (const text of [fr, en, ar]) expect(text).toContain('{{coach}}');
    expect(fr).not.toMatch(/\ble rejoindre\b|\bla rejoindre\b|invitée?\b/);
    expect(en).not.toMatch(/\b(him|her)\b/);
    // Arabic: no verb or pronoun of the coach (دعاك / يدعوك / تدعوك, إليه / إليها).
    expect(ar).not.toMatch(/دعاك|يدعوك|تدعوك|إليه|إليها/);
  });
});
