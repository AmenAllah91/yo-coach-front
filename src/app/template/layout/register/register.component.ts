import { clientInvitationPath } from 'app/config/client-invitation-link';
import { CommonModule } from '@angular/common';
import { PlanFeatureListComponent } from 'app/components/plan-feature-list/plan-feature-list.component';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { AbstractControl, FormBuilder, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { LanguageService } from '../../../service/language.service';
import {
  OnboardingResponse,
  RegistrationUser,
  SubscriptionPlanDto,
  planFeatureLines
} from '../../../models/subscription-onboarding.model';
import { RegisterService } from '../../../service/register.service';
import { SubscriptionOnboardingService } from '../../../service/subscription-onboarding.service';
import { AuthService } from '../../../config/auth.service';
import { forgetReferralCode, normalizeReferralCode, rememberReferralCode, storedReferralCode } from '../../../service/referral-code';
import { CoachInvitesService, InviteCheck } from '../../../service/coach-invites.service';
import { InvitationService } from '../../../service/invitation.service';

/**
 * Refusal codes of the sign-up (CE, YoSales) with their text, read before the generic 409 / 429 handling.
 * TOO_MANY_SIGN_UPS: the sign-up limit per network (429).
 */
const REGISTER_ERROR_KEYS: Record<string, string> = {
  PLAN_ARCHIVED: 'CHECKOUT_PLAN_ARCHIVED',
  TOO_MANY_SIGN_UPS: 'PLEASE_TRY_AGAIN_LATER',
  TEAM_INVITATION_PENDING: 'REGISTER_TEAM_INVITATION_PENDING',
  // Email confirmation (2026-12-06): codes asked too often, or an email that could not leave.
  TOO_MANY_EMAIL_CODES: 'PLEASE_TRY_AGAIN_LATER',
  EMAIL_CODE_LIMIT: 'EMAIL_CODE_LIMIT',
  EMAIL_CODE_NOT_SENT: 'EMAIL_CODE_NOT_SENT',
  // Personal invitations (2026-12-13).
  INVITATION_REQUIRED: 'INVITE_CODE_REQUIRED',
  INVITATION_INVALID: 'INVITE_CODE_UNKNOWN',
  INVITATION_USED: 'INVITE_CODE_USED',
  INVITATION_CANCELLED: 'INVITE_CODE_CANCELLED',
  // A client invited by email signs up with the invited address (2026-12-21).
  INVITATION_EMAIL_MISMATCH: 'REGISTER_INVITATION_EMAIL_MISMATCH',
  USERNAME_INVALID: 'REGISTER_USERNAME_INVALID',
};

/** The invitation code as stored (YO-XXXX-XXXX), from what was typed; null when it cannot be one (as CE). */
export function normalizeInviteCode(value: string | null | undefined): string | null {
  let code = String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length === 10 && code.startsWith('YO')) code = code.slice(2);
  return code.length === 8 ? `YO-${code.slice(0, 4)}-${code.slice(4)}` : null;
}

/** Email confirmation (2026-12-06): a new code can be asked after this many seconds (as the server). */
const RESEND_DELAY_SECONDS = 60;

/** The stable code of a refusal, whether the call passed the HTTP error on (onboarding) or wrapped it (client sign-up). */
function refusalCode(error: any): string {
  return String(error?.error?.code ?? error?.code ?? '');
}

