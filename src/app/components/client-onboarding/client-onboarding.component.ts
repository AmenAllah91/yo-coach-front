import { CommonModule } from '@angular/common';
import { Component, ElementRef, OnInit } from '@angular/core';
import { AbstractControl, FormBuilder, FormGroup, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { finalize } from 'rxjs/operators';
import { ClientOnboardingState, ClientOnboardingStep } from '../../models/client-onboarding.model';
import { QuestionBE } from '../forms/services/forms-api.service';
import { ClientOnboardingService } from '../../service/client-onboarding.service';
import { LanguageService } from '../../service/language.service';
import { APP_STORE_URL, PLAY_STORE_URL, mobilePlatform } from '../../config/app-store-links';
import { CLIENT_OBJECTIVES, clientObjectives } from '../../models/client-objective';
import { httpErrorKey } from '../../shared/models/http-error-message';

/** Remembered for the tab: the client chose to go on with the onboarding on the web. */
const CONTINUE_ON_WEB_KEY = 'clientOnboardingOnWeb';
/** Remembered for the tab: the welcome screen was passed. */
const WELCOME_SEEN_KEY = 'clientOnboardingWelcomeSeen';
const KG_TO_LBS = 2.2046226218;
/** Highest weight accepted by the server: 500 kg (about 1100 lb). */
const MAX_WEIGHT = { kg: 500, lbs: 1100 };

/** Same rules as the server: a real date, between 10 and 120 years ago. */
function birthDateValidator(control: AbstractControl): ValidationErrors | null {
  const value = String(control.value || '');
  if (!value) return null;
  const date = new Date(value + 'T00:00:00');
  if (isNaN(date.getTime())) return { birthDate: true };
  const now = new Date();
  let age = now.getFullYear() - date.getFullYear();
  if (now.getMonth() < date.getMonth() || (now.getMonth() === date.getMonth() && now.getDate() < date.getDate())) age--;
  return date > now || age < 10 || age > 120 ? { birthDate: true } : null;
}

function phoneValidator(control: AbstractControl): ValidationErrors | null {
  const value = String(control.value || '').trim();
  if (!value) return null;
  const digits = value.replace(/\D/g, '').length;
  return /^\+?[0-9 ().-]{6,25}$/.test(value) && digits >= 6 && digits <= 15 ? null : { phone: true };
}

@Component({ selector: 'app-client-onboarding', standalone: true, imports: [CommonModule, ReactiveFormsModule, TranslateModule], templateUrl: './client-onboarding.component.html', styleUrl: './client-onboarding.component.scss' })
export class ClientOnboardingComponent implements OnInit {
  state?: ClientOnboardingState;
  loading = true; saving = false; loadError = false; submitError = '';
  /** « Continuer » was pressed with something missing: every missing field shows its message. */
  submitted = false;
  /**
   * Unit of the weights typed on the profile step, which comes before the units step: preselected from the current
   * unit, sent in kg (the server's unit). Choosing lb here also preselects lb on the units step.
   */
  weightEntryUnit: 'kg' | 'lbs' = 'kg';
  step: ClientOnboardingStep = 'language';
  readonly languageForm: FormGroup;
  readonly profileForm: FormGroup;
  readonly objectives = CLIENT_OBJECTIVES;
  /** First screen: welcome, then the app offer, then the steps. */
  welcome = false;
  readonly unitsForm: FormGroup;
  formAnswers: Record<string, any> = {};
  /**
   * The app is offered first: before the first step ('start'), and again once the web onboarding is done ('done').
   * The onboarding resumes at the same step in the app, signed in with the same account.
   */
  appOffer: 'start' | 'done' | null = null;
  readonly appStoreUrl = APP_STORE_URL;
  readonly playStoreUrl = PLAY_STORE_URL;
  readonly platform = mobilePlatform();

  /** A weight given must be between 1 and the highest weight, in the unit chosen next to the fields. */
  private readonly weightRange = (control: AbstractControl): ValidationErrors | null => {
    if (control.value === null || control.value === undefined || control.value === '') return null;
    const value = Number(control.value);
    return value >= 1 && value <= MAX_WEIGHT[this.weightEntryUnit] ? null : { weight: true };
  };

  constructor(private fb: FormBuilder, private onboarding: ClientOnboardingService, private languages: LanguageService, private router: Router, private host: ElementRef<HTMLElement>) {
    this.languageForm = fb.group({ language: [languages.languageCodeToName(languages.getCurrentLanguage()), Validators.required] });
    this.profileForm = fb.group({
      birthDate: ['', [Validators.required, birthDateValidator]],
      gender: ['', Validators.required],
      // 2026-11-23: the phone and the goal weight are optional (a value given is still checked).
      phoneNumber: ['', [phoneValidator]],
      currentWeight: [null, [Validators.required, this.weightRange]],
      goalWeight: [null, [this.weightRange]],
      // Several goals since 2026-12-24 (mainObjectives); the server keeps the first in mainObjective for older apps.
      mainObjectives: [[] as string[], Validators.required],
    });
    const locale = String(navigator.language || '').toUpperCase();
    const imperial = locale.endsWith('-US');
    const miles = imperial || locale.endsWith('-GB');
    // 2027-01-02: « Distance » no longer asked (read nowhere); the server still needs it: km, or miles for the US / UK.
    this.unitsForm = fb.group({ weightUnit: [imperial ? 'lbs' : 'kg', Validators.required], distanceUnit: [miles ? 'miles' : 'km', Validators.required], measurementUnit: [imperial ? 'in' : 'cm', Validators.required] });
    this.weightEntryUnit = imperial ? 'lbs' : 'kg';
  }

  ngOnInit(): void { this.load(); }
  get steps(): ClientOnboardingStep[] {
    if (this.state?.profileUpdate) return ['profile'];
    return this.state?.signupFormId ? ['language','profile','units','form'] : ['language','profile','units'];
  }
  get index(): number { return Math.max(0, this.steps.indexOf(this.step)); }
  get progress(): number { return ((this.index + 1) / this.steps.length) * 100; }
  /** Photos are not asked at signup (2026-12-03): a photo question of the form is left out. */
  get questions(): QuestionBE[] { return [...(this.state?.signupFormQuestions || [])].filter(q => q.type !== 'PHOTO').sort((a,b) => a.order - b.order); }
  get currentForm(): FormGroup | null { return this.step === 'language' ? this.languageForm : this.step === 'profile' ? this.profileForm : this.step === 'units' ? this.unitsForm : null; }

  load(force = false): void {
    this.loading = true; this.loadError = false;
    this.onboarding.load(force).pipe(finalize(() => this.loading = false)).subscribe({ next: state => this.apply(state), error: () => this.loadError = true });
  }
  selectUnit(field: string, value: string): void { this.unitsForm.get(field)?.setValue(value); }
  /** Adds or removes a goal: the client can choose several. */
  toggleObjective(code: string): void {
    const control = this.profileForm.get('mainObjectives');
    const goals: string[] = control?.value || [];
    control?.setValue(goals.includes(code) ? goals.filter(g => g !== code) : [...goals, code]);
    control?.markAsTouched();
  }

  hasObjective(code: string): boolean { return (this.profileForm.value.mainObjectives || []).includes(code); }

  selectProfile(field: string, value: string): void { this.profileForm.get(field)?.setValue(value); this.profileForm.get(field)?.markAsTouched(); }
  /** A missing field shows its message once « Continuer » was pressed; a wrong value as soon as the field is left. */
  invalid(field: string): boolean {
    const control = this.profileForm.get(field);
    if (!control?.invalid) return false;
    return this.submitted || (control.touched && !control.hasError('required'));
  }
  /** kg or lb next to the weight fields; the units step is preselected the same way (until it is done). */
  setWeightEntryUnit(unit: 'kg' | 'lbs'): void {
    this.weightEntryUnit = unit;
    if (!this.state?.completedSteps?.includes('units')) this.unitsForm.patchValue({ weightUnit: unit });
    this.profileForm.get('currentWeight')?.updateValueAndValidity();
    this.profileForm.get('goalWeight')?.updateValueAndValidity();
  }
  get weightUnitLabel(): string { return this.weightEntryUnit === 'lbs' ? 'lb' : 'kg'; }
  weightExample(goal = false): string { return this.weightEntryUnit === 'lbs' ? (goal ? '145' : '160') : (goal ? '65' : '72'); }
  get maxWeight(): number { return MAX_WEIGHT[this.weightEntryUnit]; }
  get maxBirthDate(): string { const d = new Date(); d.setFullYear(d.getFullYear() - 10); return d.toISOString().slice(0, 10); }
  setAnswer(question: QuestionBE, value: any): void { this.formAnswers[question.id] = value; }
  /** A choice with several answers: a tap ticks or unticks (none ticked: no answer). */
  toggleChoice(question: QuestionBE, optionId: string): void {
    const ticked: string[] = Array.isArray(this.answer(question)) ? this.answer(question) : [];
    const next = ticked.includes(optionId) ? ticked.filter(id => id !== optionId) : [...ticked, optionId];
    this.formAnswers[question.id] = next.length ? next : undefined;
  }
  isChosen(question: QuestionBE, optionId: string): boolean {
    const value = this.answer(question);
    return Array.isArray(value) ? value.includes(optionId) : value === optionId;
  }
  answer(question: QuestionBE): any { return this.formAnswers[question.id]; }
  stars(question: QuestionBE): number[] { return Array.from({length: Number((question as any).maxStars || 5)}, (_, i) => i + 1); }
  formValid(): boolean { return this.questions.every(q => !this.unanswered(q)); }
  /** A required question without an answer, shown once « Continuer » was pressed. */
  missingAnswer(q: QuestionBE): boolean { return this.submitted && this.unanswered(q); }
  private unanswered(q: QuestionBE): boolean { const value = this.answer(q); return !!q.required && (value === undefined || value === null || value === ''); }

  /** Never greyed for a missing field: the first one is shown, outlined in red with its message, and nothing is sent. */
  continue(): void {
    if (this.saving) return;
    this.submitError = ''; this.currentForm?.markAllAsTouched();
    if (this.currentForm ? this.currentForm.invalid : !this.formValid()) { this.submitted = true; this.showFirstMissing(); return; }
    let payload: any = this.currentForm?.getRawValue() || { answers: this.questions.filter(q => this.answer(q) !== undefined).map(q => this.toAnswer(q, this.answer(q))) };
    if (this.step === 'profile') payload = { ...payload, currentWeight: this.toKg(payload.currentWeight), goalWeight: this.toKg(payload.goalWeight), mainObjective: (payload.mainObjectives || [])[0] };
    const savingStep = this.step as Exclude<ClientOnboardingStep, 'completed'>;
    // « Retour » then « Continuer »: a step already done is corrected (2026-12-25); the server keeps the step reached.
    const reachedIndex = this.state ? this.steps.indexOf(this.state.currentStep) : -1;
    const correction = reachedIndex > this.index;
    const nextStep = this.steps[this.index + 1];
    this.saving = true;
    this.onboarding.saveStep(savingStep, payload).pipe(finalize(() => this.saving = false)).subscribe({ next: state => {
      if (savingStep === 'language') this.languages.setLanguage(this.languages.languageNameToCode(payload.language));
      if (state.completed && this.state?.profileUpdate) { this.goToDashboard(); return; }
      if (state.completed) { this.appOffer = 'done'; window.scrollTo({top: 0, behavior: 'smooth'}); return; }
      if (correction && nextStep && state.currentStep !== savingStep) {
        // The next step as the client left it (what was typed there and not saved yet is kept).
        this.state = state; this.step = nextStep; this.submitted = false;
        window.scrollTo({top: 0, behavior: 'smooth'});
        return;
      }
      this.apply(state); window.scrollTo({top: 0, behavior: 'smooth'});
    }, error: error => {
      // The steps moved on elsewhere (in the app, another tab): resume at the right step.
      if (Number(error?.status) === 409) { this.load(true); return; }
      this.submitError = httpErrorKey(error, 'ONBOARDING_SAVE_ERROR');
    } });
  }
  back(): void { if (this.index > 0 && !this.saving) { this.step = this.steps[this.index - 1]; this.submitted = false; this.submitError = ''; } }
  startOnboarding(): void {
    try { sessionStorage.setItem(WELCOME_SEEN_KEY, '1'); } catch {}
    this.welcome = false;
    window.scrollTo({top: 0, behavior: 'smooth'});
  }
  continueOnWeb(): void {
    try { sessionStorage.setItem(CONTINUE_ON_WEB_KEY, '1'); } catch {}
    this.appOffer = null;
  }
  goToDashboard(): void { this.router.navigate(['/client-dashboard']); }
  private showFirstMissing(): void {
    setTimeout(() => {
      const field = this.host.nativeElement.querySelector<HTMLElement>('.has-error');
      if (!field) return;
      field.scrollIntoView({ behavior: 'smooth', block: 'center' });
      field.querySelector<HTMLElement>('input, button')?.focus({ preventScroll: true });
    });
  }
  /** The weights are kept in kg by the server. */
  private toKg(value: unknown): number | null {
    if (value === null || value === undefined || value === '') return null;
    const weight = Number(value);
    return this.weightEntryUnit === 'lbs' ? Math.round(weight / KG_TO_LBS * 100) / 100 : weight;
  }
  private fromKg(value: number | null | undefined): number | null {
    if (value === null || value === undefined) return null;
    return this.weightEntryUnit === 'lbs' ? Math.round(value * KG_TO_LBS * 10) / 10 : value;
  }
  private toAnswer(q: QuestionBE, value: any): any {
    const answer: any = { questionId: q.id, type: q.type };
    if (q.type === 'MULTIPLE_CHOICE' && Array.isArray(value)) { answer.selectedOptionIds = value; answer.selectedOptionId = value[0] ?? null; }
    else if (q.type === 'MULTIPLE_CHOICE') answer.selectedOptionId = value;
    else if (q.type === 'STAR_RATING') answer.rating = value;
    else if (q.type === 'YES_NO') answer.yes = value;
    else if (q.type === 'DATE') answer.date = value;
    else answer.text = value;
    return answer;
  }
  private apply(state: ClientOnboardingState): void {
    if (state.completed) { this.router.navigate(['/client-dashboard']); return; }
    this.state = state; this.step = state.currentStep; this.submitted = false;
    let onWeb = false, welcomeSeen = false;
    try { onWeb = sessionStorage.getItem(CONTINUE_ON_WEB_KEY) === '1'; welcomeSeen = sessionStorage.getItem(WELCOME_SEEN_KEY) === '1'; } catch {}
    const firstVisit = !state.completedSteps?.length && !state.profileUpdate;
    if ((firstVisit || state.profileUpdate) && !welcomeSeen) this.welcome = true;
    if (firstVisit && !onWeb) this.appOffer = 'start';
    this.languageForm.patchValue({language: state.language || 'English'});
    if (state.completedSteps?.includes('units')) {
      this.unitsForm.patchValue({weightUnit: state.weightUnit || 'kg', distanceUnit: state.distanceUnit || 'km', measurementUnit: state.measurementUnit || 'cm'});
    }
    this.weightEntryUnit = this.unitsForm.value.weightUnit === 'lbs' ? 'lbs' : 'kg';
    this.profileForm.patchValue({
      birthDate: state.birthDate || '', gender: state.gender || '', phoneNumber: state.phoneNumber || '',
      currentWeight: this.fromKg(state.currentWeight), goalWeight: this.fromKg(state.goalWeight),
      mainObjectives: clientObjectives(state),
    });
  }
}
