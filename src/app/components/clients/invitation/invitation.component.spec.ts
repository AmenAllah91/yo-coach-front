import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';

import { InvitationComponent } from './invitation.component';
import { InvitationService } from '../../../service/invitation.service';
import { LanguageService } from 'app/service/language.service';
import { AuthService } from '@config/auth.service';
import { CoachingAccessService } from '../../../service/coaching-access.service';

describe('InvitationComponent', () => {
  let component: InvitationComponent;
  let fixture: ComponentFixture<InvitationComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [InvitationComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ token: 'tok' }), queryParamMap: convertToParamMap({}) } } },
        { provide: InvitationService, useValue: { getInvitationByToken: () => of({ coachName: 'Karim', gymName: null, status: 'PENDING' }) } },
        { provide: LanguageService, useValue: { getCurrentLanguage: () => 'en', setLanguage: () => undefined } },
        { provide: AuthService, useValue: { isLoggedIn: () => false } },
        { provide: CoachingAccessService, useValue: { refresh: () => Promise.resolve() } },
      ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(InvitationComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create and show the invitation', () => {
    expect(component).toBeTruthy();
    expect(component.invitation?.coachName).toBe('Karim');
    expect(component.loadError).toBeFalse();
  });

  it('puts the coach\'s name inside one sentence, in bold, neutral in Arabic (audit client 2026-12-25)', () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('ar', { INVITATION_TITLE_FROM_COACH: 'لديك دعوة من {{coach}} للانضمام إلى التدريب عبر تطبيق YoCoach للجوال.' });
    translate.setTranslation('fr', { INVITATION_TITLE_FROM_COACH: '{{coach}} vous invite à être suivi sur l’application mobile YoCoach.' });
    translate.setTranslation('en', { INVITATION_TITLE_FROM_COACH: '{{coach}} invited you to be coached on the YoCoach mobile app.' });
    const title = () => {
      fixture.detectChanges();
      const h1: HTMLElement = fixture.nativeElement.querySelector('.inv-title');
      return { text: h1.textContent, bold: h1.querySelector('strong')?.textContent };
    };

    translate.use('ar');
    expect(title()).toEqual({ text: 'لديك دعوة من Karim للانضمام إلى التدريب عبر تطبيق YoCoach للجوال.', bold: 'Karim' });
    expect(title().text).not.toContain('معه');

    translate.use('fr');
    expect(title()).toEqual({ text: 'Karim vous invite à être suivi sur l’application mobile YoCoach.', bold: 'Karim' });

    translate.use('en');
    expect(title()).toEqual({ text: 'Karim invited you to be coached on the YoCoach mobile app.', bold: 'Karim' });
  });

  it('an invitation already accepted leads to the client space, not an « invalid link » (2026-12-21)', async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [InvitationComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ token: 'tok' }), queryParamMap: convertToParamMap({}) } } },
        { provide: InvitationService, useValue: { getInvitationByToken: () => of({ coachName: 'Karim', gymName: null, status: 'ACCEPTED' }) } },
        { provide: LanguageService, useValue: { getCurrentLanguage: () => 'en', setLanguage: () => undefined } },
        { provide: AuthService, useValue: { isLoggedIn: () => false, login: jasmine.createSpy('login').and.returnValue(Promise.resolve()) } },
        { provide: CoachingAccessService, useValue: { refresh: () => Promise.resolve() } },
      ]
    }).compileComponents();
    const accepted = TestBed.createComponent(InvitationComponent);
    accepted.detectChanges();

    const html: HTMLElement = accepted.nativeElement;
    expect(accepted.componentInstance.loadError).toBeFalse();
    expect(html.textContent).toContain('INVITATION_ALREADY_ACCEPTED');
    expect(html.textContent).not.toContain('ACCEPT_INVITATION');
    const button = Array.from(html.querySelectorAll('button')).find(b => b.textContent?.includes('INVITATION_OPEN_MY_SPACE'));
    expect(button).withContext('« Go to my space »').toBeDefined();
  });
});