/** The other fields of a refusal (attemptsLeft, retryAfter...). */
function refusalDetails(error: any): Record<string, any> {
  return error?.error && typeof error.error === 'object' ? error.error : (error?.details ?? {});
}

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [CommonModule,ReactiveFormsModule,TranslateModule,RouterLink,PlanFeatureListComponent],
  templateUrl: './register.component.html',
  styleUrl: './register.component.scss'
})
export class RegisterComponent implements OnInit, OnDestroy {
  signupForm!: FormGroup;
  usernameError: string | null = null;
  passwordError: string | null = null;
  generalError: string | null = null;
  accountExists = false;
  selectedPlan: SubscriptionPlanDto | null = null;
  planId: number | null = null;
  planLoadError: string | null = null;
  invitationToken: string | null = null;
  /** Coach's sign-up link (no email): the client account asks to join once created. */
  joinToken: string | null = null;
  isSubmitting = false;
  /** AFF-10: referral code of the coach sign-up (from the link, or typed). Never blocks the sign-up. */
  referralCode = '';
  referralSource: 'LINK' | 'CODE' = 'CODE';
  /** Hidden behind a blue link (2026-12-17): everyone thought it was required. Shown when a code is already there. */
  showReferralField = false;
  referralStatus: 'idle' | 'checking' | 'valid' | 'invalid' | 'unavailable' | 'unverified' = 'idle';
  referrerName = '';
  private referralCheckId = 0;
  /**
   * Personal invitation of a coach (2026-12-13): from the link (?invite=) or typed. Required while the sign-up is open
   * to invited coaches only.
   */
  inviteCode = '';
  inviteStatus: 'idle' | 'checking' | 'valid' | 'used' | 'cancelled' | 'unknown' | 'error' = 'idle';
  invite: InviteCheck | null = null;
  /** The admin closed the sign-up to people without a code. */
  inviteOnly = false;
  /** The field shows when a code came with the link, is required, or was asked for (« I have an invitation code »). */
  showInviteField = false;
  private inviteCheckId = 0;
  /**
   * A coach without a code: the form waits for the answer « on invitation or not », so it never shows before the
   * closed door. True at once with a code or for a client.
   */
  doorChecked = false;
  showPassword = false;
  showConfirmPassword = false;
  /**
   * Email confirmation (2026-12-06): the form first sends a 6-digit code to the address, the account is created once
   * the code is typed. 'form' then 'code'; back to 'form' to change the address or fix a field.
   */
  step: 'form' | 'code' = 'form';
  /** The address the last code went to: the code step opens again without a new code while it is unchanged. */
  codeSentTo: string | null = null;
  readonly codeControl = new FormControl('', { nonNullable: true });
  /** The form of the code step: it makes (ngSubmit) work (see the template). */
  readonly codeForm = new FormGroup({ emailCode: this.codeControl });
  codeError: string | null = null;
  /** "A new code was sent": shown under the code field after a resend. */
  codeNotice: string | null = null;
  isSendingCode = false;
  /** The account exists and the next page is opening, signed in: the button stays busy (no second sign-up). */
  signingIn = false;
  /** Seconds before « Send the code again » works (0: now). */
  resendIn = 0;
  private resendTimer: ReturnType<typeof setInterval> | null = null;
  /** The site bar, as on the plans page: the logo goes back to yo-coach.app. */
  readonly siteUrl = 'https://yo-coach.app';

  constructor(
    private fb: FormBuilder,
    private registerService: RegisterService,
    private onboardingService: SubscriptionOnboardingService,
    private authService: AuthService,
    private route: ActivatedRoute,
    private router: Router,
    private translate: TranslateService,
    private languageService: LanguageService,
    private invites: CoachInvitesService,
    private invitations: InvitationService
) {}

