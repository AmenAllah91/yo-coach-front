import { discardPeriodicTasks, fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { of, Subject, throwError } from 'rxjs';

import { RegisterComponent } from './register.component';
import { RegistrationRequestError } from '../../../service/register.service';

describe('RegisterComponent', () => {
  let component: RegisterComponent;
  let registerService: jasmine.SpyObj<any>;
  let authService: jasmine.SpyObj<any>;
  let onboardingService: jasmine.SpyObj<any>;
  let router: jasmine.SpyObj<any>;
  let invites: jasmine.SpyObj<any>;
  let createdComponents: RegisterComponent[] = [];

  function create(query: Record<string, string>): RegisterComponent {
    const created = new RegisterComponent(
      new FormBuilder(),
      registerService,
      onboardingService,
      authService,
      { snapshot: { queryParamMap: { get: (key: string) => query[key] ?? null } } } as any,
      router,
      // The key, followed by its parameters when there are some (to check them).
      { use: () => undefined, instant: (key: string, params?: object) => params ? `${key}:${JSON.stringify(params)}` : key } as any,
      { getCurrentLanguage: () => 'en' } as any,
      invites,
      // The invitation read by its token (2026-12-21): without an address here, the form keeps the typed one.
      { getInvitationByToken: () => of({ status: 'PENDING' }) } as any
    );
    // 2027-01-01: the next page opens with a full load (signed in); never in the tests. Not spyOn: a sign-up that ends
    // after its test (no flush) would find the real method back and leave the test page.
    created.leaveFor = jasmine.createSpy('leaveFor');
    created.ngOnInit();
    createdComponents.push(created);
    return created;
  }

  /** Email confirmation (2026-12-06): the form sends the code, then the code typed creates the account. */
  function submitAndConfirm(c: RegisterComponent, code = '123456'): void {
    c.onSubmit();
    c.codeControl.setValue(code);
    c.confirmCode();
  }

  beforeEach(() => {
    registerService = jasmine.createSpyObj('RegisterService', ['registerUser', 'sendEmailCode']);
    registerService.sendEmailCode.and.returnValue(of(undefined));
    authService = jasmine.createSpyObj('AuthService', ['login', 'signInAfterSignup']);
    authService.login.and.returnValue(Promise.resolve());
    authService.signInAfterSignup.and.resolveTo(true);
    onboardingService = jasmine.createSpyObj('SubscriptionOnboardingService', ['onboard', 'getPlans', 'checkReferralCode']);
    onboardingService.checkReferralCode.and.returnValue(of({ status: 'VALID', firstName: 'Khalil', initial: 'B.' }));
    localStorage.removeItem('yocoach.referral');
    onboardingService.getPlans.and.returnValue(of([]));
    router = jasmine.createSpyObj('Router', ['navigate']);
    router.navigate.and.returnValue(Promise.resolve(true));
    invites = jasmine.createSpyObj('CoachInvitesService', ['check']);
    invites.check.and.returnValue(of({ inviteOnly: false, status: 'UNKNOWN' }));

    // By default an invited client: the only sign-up without a plan.
    component = create({ invitationToken: 'tok' });
  });

  afterEach(() => {
    // The countdown of « Send the code again » runs on a timer.
    createdComponents.forEach(c => c.ngOnDestroy());
    createdComponents = [];
  });

  it('enforces the username boundaries after trimming', () => {
    const control = component.signupForm.get('username')!;

    control.setValue('aa');
    expect(control.valid).toBeFalse();
    control.setValue('abc');
    expect(control.valid).toBeTrue();
    control.setValue('a'.repeat(50));
    expect(control.valid).toBeTrue();
    control.setValue('a'.repeat(51));
    expect(control.valid).toBeFalse();
    control.setValue('   ');
    expect(control.hasError('required')).toBeTrue();
  });

  it('enforces the first-name and last-name boundaries after trimming', () => {
    for (const field of ['firstName', 'lastName']) {
      const control = component.signupForm.get(field)!;
      control.setValue('a'.repeat(100));
      expect(control.valid).withContext(field).toBeTrue();
      control.setValue('a'.repeat(101));
      expect(control.valid).withContext(field).toBeFalse();
    }
  });

  it('enforces email format and the 254-character boundary', () => {
    const control = component.signupForm.get('email')!;
    const email254 = `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(61)}`;

    expect(email254.length).toBe(254);
    control.setValue('not-an-email');
    expect(control.valid).toBeFalse();
    control.setValue(email254);
    expect(control.valid).toBeTrue();
    control.setValue(`${email254}x`);
    expect(control.valid).toBeFalse();
  });

  it('enforces password and confirmation boundaries without restricting characters', () => {
    const password = component.signupForm.get('password')!;
    const confirmation = component.signupForm.get('confirmPassword')!;

    password.setValue('a'.repeat(11));
    expect(password.valid).toBeFalse();
    password.setValue('Letters 123!');
    expect(password.value.length).toBe(12);
    expect(password.valid).toBeTrue();
    password.setValue('a'.repeat(128));
    expect(password.valid).toBeTrue();
    password.setValue('a'.repeat(129));
    expect(password.valid).toBeFalse();

    password.setValue('Letters 123!');
    confirmation.setValue('different123!');
    component.signupForm.updateValueAndValidity();
    expect(confirmation.hasError('mismatch')).toBeTrue();
    confirmation.setValue('Letters 123!');
    component.signupForm.updateValueAndValidity();
    expect(confirmation.valid).toBeTrue();
  });

  it('trims identity fields before sending them', fakeAsync(() => {
    registerService.registerUser.and.returnValue(of(undefined));
    component.signupForm.patchValue({
      username: '  coach  ',
      firstName: '  Yo  ',
      lastName: '  Coach  ',
      email: '  coach@example.com  ',
      password: 'Letters 123!',
      confirmPassword: 'Letters 123!'
    });

    submitAndConfirm(component);

    expect(registerService.sendEmailCode).toHaveBeenCalledOnceWith({ email: 'coach@example.com', login: 'coach', lang: 'en', invitationToken: 'tok' });
    expect(registerService.registerUser).toHaveBeenCalledOnceWith(jasmine.objectContaining({
      login: 'coach',
      firstName: 'Yo',
      lastName: 'Coach',
      email: 'coach@example.com',
      authorities: ['ROLE_CLIENT'],
      emailCode: '123456'
    }));
    flushMicrotasks();
    // 2027-01-01: signed in at once with the name and password chosen, then the invitation is accepted.
    expect(authService.signInAfterSignup).toHaveBeenCalledOnceWith('coach', 'Letters 123!');
    expect(component.leaveFor).toHaveBeenCalledOnceWith('/accept-invitation/tok?accept=1');
    expect(authService.login).not.toHaveBeenCalled();
    tick(); // the focus moved to the next field
    discardPeriodicTasks(); // the countdown of « Send the code again »
  }));

  it('sends a coach without a plan to the plan choice instead of creating an account', () => {
    component = create({});
    expect(router.navigate).toHaveBeenCalledWith(['/plans-landing'], { replaceUrl: true });
    component.signupForm.patchValue({
      username: 'coach', firstName: 'Yo', lastName: 'Coach', email: 'coach@example.com',
      password: 'Letters 123!', confirmPassword: 'Letters 123!'
    });

    component.onSubmit();

    expect(registerService.sendEmailCode).not.toHaveBeenCalled();
    expect(registerService.registerUser).not.toHaveBeenCalled();
    expect(onboardingService.onboard).not.toHaveBeenCalled();
  });

  it('registers a coach with their plan and opens their first steps, signed in (2027-01-01)', fakeAsync(() => {
    onboardingService.onboard.and.returnValue(of({}));
    component = create({ planId: '42' });
    component.signupForm.patchValue({
      username: 'coach',
      firstName: 'Yo',
      lastName: 'Coach',
      email: 'coach@example.com',
      password: 'Letters 123!',
      confirmPassword: 'Letters 123!'
    });

    submitAndConfirm(component);

    expect(registerService.registerUser).not.toHaveBeenCalled();
    expect(onboardingService.onboard).toHaveBeenCalledOnceWith(jasmine.objectContaining({
      planId: 42,
      user: jasmine.objectContaining({ authorities: ['ROLE_COACH'], emailCode: '123456' })
    }));

    expect(component.signingIn).withContext('the button stays busy while the next page opens').toBeTrue();
    flushMicrotasks();
    expect(authService.signInAfterSignup).toHaveBeenCalledOnceWith('coach', 'Letters 123!');
    expect(component.leaveFor).toHaveBeenCalledOnceWith('/coach-onboarding');
    expect(authService.login).not.toHaveBeenCalled();

    // A second click while the page opens creates nothing more.
    component.confirmCode();
    expect(onboardingService.onboard).toHaveBeenCalledTimes(1);
    tick();
    discardPeriodicTasks();
  }));

  it('Keycloak refusing the direct sign-in: its sign-in page, the name filled in, as before', fakeAsync(() => {
    onboardingService.onboard.and.returnValue(of({}));
    authService.signInAfterSignup.and.resolveTo(false);
    component = create({ planId: '42' });
    component.signupForm.patchValue({
      username: 'coach', firstName: 'Yo', lastName: 'Coach', email: 'coach@example.com',
      password: 'Letters 123!', confirmPassword: 'Letters 123!'
    });

    submitAndConfirm(component);
    flushMicrotasks();

    expect(component.leaveFor).not.toHaveBeenCalled();
    expect(authService.login).toHaveBeenCalledOnceWith(`${window.location.origin}/coach-onboarding`, 'coach');
    tick();
    discardPeriodicTasks();
  }));

  it('the sign-in page that cannot open either gives the button back with a message', fakeAsync(() => {
    registerService.registerUser.and.returnValue(of(undefined));
    authService.signInAfterSignup.and.rejectWith(new Error('network'));
    authService.login.and.rejectWith(new Error('network'));
    spyOn(console, 'error');
    component.signupForm.patchValue({
      username: 'client', firstName: 'Yo', lastName: 'Client', email: 'client@example.com',
      password: 'Letters 123!', confirmPassword: 'Letters 123!'
    });

    submitAndConfirm(component);
    flushMicrotasks();

    expect(component.signingIn).toBeFalse();
    expect(component.generalError).toBe('UNEXPECTED_ERROR_RETRY');
    tick();
    discardPeriodicTasks();
  }));

  describe('personal invitation code (2026-12-13)', () => {
    const values = {
      username: 'coach', firstName: 'Yo', lastName: 'Coach', email: 'coach@example.com',
      password: 'Letters 123!', confirmPassword: 'Letters 123!'
    };

    it('signs up an invited coach from the link, without a plan, with the code', () => {
      invites.check.and.callFake((code: string | null) => of(code
        ? { inviteOnly: false, status: 'VALID', code, planName: 'Illimite', duration: 'MONTHS', amount: 3 }
        : { inviteOnly: false, status: 'UNKNOWN' }));
      onboardingService.onboard.and.returnValue(of({}));
      component = create({ invite: 'yo-7kd3-qf2m' });

      expect(router.navigate).not.toHaveBeenCalled();
      expect(invites.check).toHaveBeenCalledWith('YO-7KD3-QF2M');
      expect(component.inviteStatus).toBe('valid');
      expect(component.invitePeriod).toBe('INVITE_PERIOD_MONTHS:{"count":3,"date":""}');
      component.signupForm.patchValue(values);
      submitAndConfirm(component);

      const sent = onboardingService.onboard.calls.mostRecent().args[0];
      expect(sent.invitationCode).toBe('YO-7KD3-QF2M');
      expect('planId' in sent).toBeFalse();
    });

    it('asks for a code before the email code while the sign-up is by invitation only', () => {
      invites.check.and.returnValue(of({ inviteOnly: true, status: 'UNKNOWN' }));
      component = create({ planId: '42' });
      expect(component.inviteOnly).toBeTrue();
      expect(router.navigate).toHaveBeenCalledWith(['/invitation'], { replaceUrl: true });
      expect(component.showInviteField).toBeTrue();
      component.signupForm.patchValue(values);

      component.onSubmit();

      expect(registerService.sendEmailCode).not.toHaveBeenCalled();
      expect(component.inviteStatus).toBe('unknown');
    });

    it('refuses a code already used', () => {
      invites.check.and.callFake((code: string | null) => of({ inviteOnly: false, status: code ? 'USED' : 'UNKNOWN' }));
      component = create({ planId: '42' });
      component.onInviteInput('YO-AAAA-BBBB');
      component.checkInvite();
      component.signupForm.patchValue(values);

      component.onSubmit();

      expect(component.inviteStatus).toBe('used');
      expect(registerService.sendEmailCode).not.toHaveBeenCalled();
    });

    it('lets a coach without code sign up as before while the sign-up is open', () => {
      onboardingService.onboard.and.returnValue(of({}));
      component = create({ planId: '42' });
      expect(component.showInviteField).toBeFalse();
      component.signupForm.patchValue(values);

      submitAndConfirm(component);

      const sent = onboardingService.onboard.calls.mostRecent().args[0];
      expect(sent.planId).toBe(42);
      expect(sent.invitationCode).toBeUndefined();
    });
  });

  it('blocks a second create-account request while the first is pending', () => {
    const pending = new Subject<void>();
    registerService.registerUser.and.returnValue(pending);
    component.signupForm.patchValue({
      username: 'coach',
      firstName: 'Yo',
      lastName: 'Coach',
      email: 'coach@example.com',
      password: 'Letters 123!',
      confirmPassword: 'Letters 123!'
    });

    submitAndConfirm(component);
    component.confirmCode();
    component.onSubmit();

    expect(registerService.registerUser).toHaveBeenCalledTimes(1);
    expect(registerService.sendEmailCode).toHaveBeenCalledTimes(1);
  });

  it('places exact uniqueness errors under their fields', () => {
    const validValues = {
      username: 'coach',
      firstName: 'Yo',
      lastName: 'Coach',
      email: 'coach@example.com',
      password: 'Letters 123!',
      confirmPassword: 'Letters 123!'
    };

    registerService.registerUser.and.returnValue(
      throwError(() => new Error('This username is already in use.'))
    );
    component.signupForm.patchValue(validValues);
    submitAndConfirm(component);
    expect(component.signupForm.get('username')?.hasError('serverConflict')).toBeTrue();
    expect(component.step).toBe('form');

    registerService.registerUser.and.returnValue(
      throwError(() => new Error('An account already exists with this email.'))
    );
    component.signupForm.patchValue(validValues);
    submitAndConfirm(component);
    expect(component.signupForm.get('email')?.hasError('serverConflict')).toBeTrue();
    expect(component.step).toBe('form');
  });

  describe('refusal codes, read before the generic 409 / 429', () => {
    const coach = {
      username: 'coach', firstName: 'Yo', lastName: 'Coach', email: 'coach@example.com',
      password: 'Letters 123!', confirmPassword: 'Letters 123!'
    };

    function submitWith(error: unknown): RegisterComponent {
      onboardingService.onboard.and.returnValue(throwError(() => error));
      const c = create({ planId: '42' });
      c.signupForm.patchValue(coach);
      submitAndConfirm(c);
      return c;
    }

    it('a plan no longer offered (409 PLAN_ARCHIVED) is not shown as an existing account', () => {
      const c = submitWith({ status: 409, error: { code: 'PLAN_ARCHIVED', error: 'This plan is no longer offered.' } });
      expect(c.generalError).toBe('CHECKOUT_PLAN_ARCHIVED');
    });

    it('too many sign-ups from the network (429) asks to try again later', () => {
      expect(submitWith({ status: 429, error: { code: 'TOO_MANY_SIGN_UPS' } }).generalError).toBe('PLEASE_TRY_AGAIN_LATER');
      expect(submitWith({ status: 429, error: null }).generalError).toBe('PLEASE_TRY_AGAIN_LATER');
    });

    it('USERNAME_TAKEN goes under the username field', () => {
      const c = submitWith({ status: 409, error: { code: 'USERNAME_TAKEN', error: 'Taken' } });
      expect(c.usernameError).toBe('USERNAME_ALREADY_IN_USE');
      expect(c.signupForm.get('username')?.hasError('serverConflict')).toBeTrue();
    });

    it('a 409 without code stays an existing account; an unknown code gets the generic error', () => {
      expect(submitWith({ status: 409, error: { error: 'A user with this username or email already exists' } }).generalError)
        .toBe('USER_ALREADY_EXISTS');
      expect(submitWith({ status: 409, error: { code: 'SUBSCRIPTION_ALREADY_RUNNING' } }).generalError)
        .toBe('UNEXPECTED_ERROR_RETRY');
    });
  });

  describe('email confirmation (2026-12-06)', () => {
    const client = {
      username: 'client', firstName: 'Yo', lastName: 'Client', email: 'client@example.com',
      password: 'Letters 123!', confirmPassword: 'Letters 123!'
    };

    beforeEach(() => component.signupForm.patchValue(client));

    it('sends a code to the address first, then creates the account with it', () => {
      registerService.registerUser.and.returnValue(of(undefined));

      component.onSubmit();

      expect(registerService.sendEmailCode).toHaveBeenCalledOnceWith({ email: 'client@example.com', login: 'client', lang: 'en', invitationToken: 'tok' });
      expect(registerService.registerUser).not.toHaveBeenCalled();
      expect(component.step).toBe('code');
      expect(component.codeSentTo).toBe('client@example.com');
      expect(component.resendIn).toBe(60);

      component.codeControl.setValue(' 123 456 ');
      component.confirmCode();

      expect(registerService.registerUser).toHaveBeenCalledOnceWith(jasmine.objectContaining({ emailCode: '123456' }));
    });

    it('a code that is not 6 digits is refused without asking the server', () => {
      component.onSubmit();
      component.codeControl.setValue('12a4');
      component.confirmCode();

      expect(component.codeError).toBe('EMAIL_CODE_REQUIRED');
      expect(registerService.registerUser).not.toHaveBeenCalled();
    });

    it('a wrong code stays on the code step and says how many tries are left', () => {
      registerService.registerUser.and.returnValue(throwError(() => new RegistrationRequestError(
        'This code is not correct.', 400, 'EMAIL_CODE_INVALID', { code: 'EMAIL_CODE_INVALID', attemptsLeft: 3 })));

      submitAndConfirm(component, '654321');

      expect(component.step).toBe('code');
      expect(component.codeError).toBe('EMAIL_CODE_INVALID:{"count":3}');
      expect(component.generalError).toBeNull();
      expect(authService.login).not.toHaveBeenCalled();
    });

    it('a coach gets the same answers from the sign-up with a plan', () => {
      onboardingService.onboard.and.returnValue(throwError(() => ({ status: 400, error: { code: 'EMAIL_CODE_INVALID', attemptsLeft: 2 } })));
      const coach = create({ planId: '42' });
      coach.signupForm.patchValue(client);

      submitAndConfirm(coach, '654321');

      expect(coach.codeError).toBe('EMAIL_CODE_INVALID:{"count":2}');
    });

    it('an expired code empties the field and asks for a new one', () => {
      registerService.registerUser.and.returnValue(throwError(() => new RegistrationRequestError(
        'This code is no longer valid: ask for a new one.', 400, 'EMAIL_CODE_EXPIRED')));

      submitAndConfirm(component);

      expect(component.step).toBe('code');
      expect(component.codeError).toBe('EMAIL_CODE_EXPIRED');
      expect(component.codeControl.value).toBe('');
    });

    it('another refusal at the end stays on the code step', () => {
      registerService.registerUser.and.returnValue(throwError(() => new RegistrationRequestError('down', 503)));

      submitAndConfirm(component);

      expect(component.step).toBe('code');
      expect(component.generalError).toBe('UNEXPECTED_ERROR_RETRY');
      expect(component.codeError).toBeNull();
    });

    it('a username taken at the end brings back the form, and the code already sent is kept', () => {
      registerService.registerUser.and.returnValue(throwError(() => new Error('This username is already in use.')));

      submitAndConfirm(component);

      expect(component.step).toBe('form');
      expect(component.signupForm.get('username')?.hasError('serverConflict')).toBeTrue();

      registerService.registerUser.and.returnValue(of(undefined));
      component.signupForm.patchValue({ username: 'client2' });
      component.onSubmit();

      expect(component.step).toBe('code');
      expect(component.codeControl.value).toBe('123456');
      component.confirmCode();
      expect(registerService.sendEmailCode).toHaveBeenCalledTimes(1);
      expect(registerService.registerUser.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({
        login: 'client2', emailCode: '123456'
      }));
    });

    it('the same address gets no second code; a changed address gets one', () => {
      component.onSubmit();
      component.editEmail();
      expect(component.step).toBe('form');

      component.onSubmit();
      expect(component.step).toBe('code');
      expect(registerService.sendEmailCode).toHaveBeenCalledTimes(1);

      component.editEmail();
      component.signupForm.patchValue({ email: 'other@example.com' });
      component.onSubmit();
      expect(registerService.sendEmailCode).toHaveBeenCalledTimes(2);
      expect(component.codeSentTo).toBe('other@example.com');
    });

    it('« Send the code again » waits for the countdown, then sends a new code', () => {
      jasmine.clock().install();
      try {
        component.onSubmit();
        component.resendCode();
        expect(registerService.sendEmailCode).toHaveBeenCalledTimes(1);

        jasmine.clock().tick(59_000);
        expect(component.resendIn).toBe(1);
        jasmine.clock().tick(1_000);
        expect(component.resendIn).toBe(0);

        component.resendCode();
        expect(registerService.sendEmailCode).toHaveBeenCalledTimes(2);
        expect(component.codeNotice).toBe('EMAIL_CODE_RESENT');
        expect(component.resendIn).toBe(60);
      } finally {
        component.ngOnDestroy();
        jasmine.clock().uninstall();
      }
    });

    it('a code sent less than a minute ago opens the code step with the time left', () => {
      registerService.sendEmailCode.and.returnValue(throwError(() => ({
        status: 429, error: { code: 'EMAIL_CODE_TOO_SOON', retryAfter: 42 }
      })));

      component.onSubmit();

      expect(component.step).toBe('code');
      expect(component.resendIn).toBe(42);
      expect(component.generalError).toBeNull();
    });

    it('an address already used is shown under its field before any code', () => {
      registerService.sendEmailCode.and.returnValue(throwError(() => ({
        status: 409, error: { error: 'An account already exists with this email.' }
      })));

      component.onSubmit();

      expect(component.step).toBe('form');
      expect(component.signupForm.get('email')?.hasError('serverConflict')).toBeTrue();
    });

    it('too many codes, or an email that could not leave, are explained', () => {
      registerService.sendEmailCode.and.returnValue(throwError(() => ({ status: 429, error: { code: 'EMAIL_CODE_LIMIT' } })));
      component.onSubmit();
      expect(component.generalError).toBe('EMAIL_CODE_LIMIT');

      registerService.sendEmailCode.and.returnValue(throwError(() => ({ status: 503, error: { code: 'EMAIL_CODE_NOT_SENT' } })));
      component.onSubmit();
      expect(component.generalError).toBe('EMAIL_CODE_NOT_SENT');

      registerService.sendEmailCode.and.returnValue(throwError(() => ({ status: 429, error: { code: 'TOO_MANY_EMAIL_CODES' } })));
      component.onSubmit();
      expect(component.generalError).toBe('PLEASE_TRY_AGAIN_LATER');
      expect(component.step).toBe('form');
    });
  });

  describe('referral code of a coach sign-up (AFF-10)', () => {
    const coach = {
      username: 'coach', firstName: 'Yo', lastName: 'Coach', email: 'coach@example.com',
      password: 'Letters 123!', confirmPassword: 'Letters 123!'
    };
    afterEach(() => localStorage.removeItem('yocoach.referral'));

    it('fills the code of the link, checks it and sends it with the sign-up', () => {
      onboardingService.onboard.and.returnValue(of({}));
      const c = create({ planId: '42', ref: 'khalil-7f3k' });
      expect(c.referralCode).toBe('KHALIL-7F3K');
      expect(c.referralStatus).toBe('valid');
      expect(c.referrerName).toBe('Khalil B.');
      c.signupForm.patchValue(coach);
      submitAndConfirm(c);
      expect(onboardingService.onboard.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({
        planId: 42, referralCode: 'KHALIL-7F3K', referralSource: 'LINK'
      }));
    });

    it('keeps the code of the link through the detour by the plans page', () => {
      create({ ref: 'KHALIL-7F3K' });
      expect(router.navigate).toHaveBeenCalledWith(['/plans-landing'], { replaceUrl: true });
      expect(create({ planId: '42' }).referralCode).toBe('KHALIL-7F3K');
    });

    it('a typed code replaces the code of the link', () => {
      onboardingService.onboard.and.returnValue(of({}));
      const c = create({ planId: '42', ref: 'KHALIL-7F3K' });
      c.onReferralInput('amel-2b9c');
      c.checkReferralCode();
      expect(onboardingService.checkReferralCode).toHaveBeenCalledWith('AMEL-2B9C');
      c.signupForm.patchValue(coach);
      submitAndConfirm(c);
      expect(onboardingService.onboard.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({
        referralCode: 'AMEL-2B9C', referralSource: 'CODE'
      }));
    });

    it('an invalid or unchecked code never blocks the sign-up', () => {
      onboardingService.onboard.and.returnValue(of({}));
      onboardingService.checkReferralCode.and.returnValue(of({ status: 'INVALID' }));
      const c = create({ planId: '42', ref: 'NOBODY-1234' });
      expect(c.referralStatus).toBe('invalid');
      c.onReferralInput('a b');
      c.checkReferralCode();
      expect(c.referralStatus).toBe('invalid');
      c.signupForm.patchValue(coach);
      expect(c.signupForm.valid).toBeTrue();
      submitAndConfirm(c);
      expect(onboardingService.onboard).toHaveBeenCalled();
      expect(onboardingService.onboard.calls.mostRecent().args[0].referralCode).toBeUndefined();

      onboardingService.checkReferralCode.and.returnValue(throwError(() => ({ status: 503 })));
      c.onReferralInput('KHALIL-7F3K');
      c.checkReferralCode();
      expect(c.referralStatus).toBe('unverified');
    });

    it('a removed code is not sent and is forgotten', () => {
      onboardingService.onboard.and.returnValue(of({}));
      const c = create({ planId: '42', ref: 'KHALIL-7F3K' });
      c.removeReferral();
      c.signupForm.patchValue(coach);
      submitAndConfirm(c);
      expect(onboardingService.onboard.calls.mostRecent().args[0].referralCode).toBeUndefined();
      expect(create({ planId: '42' }).referralCode).toBe('');
    });

    it('an invited client never sees nor sends a referral code', () => {
      const c = create({ invitationToken: 'tok', ref: 'KHALIL-7F3K' });
      expect(c.referralCode).toBe('');
      expect(onboardingService.checkReferralCode).not.toHaveBeenCalled();
    });
  });

  it('a username with a space is refused before the email code is sent (2026-12-21)', () => {
    const c = create({ invitationToken: 'tok' });
    c.signupForm.patchValue({
      username: 'Julie Martin', firstName: 'Julie', lastName: 'Martin', email: 'julie@example.com',
      password: 'a-long-password-1', confirmPassword: 'a-long-password-1'
    });
    c.onSubmit();
    expect(registerService.sendEmailCode).not.toHaveBeenCalled();
    expect(c.getFieldError('username')).toBe('REGISTER_USERNAME_INVALID');

    c.signupForm.patchValue({ username: 'julie.martin' });
    expect(c.signupForm.get('username')!.valid).toBeTrue();
    c.signupForm.patchValue({ username: 'جميلة_1' });
    expect(c.signupForm.get('username')!.valid).withContext('letters of any language').toBeTrue();
  });
});
