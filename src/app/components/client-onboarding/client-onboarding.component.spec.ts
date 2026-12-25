import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { ClientOnboardingState } from '../../models/client-onboarding.model';
import { ClientOnboardingService } from '../../service/client-onboarding.service';
import { LanguageService } from '../../service/language.service';
import { ClientOnboardingComponent } from './client-onboarding.component';

/** 2026-12-25: « Retour » then « Continuer » corrects a step already done, and the client goes on where they were. */
describe('ClientOnboardingComponent — Retour', () => {
  const base: ClientOnboardingState = {
    clientId: 'client', currentStep: 'units', completedSteps: ['language', 'profile'], completed: false,
    language: 'English', birthDate: '1990-05-04', gender: 'FEMALE', currentWeight: 70, mainObjectives: ['LOSE_WEIGHT', 'BUILD_MUSCLE'],
    weightUnit: 'kg', distanceUnit: 'km', measurementUnit: 'cm', signupFormQuestions: [],
  };
  let service: jasmine.SpyObj<ClientOnboardingService>;
  let languages: jasmine.SpyObj<LanguageService>;

  beforeEach(() => {
    sessionStorage.setItem('clientOnboardingOnWeb', '1');
    service = jasmine.createSpyObj<ClientOnboardingService>('ClientOnboardingService', ['load', 'saveStep']);
    languages = jasmine.createSpyObj<LanguageService>('LanguageService',
      ['getCurrentLanguage', 'languageCodeToName', 'languageNameToCode', 'setLanguage']);
    languages.getCurrentLanguage.and.returnValue('en');
    languages.languageCodeToName.and.returnValue('English');
    languages.languageNameToCode.and.callFake((name: any) => name === 'Arabic' ? 'ar' : name === 'French' ? 'fr' : 'en');
    service.load.and.returnValue(of(base));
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

  it('saves the corrected language (Arabic) and shows the next step, not a step further', () => {
    const component = TestBed.createComponent(ClientOnboardingComponent).componentInstance;
    component.ngOnInit();
    expect(component.step).toBe('units');

    component.back();
    component.back();
    expect(component.step).toBe('language');
    component.languageForm.patchValue({ language: 'Arabic' });
    service.saveStep.and.returnValue(of({ ...base, language: 'Arabic' }));
    component.continue();

    expect(service.saveStep).toHaveBeenCalledWith('language', { language: 'Arabic' });
    expect(languages.setLanguage).toHaveBeenCalledWith('ar');
    expect(component.step).toBe('profile');
    expect(component.state?.language).toBe('Arabic');
  });

  it('keeps what was typed on the next step when an earlier step is corrected', () => {
    const component = TestBed.createComponent(ClientOnboardingComponent).componentInstance;
    component.ngOnInit();
    component.back();
    component.profileForm.patchValue({ phoneNumber: '+216 20 123 456' });
    component.back();
    service.saveStep.and.returnValue(of({ ...base, language: 'French' }));
    component.languageForm.patchValue({ language: 'French' });
    component.continue();

    expect(component.step).toBe('profile');
    expect(component.profileForm.value.phoneNumber).toBe('+216 20 123 456');
  });

  it('moves to the step the server gives after a step done for the first time', () => {
    const component = TestBed.createComponent(ClientOnboardingComponent).componentInstance;
    component.ngOnInit();
    service.saveStep.and.returnValue(of({ ...base, currentStep: 'form', completedSteps: ['language', 'profile', 'units'], signupFormId: 'f' }));
    component.continue();

    expect(service.saveStep).toHaveBeenCalledWith('units', jasmine.objectContaining({ measurementUnit: jasmine.any(String) }));
    expect(component.step).toBe('form');
  });
});