  ngOnInit(): void {
    this.translate.use(this.languageService.getCurrentLanguage());
    this.signupForm = this.fb.group({
      // 2026-12-21: what Keycloak accepts (letters, digits, . _ - @, no space), checked before the email code is sent.
      username: ['', [this.trimmedRequired, this.trimmedLength(3, 50), Validators.pattern(/^\s*[\p{L}\p{N}._@-]+\s*$/u)]],
      firstName: ['', [this.trimmedRequired, this.trimmedMaxLength(100)]],
      lastName: ['', [this.trimmedRequired, this.trimmedMaxLength(100)]],
      email: ['', [this.trimmedRequired, this.trimmedMaxLength(254), Validators.email]],
      password: ['', [Validators.required, Validators.minLength(12), Validators.maxLength(128)]],
      confirmPassword: ['', [Validators.required]]
    }, { validators: this.passwordMatchValidator });
    this.invitationToken = this.route.snapshot.queryParamMap.get('invitationToken');
    this.joinToken = this.route.snapshot.queryParamMap.get('joinToken');
    if (this.invitationToken) this.useInvitedEmail(this.invitationToken);
    if (!this.isClientSignup) {
      this.prefillReferralCode();
      const fromLink = this.route.snapshot.queryParamMap.get('invite');
      if (fromLink) {
        this.inviteCode = normalizeInviteCode(fromLink) ?? fromLink.slice(0, 20);
        this.showInviteField = true;
      }
      // Also tells whether a code is required now.
      if (this.inviteCode) this.doorChecked = true;
      this.checkInvite();
    } else {
      this.doorChecked = true;
    }
    const planId = Number(this.route.snapshot.queryParamMap.get('planId'));
    if (!this.isClientSignup && Number.isInteger(planId) && planId > 0) {
      this.planId = planId;
      this.loadSelectedPlan(planId);
    } else if (!this.isClientSignup && this.inviteCode) {
      // An invited coach signs up without choosing a plan: the invitation gives it.
    } else if (!this.isClientSignup) {
      // Clients sign up from their coach's invitation; anyone else is a coach and starts from a plan (trial included).
      void this.router.navigate(['/plans-landing'], { replaceUrl: true });
    }
  }

  /** The address the invitation was sent to: filled in and kept (null when the invitation gave none). */
  invitedEmail: string | null = null;

  /**
   * 2026-12-21: a client invited by email signs up with the invited address. With another one the account was created,
   * then the invitation was refused (other address) and the client stayed without a coach. The server refuses it too.
   */
  private useInvitedEmail(token: string): void {
    this.invitations.getInvitationByToken(token).subscribe({
      next: (invitation) => {
        const email = typeof invitation?.email === 'string' ? invitation.email.trim() : '';
        if (!email) return;
        this.invitedEmail = email;
        const control = this.signupForm.get('email');
        control?.setValue(email);
        control?.disable();
      },
      // The page still works: the server checks the address before sending the code.
      error: () => {}
    });
  }

  ngOnDestroy(): void {
    this.stopResendCountdown();
  }

  get languages(): string[] {
    return this.languageService.languages;
  }

  get lang(): string {
    return this.languageService.getCurrentLanguage();
  }

  setLanguage(lang: string): void {
    this.languageService.setLanguage(lang);
  }

  /** Days of free trial of the chosen plan (0 for a free plan or a plan without trial). */
  get trialDays(): number {
    const plan = this.selectedPlan;
    if (!plan || plan.free || plan.price === 0) return 0;
    return Math.max(0, plan.freeTrialDays ?? 0);
  }

  /** "What's included" only opens on something: the plan's texts or its catalog features. */
  get hasPlanFeatures(): boolean {
    return planFeatureLines(this.selectedPlan, this.languageService.getCurrentLanguage()).length > 0;
  }

  /** A field shows its error once left (or after a submit), not at the first key typed. */
  showError(controlName: string): boolean {
    const control = this.signupForm.get(controlName);
    return !!control && control.invalid && control.touched;
  }

  /** Live rule under the password: the only rule of the sign-up (12 characters). */
  get passwordLongEnough(): boolean {
    return String(this.signupForm.get('password')?.value ?? '').length >= 12;
  }

  get passwordsMatch(): boolean {
    const confirm = String(this.signupForm.get('confirmPassword')?.value ?? '');
    return !!confirm && confirm === String(this.signupForm.get('password')?.value ?? '');
  }

  /** A code is asked for: required by the admin, or one was typed or came with the link. */
  get inviteNeeded(): boolean {
    return this.inviteOnly || !!this.inviteCode.trim();
  }

  onInviteInput(value: string): void {
    this.inviteCode = (value ?? '').slice(0, 20);
    this.inviteStatus = 'idle';
    this.invite = null;
    this.inviteCheckId++;
  }

