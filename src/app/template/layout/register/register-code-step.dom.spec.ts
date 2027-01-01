import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';

import { RegisterComponent } from './register.component';
import { RegisterService } from '../../../service/register.service';
import { SubscriptionOnboardingService } from '../../../service/subscription-onboarding.service';
import { AuthService } from '../../../config/auth.service';
import { LanguageService } from '../../../service/language.service';
import { CoachInvitesService } from '../../../service/coach-invites.service';
import { InvitationService } from '../../../service/invitation.service';

/**
 * 2026-12-15: in production the button « Confirm and create my account » reloaded the page (the form of the code step
 * had no [formGroup], so (ngSubmit) never fired) and no account was ever created. Checked here on the real template.
 */
describe('RegisterComponent code step (template)', () => {
  it('submitting the code form creates the account instead of reloading the page', async () => {
    await TestBed.configureTestingModule({
      imports: [RegisterComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: { get: (k: string) => k === 'invitationToken' ? 'tok' : null } } } },
        { provide: RegisterService, useValue: { sendEmailCode: () => of(undefined), registerUser: () => of(undefined) } },
        { provide: SubscriptionOnboardingService, useValue: { getPlans: () => of([]), checkReferralCode: () => of({}) } },
        { provide: AuthService, useValue: { login: () => Promise.resolve(), signInAfterSignup: () => Promise.resolve(false) } },
        { provide: LanguageService, useValue: { getCurrentLanguage: () => 'en' } },
        { provide: CoachInvitesService, useValue: { check: () => of({ inviteOnly: false, status: 'UNKNOWN' }) } },
        { provide: InvitationService, useValue: { getInvitationByToken: () => of({ status: 'PENDING' }) } }
      ]
    }).compileComponents();

    const fixture = TestBed.createComponent(RegisterComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();
    component.step = 'code';
    fixture.detectChanges();
    const confirm = spyOn(component, 'confirmCode');

    const form: HTMLFormElement = fixture.nativeElement.querySelector('form.su-code');
    expect(form).withContext('code step shown').not.toBeNull();
    const event = new Event('submit', { cancelable: true });
    form.dispatchEvent(event);

    expect(confirm).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).withContext('the browser must not reload the page').toBeTrue();
    fixture.destroy();
  });

  it('an invited client signs up with the invited address, kept (2026-12-21)', async () => {
    const sendEmailCode = jasmine.createSpy('sendEmailCode').and.returnValue(of(undefined));
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [RegisterComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: { get: (k: string) => k === 'invitationToken' ? 'tok' : null } } } },
        { provide: RegisterService, useValue: { sendEmailCode, registerUser: () => of(undefined) } },
        { provide: SubscriptionOnboardingService, useValue: { getPlans: () => of([]), checkReferralCode: () => of({}) } },
        { provide: AuthService, useValue: { login: () => Promise.resolve(), signInAfterSignup: () => Promise.resolve(false) } },
        { provide: LanguageService, useValue: { getCurrentLanguage: () => 'en' } },
        { provide: CoachInvitesService, useValue: { check: () => of({ inviteOnly: false, status: 'UNKNOWN' }) } },
        { provide: InvitationService, useValue: { getInvitationByToken: () => of({ status: 'PENDING', email: 'julie@example.com' }) } }
      ]
    }).compileComponents();

    const fixture = TestBed.createComponent(RegisterComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    const email = component.signupForm.get('email')!;
    expect(email.value).toBe('julie@example.com');
    expect(email.disabled).withContext('the invited address cannot be changed').toBeTrue();
    const input: HTMLInputElement = fixture.nativeElement.querySelector('#email');
    expect(input.disabled).toBeTrue();

    component.signupForm.patchValue({
      username: 'julie', firstName: 'Julie', lastName: 'B', password: 'a-long-password-1', confirmPassword: 'a-long-password-1'
    });
    component.onSubmit();
    expect(sendEmailCode).toHaveBeenCalledWith(jasmine.objectContaining({ email: 'julie@example.com', invitationToken: 'tok' }));
    fixture.destroy();
  });
});
