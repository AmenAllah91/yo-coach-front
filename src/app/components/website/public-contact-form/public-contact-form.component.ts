import { CommonModule } from '@angular/common';
import { Component, inject, Input, OnChanges, OnDestroy, OnInit, SimpleChanges } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute } from '@angular/router';
import { FeatherModule } from 'angular-feather';
import { CoachContactForm, ContactFormService, ContactQuestion, scaleMarks } from 'app/service/contact-form.service';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { LanguageService } from 'app/service/language.service';
import { loadMetaPixel, trackMetaPixelEvent } from '../models/meta-pixel';
import { PageLanguage, pageDirection, pageLanguage, pageTranslateProviders, usePageLanguage } from '../models/page-language';

export const CONTACT_LIMITS = { fullName: 100, email: 254, phone: 30, message: 2000, shortText: 200 };
/** Same rule as the server: digits, spaces, ( ) . - and a leading +. */
const PHONE_PATTERN = /^\+?[0-9 ().-]{6,30}$/;
const NUMBER_PATTERN = /^-?\d+([.,]\d+)?$/;
/** A choice question, a yes/no or a mark moves to the next question by itself, after this pause (one question at a time). */
const AUTO_NEXT_MS = 350;


/**
 * Public page of a coach's contact form: name, e-mail, phone if the coach asks it, then the coach's questions.
 * Everything on one page, or (layout STEPS) a welcome page then one question at a time.
 * With `preview`, the same component renders a draft handed by the coach's editor instead of fetching by slug:
 * the editor's live preview is the real page, not a copy of it. `interactive` lets the coach go through it
 * (nothing is sent); `focusQuestionId` shows the question the coach is editing.
 * Its labels are in the form's language (chosen by the coach), through a TranslateService of its own: the preview
 * changes language without changing the coach's app.
 */
@Component({
  selector: 'app-public-contact-form',
  standalone: true,
  imports: [CommonModule, FormsModule, FeatherModule, TranslateModule],
  providers: [pageTranslateProviders()],
  templateUrl: './public-contact-form.component.html',
  styleUrls: ['./public-contact-form.component.scss'],
})
export class PublicContactFormComponent implements OnInit, OnChanges, OnDestroy {
  readonly limits = CONTACT_LIMITS;

  /** Preview mode: renders `previewForm`, inside the coach's editor. */
  @Input() preview = false;
  @Input() previewForm: CoachContactForm | null = null;
  /** Preview only: the coach can click through the page (nothing is sent). */
  @Input() interactive = false;
  /** Preview only: the question the coach is editing, shown in place of the welcome page. */
  @Input() focusQuestionId: string | null = null;

  form: CoachContactForm | null = null;
  loading = true;
  submitting = false;
  submitted = false;
  error = '';

  lead = { fullName: '', email: '', phone: '', termsAccepted: false, website: '' };
  /** Answers by question id: text for one value, a list for several choices. */
  answers: Record<string, string | string[]> = {};
  touched = { fullName: false, email: false, phone: false, terms: false };
  touchedQuestions = new Set<string>();

  /** One question at a time: 0 is the welcome page, 1 name and e-mail, then one question each. */
  step = 0;
  private autoNextTimer?: ReturnType<typeof setTimeout>;

  /** The app's service (the coach's language, or the visitor's): its copy of the language files is reused. */
  private readonly appTranslate = inject(TranslateService, { skipSelf: true });
  private readonly documentLang = document.documentElement.lang;

  constructor(
    private route: ActivatedRoute,
    private contactFormService: ContactFormService,
    private translate: TranslateService,
    private languageService: LanguageService,
    private title: Title,
  ) {
    // Until the form is known (or when it is not found): the visitor's language.
    usePageLanguage(this.translate, this.appTranslate, pageLanguage(this.languageService.getCurrentLanguage()));
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (this.preview && changes['previewForm']) {
      const before = this.form;
      this.form = this.previewForm;
      this.loading = false;
      this.showInFormLanguage();
      if (before?.layout !== this.form?.layout) this.step = 0;
      this.clampStep();
    }
    if (this.preview && (changes['focusQuestionId'] || changes['previewForm'])) this.showFocusedQuestion();
  }

  ngOnInit(): void {
    if (this.preview) {
      this.form = this.previewForm;
      this.loading = false;
      this.showInFormLanguage();
      this.showFocusedQuestion();
      return;
    }
    const slug = this.route.snapshot.paramMap.get('slug') || '';
    this.contactFormService.getPublic(slug).subscribe({
      next: (form) => {
        this.form = form;
        this.loading = false;
        this.showInFormLanguage();
        this.title.setTitle(`${form.coachName} · YoCoach`);
        loadMetaPixel(form.metaPixelId);
      },
      error: () => {
        this.error = this.translate.instant('CONTACT_FORM_NOT_AVAILABLE');
        this.loading = false;
      },
    });
  }