  /** Reads the code (and whether one is required); {@code then} runs once the code is valid. */
  checkInvite(then?: () => void): void {
    const raw = this.inviteCode.trim();
    const code = raw ? normalizeInviteCode(raw) : null;
    if (raw && !code) {
      this.inviteStatus = 'unknown';
      return;
    }
    if (code) this.inviteCode = code;
    const id = ++this.inviteCheckId;
    if (code) this.inviteStatus = 'checking';
    this.invites.check(code).subscribe({
      next: (answer) => {
        if (id !== this.inviteCheckId) return;
        this.inviteOnly = !!answer?.inviteOnly;
        if (this.inviteOnly) this.showInviteField = true;
        if (!code) {
          this.inviteStatus = 'idle';
          this.doorChecked = true;
          // On invitation and no code: the closed door, where the code is asked first (2026-12-13).
          if (this.inviteOnly && !this.isClientSignup) {
            void this.router.navigate(['/invitation'], { replaceUrl: true });
          }
          return;
        }
        this.invite = answer;
        this.inviteStatus = answer?.status === 'VALID' ? 'valid'
          : answer?.status === 'USED' ? 'used'
          : answer?.status === 'CANCELLED' ? 'cancelled' : 'unknown';
        if (this.inviteStatus === 'valid') then?.();
      },
      error: () => {
        this.doorChecked = true;
        if (id === this.inviteCheckId && code) this.inviteStatus = 'error';
      }
    });
  }

  /** « Offered: Illimité for 3 months », from the code read. */
  get invitePeriod(): string {
    const i = this.invite;
    if (!i?.duration) return '';
    return this.translate.instant('INVITE_PERIOD_' + i.duration, {
      count: i.amount ?? 0,
      date: i.endDate ? i.endDate.split('-').reverse().join('/') : ''
    });
  }

  /** The code of the link (kept for the detour by the plans page), else the one kept in this browser. */
  private prefillReferralCode(): void {
    const fromLink = normalizeReferralCode(this.route.snapshot.queryParamMap.get('ref'));
    if (fromLink) {
      rememberReferralCode(fromLink);
    }
    const code = fromLink ?? storedReferralCode();
    if (code) {
      this.referralCode = code;
      this.referralSource = 'LINK';
      this.showReferralField = true;
      this.checkReferralCode();
    }
  }

  /** A typed code replaces the code of the link. */
  onReferralInput(value: string): void {
    this.referralCode = (value ?? '').slice(0, 20);
    this.referralSource = 'CODE';
    this.referralStatus = 'idle';
    this.referrerName = '';
    this.referralCheckId++;
  }

  checkReferralCode(): void {
    const raw = this.referralCode.trim();
    if (!raw) {
      this.referralStatus = 'idle';
      return;
    }
    const code = normalizeReferralCode(raw);
    if (!code) {
      this.referralStatus = 'invalid';
      return;
    }
    this.referralCode = code;
    const id = ++this.referralCheckId;
    this.referralStatus = 'checking';
    this.onboardingService.checkReferralCode(code).subscribe({
      next: (answer) => {
        if (id !== this.referralCheckId) return; // the code changed meanwhile
        this.referrerName = [answer?.firstName, answer?.initial].filter(Boolean).join(' ');
        this.referralStatus = answer?.status === 'VALID' ? 'valid'
          : answer?.status === 'INVALID' ? 'invalid'
          : answer?.status === 'UNAVAILABLE' ? 'unavailable' : 'unverified';
      },
      error: () => {
        if (id === this.referralCheckId) this.referralStatus = 'unverified';
      }
    });
  }

  removeReferral(): void {
    this.referralCode = '';
    this.referralSource = 'CODE';
    this.referralStatus = 'idle';
    this.referrerName = '';
    this.referralCheckId++;
    forgetReferralCode();
  }

