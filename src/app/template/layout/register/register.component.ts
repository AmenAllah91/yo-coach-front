import { CommonModule } from '@angular/common';
import { PlanFeatureListComponent } from 'app/components/plan-feature-list/plan-feature-list.component';
import { Component, OnInit } from '@angular/core';
import { AbstractControl, FormBuilder, FormGroup, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { LanguageService } from '../../../service/language.service';
import {
  OnboardingResponse,
  RegistrationUser,
  SubscriptionPlanDto,
  planFeatureLines,
  planFeatureText
} from '../../../models/subscription-onboarding.model';
import { RegisterService } from '../../../service/register.service';
import { SubscriptionOnboardingService } from '../../../service/subscription-onboarding.service';
import { AuthService } from '../../../config/auth.service';
import { forgetReferralCode, normalizeReferralCode, rememberReferralCode, storedReferralCode } from '../../../service/referral-code';

/**
 * Refusal codes of the sign-up (CE, YoSales) with their text, read before the generic 409 / 429 handling.
 * TOO_MANY_SIGN_UPS: the sign-up limit per network (429).
 */
const REGISTER_ERROR_KEYS: Record<string, string> = {
  PLAN_ARCHIVED: 'CHECKOUT_PLAN_ARCHIVED',
  TOO_MANY_SIGN_UPS: 'PLEASE_TRY_AGAIN_LATER',
};

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [CommonModule,ReactiveFormsModule,TranslateModule,RouterLink,PlanFeatureListComponent],
  templateUrl: './register.component.html',
  styleUrl: './register.component.scss'
})
export class RegisterComponent implements OnInit {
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
  referralStatus: 'idle' | 'checking' | 'valid' | 'invalid' | 'unavailable' | 'unverified' = 'idle';
  referrerName = '';
  private referralCheckId = 0;
  showPassword = false;
  showConfirmPassword = false;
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
    private languageService: LanguageService
) {}

  ngOnInit(): void {
    this.translate.use(this.languageService.getCurrentLanguage());
    this.signupForm = this.fb.group({
      username: ['', [this.trimmedRequired, this.trimmedLength(3, 50)]],
      firstName: ['', [this.trimmedRequired, this.trimmedMaxLength(100)]],
      lastName: ['', [this.trimmedRequired, this.trimmedMaxLength(100)]],
      email: ['', [this.trimmedRequired, this.trimmedMaxLength(254), Validators.email]],
      password: ['', [Validators.required, Validators.minLength(12), Validators.maxLength(128)]],
      confirmPassword: ['', [Validators.required]]
    }, { validators: this.passwordMatchValidator });
    this.invitationToken = this.route.snapshot.queryParamMap.get('invitationToken');
    this.joinToken = this.route.snapshot.queryParamMap.get('joinToken');
    if (!this.isClientSignup) {
      this.prefillReferralCode();
    }
    const planId = Number(this.route.snapshot.queryParamMap.get('planId'));
    if (!this.isClientSignup && Number.isInteger(planId) && planId > 0) {
      this.planId = planId;
      this.loadSelectedPlan(planId);
    } else if (!this.isClientSignup) {
      // Clients sign up from their coach's invitation; anyone else is a coach and starts from a plan (trial included).
      void this.router.navigate(['/plans-landing'], { replaceUrl: true });
    }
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
    return this.featureLines.length > 0
      || planFeatureLines(this.selectedPlan, this.languageService.getCurrentLanguage()).length > 0;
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

  /** SUB-57: the features of the chosen plan, in the order defined in YoSales, in the language of the app. */
  get featureLines(): { text: string; lockedInTrial: boolean }[] {
    const lang = this.languageService.getCurrentLanguage();
    return (this.selectedPlan?.features ?? []).map((f) => ({
      text: planFeatureText(f, lang),
      lockedInTrial: f.includedInTrial === false
    }));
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

  onSubmit(): void {
    if (this.isSubmitting) return;

    this.usernameError = null;
    this.passwordError = null;
    this.generalError = null;
    const formValues = this.normalizedFormValue();

    if (this.signupForm.invalid) {
      this.signupForm.markAllAsTouched();
      this.focusFirstInvalidField();
      return;
    }

    const isCoachRegistration = !this.isClientSignup;
    if (isCoachRegistration && !this.planId) {
      void this.router.navigate(['/plans-landing']);
      return;
    }

    const user: RegistrationUser = {
      login: formValues.username,
      email: formValues.email,
      password: formValues.password,
      firstName: formValues.firstName,
      lastName: formValues.lastName,
      authorities: [isCoachRegistration ? 'ROLE_COACH' : 'ROLE_CLIENT']
    };

    this.isSubmitting = true;
    this.accountExists = false;
    const registration$: Observable<void | OnboardingResponse> = isCoachRegistration
      ? this.onboardingService.onboard({
        user,
        planId: this.planId!,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        ...this.referralPayload()
      })
      : this.registerService.registerUser(user);

    registration$.pipe(
      finalize(() => this.isSubmitting = false)
    ).subscribe({
      next: () => {
        const targetPath = this.isClientSignup
          ? this.invitationReturnPath()
          : (isCoachRegistration ? '/coach-onboarding' : '/');
        const redirectUri = new URL(targetPath, window.location.origin).toString();
        void this.authService.login(redirectUri, formValues.username).catch(error => {
          this.generalError = this.translate.instant('UNEXPECTED_ERROR_RETRY');
          console.error('Unable to start authentication after registration:', error);
        });
      },
      error: (error) => {
        const message = String(error?.error?.error || error?.error || error?.message || '');
        if (error?.error?.code === 'ACCOUNT_ALREADY_EXISTS') {
          // SUB-14: one trial per coach: point to the sign-in instead of a generic error.
          this.accountExists = true;
          this.signupForm.get('email')?.setErrors({ serverConflict: true });
          this.signupForm.get('email')?.markAsTouched();
          console.error('Registration error:', error);
          return;
        }
        // The code of CE / YoSales comes before the generic 409 / 429 text (a plan no longer offered is not an
        // existing account).
        const code = String(error?.error?.code ?? '');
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
    });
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
      ? `/invitation/${encodeURIComponent(this.invitationToken)}?accept=1`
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