  ngOnDestroy(): void {
    clearTimeout(this.autoNextTimer);
    if (!this.preview) document.documentElement.lang = this.documentLang;
  }

  /** Language of the form, also for the terms link: the visitor reads them in the language they are asked to accept. */
  get language(): PageLanguage {
    return pageLanguage(this.form?.language);
  }

  get direction(): 'rtl' | 'ltr' {
    return pageDirection(this.language);
  }

  private showInFormLanguage(): void {
    if (!this.form) return;
    const language = pageLanguage(this.form.language);
    usePageLanguage(this.translate, this.appTranslate, language);
    if (!this.preview) document.documentElement.lang = language;
  }

  /** Quoted so a URL containing parentheses keeps the CSS rule valid. */
  get coverStyle(): string {
    const url = this.form?.coverImage;
    return url ? `url("${url.replace(/"/g, '%22')}")` : '';
  }

  get coachInitials(): string {
    return (this.form?.coachName || '?').trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join('').toUpperCase();
  }

  // ----- Look chosen by the coach -----

  /** Buttons and links in the coach's color; a light color gets dark text on its buttons. */
  get accent(): string | null {
    const valid = (color?: string | null) => (color && /^#[0-9a-fA-F]{6}$/.test(color) ? color : null);
    // The form's own color, else the coach's Branding color, else YoCoach's look.
    return valid(this.form?.accentColor) ?? valid(this.form?.brandColor);
  }

  /** The Branding logo replaces the initials, unless it does not load. */
  logoFailed = false;

  get logo(): string | null {
    return this.logoFailed ? null : this.form?.brandLogo || null;
  }

  get accentText(): string {
    const color = this.accent;
    if (!color) return '';
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45 ? '#111827' : '#ffffff';
  }

  /** Light or dark only: an old « AUTO » form shows light. */
  get colorScheme(): string | null {
    return this.form?.theme === 'DARK' ? 'dark' : 'light';
  }

  /** Look of the page chosen by the coach; an old form (or server) is classic. */
  get pageStyle(): string {
    const style = this.form?.style;
    return style === 'SPLIT' || style === 'IMMERSIVE' || style === 'MINIMAL' ? style : 'CLASSIC';
  }

  /**
   * Classic: the cover only opens the form (welcome page with one question at a time). Side photo and full photo
   * keep it on every step, it frames the page. Minimal has none.
   */
  get showCover(): boolean {
    if (this.pageStyle === 'MINIMAL') return false;
    if (this.pageStyle !== 'CLASSIC') return true;
    return !this.steps || this.step === 0 || this.submitted;
  }

  get showAvatar(): boolean {
    return !this.steps || this.step === 0 || this.submitted;
  }

  get steps(): boolean {
    return this.form?.layout === 'STEPS';
  }

  // ----- Questions -----

  /** A form from a server without questions: one required message, as before. */
  get questions(): ContactQuestion[] {
    if (this.form?.questions) return this.form.questions;
    return [{ id: 'message', type: 'LONG_TEXT', label: '', options: [], required: true, highlight: false, role: 'MESSAGE' }];
  }

  /** The legacy message has no label of its own: « Message », in the page's language. */
  labelOf(question: ContactQuestion): string {
    return question.label?.trim() || (question.role === 'MESSAGE' ? this.translate.instant('MESSAGE') : '');
  }

  trackQuestion = (_: number, question: ContactQuestion) => question.id;

  text(question: ContactQuestion): string {
    const value = this.answers[question.id];
    return typeof value === 'string' ? value : '';
  }

  setText(question: ContactQuestion, value: string): void {
    this.answers[question.id] = value;
  }

  marksOf(question: ContactQuestion): number[] {
    return scaleMarks(question);
  }

  /** Stars up to the one chosen are filled. */
  starsLit(question: ContactQuestion, mark: number): boolean {
    const chosen = Number(this.answers[question.id]);
    return !Number.isNaN(chosen) && mark <= chosen;
  }

  isChosen(question: ContactQuestion, value: string): boolean {
    const answer = this.answers[question.id];
    return Array.isArray(answer) ? answer.includes(value) : answer === value;
  }

  choose(question: ContactQuestion, value: string): void {
    if (question.type === 'MULTI_CHOICE') {
      const current = Array.isArray(this.answers[question.id]) ? (this.answers[question.id] as string[]) : [];
      this.answers[question.id] = current.includes(value) ? current.filter((item) => item !== value) : [...current, value];
      this.touchedQuestions.add(question.id);
      return;
    }
    this.answers[question.id] = value;
    this.touchedQuestions.add(question.id);
    // One question at a time: a single answer moves on by itself (not on the last screen, which sends).
    if (this.steps && !this.isLastStep && this.stepQuestions.length === 1 && this.stepQuestions[0].id === question.id) {
      clearTimeout(this.autoNextTimer);
      this.autoNextTimer = setTimeout(() => this.next(), AUTO_NEXT_MS);
    }
  }

  private values(question: ContactQuestion): string[] {
    const answer = this.answers[question.id];
    const list = Array.isArray(answer) ? answer : answer == null ? [] : [answer];
    return list.map((value) => value.trim()).filter((value) => value.length > 0);
  }

  questionError(question: ContactQuestion): string {
    const values = this.values(question);
    if (!values.length) return question.required ? 'CF_ERROR_REQUIRED' : '';
    const value = values[0];
    switch (question.type) {
      case 'NUMBER': return NUMBER_PATTERN.test(value.replace(/\s/g, '')) ? '' : 'CF_ERROR_NUMBER';
      case 'SHORT_TEXT': return value.length > this.limits.shortText ? 'CF_ERROR_TOO_LONG' : '';
      case 'LONG_TEXT': return value.length > this.limits.message ? 'CONTACT_ERROR_MESSAGE_LENGTH' : '';
      default: return '';
    }
  }

  shownError(question: ContactQuestion): string {
    return this.touchedQuestions.has(question.id) ? this.questionError(question) : '';
  }

  // ----- Name, e-mail, phone, terms -----

  private get trimmedName(): string { return this.lead.fullName.trim(); }
  private get trimmedEmail(): string { return this.lead.email.trim(); }
  private get trimmedPhone(): string { return this.lead.phone.trim(); }

  /** The coach chooses whether the form asks for a phone number, and whether it is required. */
  get phoneShown(): boolean { return !!this.form?.phoneShown; }
  get phoneRequired(): boolean { return this.phoneShown && !!this.form?.phoneRequired; }

  get fullNameError(): string {
    if (!this.trimmedName) return 'CONTACT_ERROR_NAME_REQUIRED';
    if (this.trimmedName.length > this.limits.fullName) return 'CONTACT_ERROR_NAME_LENGTH';
    return '';
  }

  get emailError(): string {
    if (!this.trimmedEmail) return 'CONTACT_ERROR_EMAIL_REQUIRED';
    if (this.trimmedEmail.length > this.limits.email) return 'CONTACT_ERROR_EMAIL_LENGTH';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.trimmedEmail)) return 'CONTACT_ERROR_EMAIL_INVALID';
    return '';
  }

  get phoneError(): string {
    if (!this.phoneShown) return '';
    if (!this.trimmedPhone) return this.phoneRequired ? 'CONTACT_ERROR_PHONE_REQUIRED' : '';
    if (!PHONE_PATTERN.test(this.trimmedPhone)) return 'CONTACT_ERROR_PHONE_INVALID';
    return '';
  }

  get termsError(): string {
    return this.lead.termsAccepted ? '' : 'CONTACT_ERROR_TERMS';
  }

  private get contactOk(): boolean {
    return !this.fullNameError && !this.emailError && !this.phoneError;
  }

  get canSubmit(): boolean {
    return this.contactOk && this.questions.every((question) => !this.questionError(question))
      && !this.termsError && !this.submitting && !this.submitted;
  }

  // ----- Page by page -----

  /** The questions, page by page: a question with a page title opens a new page (the first always does). */
  get pages(): ContactQuestion[][] {
    return pagesOf(this.questions);
  }

  /** Screens after the welcome page: name and e-mail, then one per page of questions. */
  get stepCount(): number {
    return 1 + this.pages.length;
  }

  get stepQuestions(): ContactQuestion[] {
    return this.step >= 2 ? this.pages[this.step - 2] ?? [] : [];
  }

  get stepTitle(): string {
    return this.stepQuestions[0]?.pageTitle?.trim() || '';
  }

  get isLastStep(): boolean {
    return this.step >= this.stepCount;
  }

  get progress(): number {
    return Math.round((Math.max(this.step, 1) / this.stepCount) * 100);
  }

  /** « About 2 minutes » on the welcome page. */
  get minutes(): number {
    return Math.max(1, Math.round(this.questions.length * 0.2 + 0.5));
  }

  start(): void {
    this.step = 1;
    this.focusSoon();
  }

  back(): void {
    clearTimeout(this.autoNextTimer);
    if (this.step > 0) this.step--;
  }

  next(): void {
    clearTimeout(this.autoNextTimer);
    if (this.step === 1) {
      if (!this.contactOk) {
        this.touched = { ...this.touched, fullName: true, email: true, phone: true };
        return;
      }
    } else if (this.stepQuestions.length) {
      this.stepQuestions.forEach((question) => this.touchedQuestions.add(question.id));
      if (this.stepQuestions.some((question) => !!this.questionError(question))) return;
    }
    if (!this.isLastStep) {
      this.step++;
      this.focusSoon();
    }
  }

  /** Enter goes to the next question (not in a long text, where it makes a new line). */
  onEnter(event: Event): void {
    if (!this.steps || (event.target as HTMLElement)?.tagName === 'TEXTAREA') return;
    event.preventDefault();
    if (this.isLastStep) this.submit();
    else this.next();
  }

  private focusSoon(): void {
    if (this.preview && !this.interactive) return;
    setTimeout(() => {
      const field = document.querySelector<HTMLElement>('.cf-step input:not([type=checkbox]):not([tabindex="-1"]), .cf-step textarea');
      field?.focus({ preventScroll: true });
    }, 60);
  }

  private clampStep(): void {
    if (this.step > this.stepCount) this.step = this.stepCount;
  }

  /** The editor shows the question being edited; with none, the welcome page. */
  private showFocusedQuestion(): void {
    if (!this.steps) return;
    const index = this.focusQuestionId
      ? this.pages.findIndex((page) => page.some((question) => question.id === this.focusQuestionId)) : -1;
    if (index >= 0) this.step = index + 2;
    else if (!this.interactive) this.step = 0;
  }

  // ----- Sending -----

  submit(): void {
    if (!this.form || this.submitting || this.submitted) return;
    if (!this.canSubmit) {
      // Show every problem at once instead of a disabled button that does not say why.
      this.touched = { fullName: true, email: true, phone: true, terms: true };
      this.questions.forEach((question) => this.touchedQuestions.add(question.id));
      if (this.steps) this.goToFirstProblem();
      return;
    }
    if (this.preview) {
      // The coach tries the page: nothing is sent.
      this.submitted = true;
      return;
    }
    this.submitting = true;
    this.error = '';
    const answers = this.questions
      .map((question) => ({ questionId: question.id, values: this.values(question) }))
      .filter((answer) => answer.values.length > 0);
    const message = this.questions.find((question) => question.role === 'MESSAGE');
    const messageText = message ? this.values(message)[0] : undefined;
    this.contactFormService.submitLead(this.form.slug, {
      fullName: this.trimmedName,
      email: this.trimmedEmail,
      // Also on its own, for a server that does not know the questions yet.
      ...(messageText ? { message: messageText } : {}),
      answers,
      ...(this.phoneShown && this.trimmedPhone ? { phone: this.trimmedPhone } : {}),
      termsAccepted: this.lead.termsAccepted,
      website: this.lead.website,
    }).subscribe({
      next: () => {
        this.submitting = false;
        this.submitted = true;
        trackMetaPixelEvent('Lead');
      },
      error: (err) => {
        this.error = err?.status === 429 ? 'CONTACT_ERROR_TOO_MANY' : 'CONTACT_ERROR_SEND';
        this.submitting = false;
      },
    });
  }

  /** Back to the first screen with something to fix (terms are on the last one). */
  private goToFirstProblem(): void {
    if (!this.contactOk) { this.step = 1; return; }
    const index = this.pages.findIndex((page) => page.some((question) => !!this.questionError(question)));
    this.step = index >= 0 ? index + 2 : this.stepCount;
  }

  /** The coach tries again from the start, in the editor. */
  restartPreview(): void {
    this.submitted = false;
    this.step = 0;
    this.answers = {};
    this.lead = { fullName: '', email: '', phone: '', termsAccepted: false, website: '' };
    this.touched = { fullName: false, email: false, phone: false, terms: false };
    this.touchedQuestions.clear();
  }
}

/**
 * The questions cut into pages: a question with a page title (even empty) opens a new page, the first always does.
 * A form saved before pages existed (no page title at all) showed one question per page: it still does.
 */
export function pagesOf(questions: ContactQuestion[]): ContactQuestion[][] {
  const anyPage = questions.some((question) => question.pageTitle != null);
  const pages: ContactQuestion[][] = [];
  questions.forEach((question, index) => {
    if (index === 0 || !anyPage || question.pageTitle != null) pages.push([question]);
    else pages[pages.length - 1].push(question);
  });
  return pages;
}