  /** The code goes with the sign-up even when it could not be checked: YoSales decides, the sign-up never waits. */
  private referralPayload(): { referralCode?: string; referralSource?: 'LINK' | 'CODE' } {
    const code = normalizeReferralCode(this.referralCode);
    return code ? { referralCode: code, referralSource: this.referralSource } : {};
  }

  passwordMatchValidator(formGroup: AbstractControl): ValidationErrors | null {
    const password = formGroup.get('password');
    const confirmPassword = formGroup.get('confirmPassword');

    if (confirmPassword?.value && password?.value !== confirmPassword.value) {
      confirmPassword.setErrors({ ...confirmPassword.errors, mismatch: true });
      return null;
    }

    if (confirmPassword?.hasError('mismatch')) {
      const errors = { ...confirmPassword.errors };
      delete errors['mismatch'];
      confirmPassword.setErrors(Object.keys(errors).length ? errors : null);
    }
    return null;
  }

  /** The form: checked here, then the code goes to the address (or the code step opens again for the same address). */
  onSubmit(): void {
    if (this.isSubmitting || this.isSendingCode) return;

    this.usernameError = null;
    this.passwordError = null;
    this.generalError = null;
    this.accountExists = false;
    const formValues = this.normalizedFormValue();

    if (this.signupForm.invalid) {
      this.signupForm.markAllAsTouched();
      this.focusFirstInvalidField();
      return;
    }

    if (!this.isClientSignup && this.inviteNeeded && this.inviteStatus !== 'valid') {
      // The code before the email code: no code sent for a sign-up that would be refused.
      if (this.inviteStatus === 'idle' && this.inviteCode.trim()) {
        this.checkInvite(() => this.onSubmit());
        return;
      }
      this.showInviteField = true;
      if (this.inviteStatus === 'idle') this.inviteStatus = 'unknown';
      this.focusField('inviteCode');
      return;
    }

    if (!this.isClientSignup && !this.planId && this.inviteStatus !== 'valid') {
      void this.router.navigate(['/plans-landing']);
      return;
    }

    if (this.codeSentTo === formValues.email) {
      this.openCodeStep();
      return;
    }
    this.sendCode(false);
  }

  /** « Send the code again » of the code step. */
  resendCode(): void {
    if (this.resendIn > 0 || this.isSendingCode || this.isSubmitting) return;
    this.sendCode(true);
  }

  /** « Change my email address »: back to the form, on the address field. */
  editEmail(): void {
    this.step = 'form';
    this.codeError = null;
    this.codeNotice = null;
    this.generalError = null;
    this.focusField('email');
  }

  private sendCode(resend: boolean): void {
    const values = this.signupForm.getRawValue();
    this.isSendingCode = true;
    this.codeError = null;
    this.codeNotice = null;
    this.generalError = null;
    this.registerService.sendEmailCode({
      email: values.email, login: values.username, lang: this.lang,
      ...(this.invitationToken ? { invitationToken: this.invitationToken } : {})
    }).pipe(
      finalize(() => this.isSendingCode = false)
    ).subscribe({
      next: () => {
        this.codeSentTo = values.email;
        this.codeControl.setValue('');
        if (resend) this.codeNotice = this.translate.instant('EMAIL_CODE_RESENT');
        this.startResendCountdown(RESEND_DELAY_SECONDS);
        this.openCodeStep();
      },
      error: (error) => {
        const code = refusalCode(error);
        if (code === 'EMAIL_CODE_TOO_SOON') {
          // A code left for this address less than a minute ago: it is still the one to type.
          this.codeSentTo = values.email;
          this.startResendCountdown(Number(refusalDetails(error)['retryAfter']) || RESEND_DELAY_SECONDS);
          this.openCodeStep();
          return;
        }
        this.showRegistrationError(error);
        // A field to fix (address or username taken): the form, where it is shown.
        if (!this.generalError) this.step = 'form';
      }
    });
  }

  /** The code step: the account is created with the code typed. */
  confirmCode(): void {
    if (this.isSubmitting || this.signingIn) return;
    this.codeNotice = null;
    this.generalError = null;
    const emailCode = this.codeControl.value.replace(/\s/g, '');
    if (!/^\d{6}$/.test(emailCode)) {
      this.codeError = this.translate.instant('EMAIL_CODE_REQUIRED');
      this.focusField('emailCode');
      return;
    }
    this.codeError = null;

    const formValues = this.signupForm.getRawValue();
    const isCoachRegistration = !this.isClientSignup;
    const user: RegistrationUser = {
      login: formValues.username,
      email: formValues.email,
      password: formValues.password,
      firstName: formValues.firstName,
      lastName: formValues.lastName,
      authorities: [isCoachRegistration ? 'ROLE_COACH' : 'ROLE_CLIENT'],
      emailCode
    };

    this.isSubmitting = true;
    this.accountExists = false;
    const registration$: Observable<void | OnboardingResponse> = isCoachRegistration
      ? this.onboardingService.onboard({
        user,
        ...(this.planId ? { planId: this.planId } : {}),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        ...this.referralPayload(),
        ...(this.inviteStatus === 'valid' ? { invitationCode: this.inviteCode } : {})
      })
      : this.registerService.registerUser(user);

    registration$.pipe(
      finalize(() => this.isSubmitting = false)
    ).subscribe({
      next: () => {
        const targetPath = this.isClientSignup
          ? this.invitationReturnPath()
          : (isCoachRegistration ? '/coach-onboarding' : '/');
        this.signingIn = true;
        void this.openSignedIn(targetPath, user.login, user.password);
      },
      error: (error) => {
        const code = refusalCode(error);
        if (code === 'EMAIL_CODE_INVALID') {
          const left = Number(refusalDetails(error)['attemptsLeft']);
          this.codeError = this.translate.instant('EMAIL_CODE_INVALID', { count: Number.isFinite(left) ? left : 1 });
          this.focusField('emailCode');
          return;
        }
        if (code === 'EMAIL_CODE_EXPIRED' || code === 'EMAIL_CODE_REQUIRED') {
          this.codeError = this.translate.instant(code);
          this.codeControl.setValue('');
          return;
        }
        this.showRegistrationError(error);
        // A field to fix (username or address taken): back to the form, where it is shown. Otherwise the message
        // stays on the code step.
        if (!this.generalError) this.step = 'form';
      }
    });
  }

  /**
   * 2027-01-01: the new account is signed in at once and its next page opens (the coach's first steps, the invitation
   * accepted, the request to the coach sent). Before, Keycloak's sign-in page came, the name filled in, to type the
   * password again. It still comes when Keycloak refuses this sign-in (an action still asked of the account…).
   */
  private async openSignedIn(targetPath: string, username: string, password: string): Promise<void> {
    const signedIn = await this.authService.signInAfterSignup(username, password).catch(() => false);
    if (signedIn) {
      this.leaveFor(targetPath);
      return;
    }
    const redirectUri = new URL(targetPath, window.location.origin).toString();
    try {
      await this.authService.login(redirectUri, username);
    } catch (error) {
      this.signingIn = false;
      this.generalError = this.translate.instant('UNEXPECTED_ERROR_RETRY');
      console.error('Unable to start authentication after registration:', error);
    }
  }

  /** A full load of the next page: the app starts again, signed in (Keycloak, the account's sync, its language…). */
  leaveFor(path: string): void {
    window.location.assign(path);
  }

  /** A refusal of the server under its field, or as a general message. */
  private showRegistrationError(error: any): void {
    const message = String(error?.error?.error || error?.error || error?.message || '');
    if (refusalCode(error) === 'ACCOUNT_ALREADY_EXISTS') {
      // SUB-14: one trial per coach: point to the sign-in instead of a generic error.
      this.accountExists = true;
      this.signupForm.get('email')?.setErrors({ serverConflict: true });
      this.signupForm.get('email')?.markAsTouched();
      console.error('Registration error:', error);
      return;
    }
    // The code of CE / YoSales comes before the generic 409 / 429 text (a plan no longer offered is not an
    // existing account).
    const code = refusalCode(error);
    if (code === 'USERNAME_TAKEN') {
      this.usernameError = this.translate.instant('USERNAME_ALREADY_IN_USE');
      this.signupForm.get('username')?.setErrors({ serverConflict: true });
      this.signupForm.get('username')?.markAsTouched();
      console.error('Registration error:', error);
      return;
    }
    const codeKey = REGISTER_ERROR_KEYS[code] ?? (error?.status === 429 ? 'PLEASE_TRY_AGAIN_LATER' : null);
    if (codeKey) {
      this.generalError = this.translate.instant(codeKey);
      console.error('Registration error:', error);
      return;
    }
    if (message.includes('This username is already in use.')) {
      this.usernameError = this.translate.instant('USERNAME_ALREADY_IN_USE');
      this.signupForm.get('username')?.setErrors({ serverConflict: true });
    } else if (message.includes('An account already exists with this email.')) {
      this.signupForm.get('email')?.setErrors({ serverConflict: true });
    } else if (error?.status === 409 && !code) {
      // Without a code, a 409 of the sign-up is an account conflict (Keycloak).
      this.generalError = this.translate.instant('USER_ALREADY_EXISTS');
    } else {
      this.generalError = this.translate.instant('UNEXPECTED_ERROR_RETRY');
    }
    if (message.includes('This username is already in use.')) {
      this.signupForm.get('username')?.markAsTouched();
    } else if (message.includes('An account already exists with this email.')) {
      this.signupForm.get('email')?.markAsTouched();
    }
    console.error('Registration error:', error);
  }

  signIn(): void {
    const targetPath = this.isClientSignup
      ? this.invitationReturnPath()
      : '/';
    const redirectUri = new URL(targetPath, window.location.origin).toString();
    void this.authService.login(redirectUri).catch(error => {
      this.generalError = this.translate.instant('UNEXPECTED_ERROR_RETRY');
      console.error('Unable to start authentication:', error);
    });
  }

  /** Clients sign up from an invitation (email) or from their coach's sign-up link. */
  get isClientSignup(): boolean {
    return !!this.invitationToken || !!this.joinToken;
  }

  /** Back to the invitation (accepted at once) or to the link (request sent at once). */
  private invitationReturnPath(): string {
    return this.invitationToken
      ? `${clientInvitationPath(this.invitationToken)}?accept=1`
      : `/join/${encodeURIComponent(this.joinToken!)}?request=1`;
  }

  getFieldError(controlName: string): string | null {
    const control = this.signupForm.get(controlName);
    if (control?.hasError('required')) {
      return this.translate.instant('FIELD_REQUIRED', { field: this.fieldLabel(controlName) });
    }
    if (control?.hasError('email')) {
      return this.translate.instant('INVALID_EMAIL_FORMAT');
    }
    if (controlName === 'username' && control?.hasError('pattern')) {
      return this.translate.instant('REGISTER_USERNAME_INVALID');
    }
    if (control?.hasError('serverConflict')) {
      return controlName === 'username'
        ? this.translate.instant('USERNAME_ALREADY_IN_USE')
        : this.translate.instant('EMAIL_ALREADY_IN_USE');
    }
    if (control?.hasError('minlength')) {
      return this.translate.instant('FIELD_MIN_LENGTH', { field: this.fieldLabel(controlName), count: control.errors?.['minlength'].requiredLength });
    }
    if (control?.hasError('trimmedMinlength')) {
      return this.translate.instant('FIELD_MIN_LENGTH', { field: this.fieldLabel(controlName), count: control.errors?.['trimmedMinlength'].requiredLength });
    }
    if (control?.hasError('maxlength') || control?.hasError('trimmedMaxlength')) {
      const details = control.errors?.['maxlength'] || control.errors?.['trimmedMaxlength'];
      return this.translate.instant('FIELD_MAX_LENGTH', { field: this.fieldLabel(controlName), count: details.requiredLength });
    }
    if (controlName === 'confirmPassword' && control?.hasError('mismatch')) {
      return this.translate.instant('PASSWORDS_DO_NOT_MATCH');
    }
    return null;
  }

  normalizeField(controlName: 'username' | 'firstName' | 'lastName' | 'email'): void {
    const control = this.signupForm.get(controlName);
    if (!control) return;
    control.setValue(String(control.value ?? '').trim(), { emitEvent: false });
    control.updateValueAndValidity();
  }

  clearServerError(controlName: 'username' | 'email'): void {
    const control = this.signupForm.get(controlName);
    if (!control?.hasError('serverConflict')) return;
    const errors = { ...control.errors };
    delete errors['serverConflict'];
    control.setErrors(Object.keys(errors).length ? errors : null);
    if (controlName === 'username') this.usernameError = null;
  }

  private openCodeStep(): void {
    this.step = 'code';
    this.focusField('emailCode');
  }

  private startResendCountdown(seconds: number): void {
    this.stopResendCountdown();
    this.resendIn = Math.max(0, Math.ceil(seconds));
    if (!this.resendIn) return;
    this.resendTimer = setInterval(() => {
      this.resendIn = Math.max(0, this.resendIn - 1);
      if (!this.resendIn) this.stopResendCountdown();
    }, 1000);
  }

  private stopResendCountdown(): void {
    if (this.resendTimer) clearInterval(this.resendTimer);
    this.resendTimer = null;
  }

  /** Focus once the step is shown (the field may not exist yet). */
  private focusField(id: string): void {
    if (typeof document === 'undefined') return;
    setTimeout(() => document.getElementById(id)?.focus());
  }

  /** The submit button stays active: a click on an incomplete form brings the person to the first field to fix. */
  private focusFirstInvalidField(): void {
    if (typeof document === 'undefined') return;
    setTimeout(() => {
      const field = document.querySelector<HTMLElement>('.su-form input.ng-invalid');
      field?.focus();
    });
  }

  private normalizedFormValue(): any {
    (['username', 'firstName', 'lastName', 'email'] as const).forEach(field => this.normalizeField(field));
    return this.signupForm.getRawValue();
  }

  private trimmedRequired(control: AbstractControl): ValidationErrors | null {
    return String(control.value ?? '').trim() ? null : { required: true };
  }

  private trimmedLength(min: number, max: number) {
    return (control: AbstractControl): ValidationErrors | null => {
      const length = String(control.value ?? '').trim().length;
      if (!length) return null;
      if (length < min) return { trimmedMinlength: { requiredLength: min, actualLength: length } };
      if (length > max) return { trimmedMaxlength: { requiredLength: max, actualLength: length } };
      return null;
    };
  }

  private trimmedMaxLength(max: number) {
    return (control: AbstractControl): ValidationErrors | null => {
      const length = String(control.value ?? '').trim().length;
      return length > max ? { trimmedMaxlength: { requiredLength: max, actualLength: length } } : null;
    };
  }

  private fieldLabel(controlName: string): string {
    const keys: Record<string, string> = {
      username: 'USERNAME',
      firstName: 'FIRST_NAME',
      lastName: 'LAST_NAME',
      email: 'EMAIL',
      password: 'PASSWORD',
      confirmPassword: 'CONFIRM_PASSWORD'
    };
    return this.translate.instant(keys[controlName] || controlName);
  }

  private loadSelectedPlan(planId: number): void {
    this.onboardingService.getPlans().subscribe({
      next: (plans) => {
        this.selectedPlan = plans.find(plan => plan.id === planId) ?? null;
        if (!this.selectedPlan) {
          this.planLoadError = 'REGISTER_PLAN_UNAVAILABLE';
        }
      },
      error: () => {
        this.planLoadError = 'REGISTER_PLAN_CHECK_ERROR';
      }
    });
  }
}
