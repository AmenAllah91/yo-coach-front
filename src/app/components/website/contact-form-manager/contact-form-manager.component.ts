import { Subscription, firstValueFrom } from 'rxjs';
import { AssistantSignalService } from '../../../service/assistant-signal.service';
import { CommonModule } from '@angular/common';
import { Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { FeatureSwitchService } from 'app/service/feature-switch.service';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { FeatherModule } from 'angular-feather';
import {
  CoachContactForm,
  CoachContactFormPayload,
  CONTACT_PICKER_TYPES,
  ContactFormAssistantDraft,
  ContactFormService,
  ContactFormTemplate,
  ContactFormTemplates,
  ContactFormTheme,
  ContactFormStyle,
  CONTACT_FORM_STYLES,
  ContactQuestion,
  ContactQuestionType,
  hasChoices,
} from 'app/service/contact-form.service';
import { CoachWebsiteLeadSummary, WebsiteService } from 'app/service/website.service';
import { DocumentService } from 'app/service/document.service';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { PublicContactFormComponent, pagesOf } from '../public-contact-form/public-contact-form.component';
import { PAGE_LANGUAGES, PAGE_LANGUAGE_NAMES, PageLanguage, pageLanguage } from '../models/page-language';
import { WEBSITE_PHOTO_PICK_LIMIT, WEBSITE_PHOTO_SEND_LIMIT, shrinkWebsitePhoto } from '@shared/website-photo';
import { goBackInApp } from '../../../service/back-navigation.service';
import { FenkoAskButtonComponent } from '../../yomate/fenko-ask-button.component';

export const CONTACT_MESSAGE_MAX = 500;

export type PhoneMode = 'off' | 'optional' | 'required';

export const CONTACT_INTRO_MAX = 300;
export const MAX_QUESTIONS = 30;
export const MAX_HIGHLIGHTS = 3;

/** An icon for each kind of question, the same in the editor and in Contacts. */
export const QUESTION_TYPE_ICONS: Record<ContactQuestionType, string> = {
  SHORT_TEXT: 'type', LONG_TEXT: 'align-left', NUMBER: 'hash', SINGLE_CHOICE: 'disc',
  MULTI_CHOICE: 'check-square', YES_NO: 'thumbs-up', SCALE: 'bar-chart-2',
};

/** The coach's color: a few ready ones, or any with the color picker. */
export const ACCENT_SWATCHES = ['#18ABE9', '#2563EB', '#7C3AED', '#DB2777', '#DC2626', '#EA580C', '#16A34A', '#111827'];

function cloneQuestions(questions: ContactQuestion[] | undefined | null): ContactQuestion[] {
  return (questions || []).map((question) => ({ ...question, help: question.help || '', options: [...(question.options || [])] }));
}

/** What is saved of a question: the same tidying as the server, to tell whether something changed. */
function questionsKey(questions: ContactQuestion[]): string {
  return JSON.stringify(questions.map((question) => [
    question.id, question.type, question.label.trim(), (question.help || '').trim(),
    hasChoices(question.type) ? question.options.map((option) => option.trim()).filter(Boolean) : [],
    !!question.required, !!question.highlight, question.role || null,
    question.type === 'SCALE' && question.scaleMax === 5 ? 5 : null,
    question.pageTitle == null ? null : question.pageTitle.trim(),
  ]));
}

/** Page by page, the first question always opens a page (the one after name and e-mail). */
function firstOpensPage(questions: ContactQuestion[], layout: string | undefined): void {
  if (layout === 'STEPS' && questions.length && questions[0].pageTitle == null) questions[0].pageTitle = '';
}

/** One page of questions in the editor: where it starts in the list, and its questions. */
export interface EditorPage {
  start: number;
  questions: ContactQuestion[];
}

function newQuestionId(): string {
  return 'q' + Math.random().toString(36).slice(2, 12);
}

/**
 * The coach's contact form: its public link, its look and the leads it brought.
 * The live preview is the public page component itself, fed with the draft.
 */
@Component({
  selector: 'app-contact-form-manager',
  standalone: true,
  imports: [CommonModule, FormsModule, FeatherModule, RouterModule, TranslateModule, PublicContactFormComponent, FenkoAskButtonComponent],
  templateUrl: './contact-form-manager.component.html',
  styleUrls: ['./contact-form-manager.component.scss'],
})
export class ContactFormManagerComponent implements OnInit, OnDestroy {
  @ViewChild('coverInput') coverInput?: ElementRef<HTMLInputElement>;

  readonly messageMax = CONTACT_MESSAGE_MAX;
  readonly pageLanguages = PAGE_LANGUAGES;
  readonly pageLanguageNames = PAGE_LANGUAGE_NAMES;
  readonly introMax = CONTACT_INTRO_MAX;
  readonly maxQuestions = MAX_QUESTIONS;
  readonly maxHighlights = MAX_HIGHLIGHTS;
  readonly questionTypes = CONTACT_PICKER_TYPES;
  readonly typeIcons = QUESTION_TYPE_ICONS;
  readonly swatches = ACCENT_SWATCHES;
  private readonly switches = inject(FeatureSwitchService);

  /** The coach's Branding color: what « no color of its own » shows. */
  get brandColor(): string | null {
    const color = this.form?.brandColor;
    return color && /^#[0-9a-fA-F]{6}$/.test(color) ? color : null;
  }

  /** Dark text on a light Branding color. */
  get brandText(): string {
    const color = this.brandColor;
    if (!color) return '#fff';
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45 ? '#111827' : '#fff';
  }

  get brandingOn(): boolean {
    return this.switches.isOn('feature.branding');
  }
  readonly hasChoices = hasChoices;
  readonly themes: { value: ContactFormTheme; label: string }[] = [
    { value: 'LIGHT', label: 'CF_THEME_LIGHT' },
    { value: 'DARK', label: 'CF_THEME_DARK' },
  ];
  readonly styles = CONTACT_FORM_STYLES;
  readonly phoneModes: { value: PhoneMode; label: string }[] = [
    { value: 'off', label: 'CONTACT_PHONE_OFF' },
    { value: 'optional', label: 'CONTACT_PHONE_OPTIONAL' },
    { value: 'required', label: 'CONTACT_PHONE_REQUIRED' },
  ];

  form: CoachContactForm | null = null;
  draft: CoachContactFormPayload = this.emptyDraft();
  summary: CoachWebsiteLeadSummary | null = null;
  loading = true;
  saving = false;
  copied = false;
  saved = false;
  error = '';
  uploadError = '';
  processingCover = false;
  publishing = false;
  previewOpen = false;
  previewDevice: 'desktop' | 'mobile' = 'desktop';

  /** Ready-made forms and questions, in the form's language. */
  templates: ContactFormTemplates | null = null;
  private templatesLanguage = '';
  /** The question open for editing (one at a time). */
  editingId: string | null = null;
  /** Where the « Add a question » menu is open: a page (its index), 'new' for a new page, 'end' on one page. */
  addMenuAt: number | 'new' | 'end' | null = null;
  /** « Change the look » is closed until the coach opens it. */
  lookOpen = false;
  /** Questions whose « help » line is shown (it is optional and hidden at first). */
  helpOpen = new Set<string>();
  /** A ready-made form waiting for « Replace my questions? ». */
  pendingTemplate: ContactFormTemplate | null = null;
  /** The last question removed, for « Undo » (and the question that took its page title, if any). */
  removed: { question: ContactQuestion; index: number; pageTo?: ContactQuestion } | null = null;
  /** A question just added, lit up for a moment. */
  flashId: string | null = null;
  private removedTimer?: ReturnType<typeof setTimeout>;

  private previewCache: { key: string; value: CoachContactForm } | null = null;

  /**
   * Contact form by ChatGPT / Claude (2026-12-24). Since 2026-12-25 there is no « Appliquer » any more: the prepared
   * form goes in the editor by itself, even with the page already open (the server's live signal, and when the coach comes
   * back to it), and « Enregistrer » puts it online. « Annuler » in its banner gives back the form from before.
   */
  assistantDraft: ContactFormAssistantDraft | null = null;
  /** The prepared form is in the editor: saving it clears it on the server. */
  assistantApplied = false;
  /** The form on screen before the prepared one, for « Annuler ». */
  assistantUndo: CoachContactFormPayload | null = null;
  /** The last prepared form put in the editor: the same one is never put twice. */
  private assistantDraftKey = '';
  private assistantSignal?: Subscription;
  private readonly assistantSignals = inject(AssistantSignalService);
  private assistantChecking = false;
  private readonly onPageBack = () => { if (document.visibilityState !== 'hidden') this.loadAssistantDraft(); };

  constructor(
    private contactFormService: ContactFormService,
    private websiteService: WebsiteService,
    private documentService: DocumentService,
    private translate: TranslateService
  ) {}

  ngOnInit(): void {
    this.load();
    // The coach asks ChatGPT / Claude in another tab or window: its form comes in without a reload.
    window.addEventListener('focus', this.onPageBack);
    document.addEventListener('visibilitychange', this.onPageBack);
    this.assistantSignal = this.assistantSignals.on('CONTACT_FORM').subscribe(() => this.loadAssistantDraft());
    this.websiteService.getMyLeadsSummary().subscribe({
      next: (summary) => (this.summary = summary),
      error: () => (this.summary = null),
    });
  }

  goBack(): void { goBackInApp('/coach-dashboard'); }

  get publicUrl(): string {
    return this.form?.slug ? `${window.location.origin}/contact/${this.form.slug}` : '';
  }

  /** The saved form with the draft's look; same object while nothing changed, so the preview is not re-fed each tick. */
  get previewForm(): CoachContactForm | null {
    if (!this.form) return null;
    const language = this.draftLanguage;
    const phoneShown = !!this.draft.phoneShown;
    const phoneRequired = phoneShown && !!this.draft.phoneRequired;
    const look = {
      coverImage: this.draft.coverImage || '', message: this.draft.message.trim(), language, phoneShown, phoneRequired,
      questions: this.draft.questions || [], layout: this.draft.layout || 'ONE_PAGE', intro: (this.draft.intro || '').trim(),
      accentColor: this.draft.accentColor || null, theme: (this.draft.theme === 'DARK' ? 'DARK' : 'LIGHT') as ContactFormTheme,
      style: this.draft.style || 'CLASSIC',
    };
    const key = this.form.coachName + JSON.stringify(look);
    if (!this.previewCache || this.previewCache.key !== key) {
      this.previewCache = { key, value: { ...this.form, ...look, questions: cloneQuestions(look.questions) } };
    }
    return this.previewCache.value;
  }

  openPreview(): void {
    this.previewOpen = true;
    document.body.style.overflow = 'hidden';
  }

  closePreview(): void {
    this.previewOpen = false;
    document.body.style.overflow = '';
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.previewOpen) this.closePreview();
    else if (this.addMenuAt !== null) this.addMenuAt = null;
    else if (this.pendingTemplate) this.pendingTemplate = null;
  }

  ngOnDestroy(): void {
    if (this.previewOpen) document.body.style.overflow = '';
    clearTimeout(this.removedTimer);
    this.assistantSignal?.unsubscribe();
    window.removeEventListener('focus', this.onPageBack);
    document.removeEventListener('visibilitychange', this.onPageBack);
  }

  get dirty(): boolean {
    if (!this.form) return false;
    return this.draft.message.trim() !== (this.form.message || '').trim()
      || (this.draft.coverImage || '') !== (this.form.coverImage || '')
      || this.draftLanguage !== pageLanguage(this.form.language)
      || this.phoneMode !== this.savedPhoneMode
      || questionsKey(this.draft.questions || []) !== questionsKey(this.form.questions || [])
      || (this.draft.layout || 'ONE_PAGE') !== (this.form.layout || 'ONE_PAGE')
      || (this.draft.intro || '').trim() !== (this.form.intro || '').trim()
      || (this.draft.accentColor || '') !== (this.form.accentColor || '')
      || (this.draft.theme === 'DARK') !== (this.form.theme === 'DARK')
      || (this.draft.style || 'CLASSIC') !== (this.form.style || 'CLASSIC');
  }

  /** One choice for the coach: the phone is not asked, optional or required. */
  get phoneMode(): PhoneMode {
    if (!this.draft.phoneShown) return 'off';
    return this.draft.phoneRequired ? 'required' : 'optional';
  }

  private get savedPhoneMode(): PhoneMode {
    if (!this.form?.phoneShown) return 'off';
    return this.form.phoneRequired ? 'required' : 'optional';
  }

  setPhoneMode(mode: PhoneMode): void {
    if (this.saving) return;
    this.draft.phoneShown = mode !== 'off';
    this.draft.phoneRequired = mode === 'required';
  }

  private get draftLanguage(): PageLanguage {
    return pageLanguage(this.draft.language);
  }

  setLanguage(language: PageLanguage): void {
    if (this.saving) return;
    this.draft.language = language;
    this.loadTemplates();
  }

  get messageError(): string {
    return this.draft.message.trim().length > this.messageMax
      ? this.translate.instant('CONTACT_MESSAGE_LENGTH_ERROR') : '';
  }

  get introError(): string {
    return (this.draft.intro || '').trim().length > this.introMax ? this.translate.instant('CF_INTRO_LENGTH_ERROR') : '';
  }

  get hasQuestionErrors(): boolean {
    return (this.draft.questions || []).some((question) => !!this.questionError(question));
  }

  get canSave(): boolean {
    return this.dirty && !this.saving && !this.processingCover && !this.messageError && !this.introError && !this.hasQuestionErrors;
  }

  // ----- Ready-made forms -----

  loadTemplates(): void {
    const language = this.draftLanguage;
    if (this.templatesLanguage === language && this.templates) return;
    this.templatesLanguage = language;
    this.contactFormService.getTemplates(language).subscribe({
      next: (templates) => { if (this.templatesLanguage === language) this.templates = templates; },
      error: () => { if (this.templatesLanguage === language) this.templatesLanguage = ''; },
    });
  }

  /** « Simple » (everything on one page) or « Candidature » (pages of questions): the layout tells which. */
  get currentTemplateKey(): string {
    return this.draft.layout === 'STEPS' ? 'APPLICATION' : 'SIMPLE';
  }

  get steps(): boolean {
    return this.draft.layout === 'STEPS';
  }

  pickTemplate(template: ContactFormTemplate): void {
    if (this.saving || this.currentTemplateKey === template.key) return;
    // Questions the coach wrote or changed are never replaced without asking.
    const questions = this.draft.questions || [];
    const key = questionsKey(questions);
    const onlyTheMessage = questions.length <= 1 && questions.every((question) => question.role === 'MESSAGE');
    const untouched = this.templates?.templates.some((item) => questionsKey(item.questions) === key);
    if (untouched || onlyTheMessage) this.applyTemplate(template);
    else this.pendingTemplate = template;
  }

  applyTemplate(template: ContactFormTemplate): void {
    this.pendingTemplate = null;
    this.draft.questions = cloneQuestions(template.questions);
    this.draft.layout = template.layout;
    firstOpensPage(this.draft.questions, this.draft.layout);
    this.draft.message = template.title;
    this.draft.intro = template.intro || '';
    // « Simple » does not take the phone away from a coach who asks it.
    if (template.phoneMode !== 'off') this.setPhoneMode(template.phoneMode);
    this.editingId = null;
    this.addMenuAt = null;
  }

  // ----- Questions -----

  trackQuestion = (_: number, question: ContactQuestion) => question.id;
  trackPage = (_: number, page: EditorPage) => page.questions[0]?.id;
  trackIndex = (index: number) => index;

  questionError(question: ContactQuestion): string {
    if (!question.label.trim()) return 'CF_Q_ERROR_LABEL';
    if (hasChoices(question.type)) {
      const choices = new Set(question.options.map((option) => option.trim()).filter(Boolean));
      if (choices.size < 2) return 'CF_Q_ERROR_CHOICES';
    }
    return '';
  }

  // ----- Pages -----

  /** The questions page by page, with where each page starts in the list. */
  get editorPages(): EditorPage[] {
    let start = 0;
    return pagesOf(this.draft.questions || []).map((questions) => {
      const page = { start, questions };
      start += questions.length;
      return page;
    });
  }

  /** The page's title is kept on its first question. */
  pageTitleOf(page: EditorPage): string {
    return page.questions[0]?.pageTitle || '';
  }

  setPageTitle(page: EditorPage, title: string): void {
    if (page.questions[0]) page.questions[0].pageTitle = title;
  }

  /** The page goes away: its questions join the page before. */
  removePage(page: EditorPage): void {
    if (this.saving || page.start === 0 || !page.questions[0]) return;
    page.questions[0].pageTitle = null;
    this.flash(page.questions[0].id);
  }

  /** Ready-made questions not yet in the form. */
  get availableReadyQuestions(): ContactQuestion[] {
    const questions = this.draft.questions || [];
    return (this.templates?.readyQuestions || []).filter((ready) =>
      !questions.some((question) => question.id === ready.id || question.label.trim() === ready.label));
  }

  get canAddQuestion(): boolean {
    return (this.draft.questions || []).length < this.maxQuestions;
  }

  toggleEdit(question: ContactQuestion): void {
    this.editingId = this.editingId === question.id ? null : question.id;
    this.addMenuAt = null;
  }

  /** Opens the « Add a question » menu for a page, a new page ('new') or the one-page form ('end'). */
  toggleAddMenu(at: number | 'new' | 'end'): void {
    this.addMenuAt = this.addMenuAt === at ? null : at;
    if (this.addMenuAt !== null) this.loadTemplates();
  }

  showHelp(question: ContactQuestion): boolean {
    return !!(question.help || '').trim() || this.helpOpen.has(question.id);
  }

  addReady(ready: ContactQuestion): void {
    if (!this.canAddQuestion) return;
    const question = cloneQuestions([ready])[0];
    question.pageTitle = null;
    if ((this.draft.questions || []).some((item) => item.id === question.id)) question.id = newQuestionId();
    // Never more than three on the contacts list.
    const highlighted = (this.draft.questions || []).filter((item) => item.highlight).length;
    if (question.highlight && highlighted >= this.maxHighlights) question.highlight = false;
    this.insertQuestion(question);
    this.editingId = null;
    this.flash(question.id);
  }

  addNew(type: ContactQuestionType): void {
    if (!this.canAddQuestion) return;
    const question: ContactQuestion = {
      id: newQuestionId(), type, label: '', help: '', options: hasChoices(type) ? ['', ''] : [],
      required: false, highlight: false, role: null, scaleMax: type === 'SCALE' ? 5 : null, pageTitle: null,
    };
    const newPage = this.addMenuAt === 'new';
    this.insertQuestion(question);
    this.editingId = question.id;
    // A new page: its title first; otherwise the question.
    this.focusSoon(newPage ? `#cf-page-title-${question.id}` : `#cf-q-label-${question.id}`);
  }

  /**
   * Where the menu was opened: at the end of a page, as the first question of a new page, or on one page before
   * the closing « Message », so the message stays last.
   */
  private insertQuestion(question: ContactQuestion): void {
    const questions = this.draft.questions || (this.draft.questions = []);
    const at = this.addMenuAt;
    if (at === 'new') {
      question.pageTitle = '';
      questions.push(question);
    } else if (typeof at === 'number' && this.steps) {
      const page = this.editorPages[at];
      const index = page ? page.start + page.questions.length : questions.length;
      questions.splice(index, 0, question);
    } else {
      const last = questions[questions.length - 1];
      if (last?.role === 'MESSAGE' && question.role !== 'MESSAGE') questions.splice(questions.length - 1, 0, question);
      else questions.push(question);
    }
    firstOpensPage(questions, this.draft.layout);
    this.addMenuAt = null;
  }

  removeQuestion(question: ContactQuestion): void {
    const questions = this.draft.questions || [];
    const index = questions.indexOf(question);
    if (index < 0) return;
    questions.splice(index, 1);
    // The first question of a page gives the page (and its title) to the next one on the same page.
    let pageTo: ContactQuestion | undefined;
    const next = questions[index];
    if (question.pageTitle != null && next && next.pageTitle == null) {
      next.pageTitle = question.pageTitle;
      pageTo = next;
    }
    firstOpensPage(questions, this.draft.layout);
    if (this.editingId === question.id) this.editingId = null;
    this.removed = { question, index, pageTo };
    clearTimeout(this.removedTimer);
    this.removedTimer = setTimeout(() => (this.removed = null), 8000);
  }

  undoRemove(): void {
    if (!this.removed) return;
    const questions = this.draft.questions || (this.draft.questions = []);
    if (this.removed.pageTo) this.removed.pageTo.pageTitle = null;
    questions.splice(Math.min(this.removed.index, questions.length), 0, this.removed.question);
    this.flash(this.removed.question.id);
    this.removed = null;
  }

  move(index: number, delta: number): void {
    const questions = this.draft.questions || [];
    const target = index + delta;
    if (target < 0 || target >= questions.length) return;
    [questions[index], questions[target]] = [questions[target], questions[index]];
    // Page starts stay where they are: a question moved past one changes page.
    [questions[index].pageTitle, questions[target].pageTitle] = [questions[target].pageTitle, questions[index].pageTitle];
    this.flash(questions[target].id);
  }

  /** The picker's kind of a question: one « Multiple choice » for one or several answers. */
  pickerType(type: ContactQuestionType): ContactQuestionType {
    return type === 'MULTI_CHOICE' ? 'SINGLE_CHOICE' : type;
  }

  setType(question: ContactQuestion, type: ContactQuestionType): void {
    if (this.pickerType(question.type) === type) return;
    question.type = type;
    // Like the check-ins: 5 stars unless the coach picks 1 to 10.
    if (type === 'SCALE' && !question.scaleMax) question.scaleMax = 5;
    if (hasChoices(type)) {
      while (question.options.length < 2) question.options.push('');
    }
    // Only a text can be the message.
    if (type !== 'LONG_TEXT' && type !== 'SHORT_TEXT') question.role = null;
  }

  /** « Several answers allowed », as in the check-ins. */
  setMultiple(question: ContactQuestion, multiple: boolean): void {
    if (!this.saving && hasChoices(question.type)) question.type = multiple ? 'MULTI_CHOICE' : 'SINGLE_CHOICE';
  }

  setScaleMax(question: ContactQuestion, max: 5 | 10): void {
    if (!this.saving) question.scaleMax = max;
  }

  addOption(question: ContactQuestion): void {
    question.options.push('');
    this.focusSoon(`#cf-q-${question.id}-opt-${question.options.length - 1}`);
  }

  removeOption(question: ContactQuestion, index: number): void {
    question.options.splice(index, 1);
  }

  /** Enter in a choice adds the next one, like a list. */
  onOptionEnter(event: Event, question: ContactQuestion, index: number): void {
    event.preventDefault();
    if (index === question.options.length - 1) this.addOption(question);
    else this.focusSoon(`#cf-q-${question.id}-opt-${index + 1}`);
  }

  private flash(id: string): void {
    this.flashId = id;
    setTimeout(() => { if (this.flashId === id) this.flashId = null; }, 1400);
  }

  private focusSoon(selector: string): void {
    setTimeout(() => document.querySelector<HTMLElement>(selector)?.focus(), 30);
  }

  // ----- Look -----

  setStyle(style: ContactFormStyle): void {
    if (!this.saving) this.draft.style = style;
  }

  setTheme(theme: ContactFormTheme): void {
    if (!this.saving) this.draft.theme = theme;
  }

  setAccent(color: string | null): void {
    if (!this.saving) this.draft.accentColor = color ? color.toUpperCase() : '';
  }

  isSwatch(color: string): boolean {
    return (this.draft.accentColor || '').toUpperCase() === color.toUpperCase();
  }

  get customAccent(): boolean {
    const color = this.draft.accentColor || '';
    return !!color && !this.swatches.some((swatch) => swatch.toUpperCase() === color.toUpperCase());
  }

  load(): void {
    this.loading = true;
    this.error = '';
    // A form created by this call starts in the language the coach's app is in.
    this.contactFormService.getMine(pageLanguage(this.translate.currentLang)).subscribe({
      next: (form) => {
        this.form = form;
        this.resetDraft();
        this.loading = false;
        this.loadTemplates();
        this.loadAssistantDraft();
      },
      error: () => {
        this.error = this.translate.instant('LOAD_CONTACT_FORM_ERROR');
        this.loading = false;
      },
    });
  }

  // ----- Prepared by ChatGPT / Claude -----

  loadAssistantDraft(): void {
    if (this.assistantChecking || !this.form || this.loading) return;
    this.assistantChecking = true;
    this.contactFormService.getAssistantDraft().subscribe({
      next: (draft) => {
        this.assistantChecking = false;
        if (!draft || !Array.isArray(draft.questions)) return;
        const key = JSON.stringify(draft);
        if (key === this.assistantDraftKey) return; // already in the editor: the coach's changes after it stay
        this.assistantDraft = draft;
        this.applyAssistantDraft();
      },
      error: () => (this.assistantChecking = false),
    });
  }

  /** Puts the prepared form in the editor; nothing is online before « Enregistrer ». */
  applyAssistantDraft(): void {
    const prepared = this.assistantDraft;
    if (!prepared || this.saving) return;
    this.assistantUndo = { ...this.draft, questions: cloneQuestions(this.draft.questions || []) };
    this.pendingTemplate = null;
    this.draft.layout = prepared.layout === 'STEPS' ? 'STEPS' : 'ONE_PAGE';
    this.draft.questions = cloneQuestions(prepared.questions);
    firstOpensPage(this.draft.questions, this.draft.layout);
    this.draft.message = prepared.title || this.draft.message;
    this.draft.intro = prepared.intro || '';
    this.setPhoneMode(prepared.phoneMode || 'off');
    if (prepared.style) this.draft.style = prepared.style;
    if (prepared.theme) this.draft.theme = prepared.theme === 'DARK' ? 'DARK' : 'LIGHT';
    this.draft.accentColor = prepared.accentColor ? prepared.accentColor.toUpperCase() : '';
    if (prepared.language) this.setLanguage(pageLanguage(prepared.language));
    this.editingId = null;
    this.addMenuAt = null;
    this.removed = null;
    this.helpOpen.clear();
    this.assistantDraftKey = JSON.stringify(prepared);
    this.assistantDraft = null;
    this.assistantApplied = true;
  }

  /** « Annuler » of the banner: the form from before comes back, and the prepared one is thrown away. */
  undoAssistantDraft(): void {
    if (this.assistantUndo) {
      this.draft = { ...this.assistantUndo, questions: cloneQuestions(this.assistantUndo.questions || []) };
      this.loadTemplates();
    }
    this.assistantUndo = null;
    this.assistantApplied = false;
    this.contactFormService.deleteAssistantDraft().subscribe({ error: () => undefined });
  }

  /** « Annuler » of the page: back to the saved form (a prepared form is not put again). */
  cancelChanges(): void {
    this.resetDraft();
    if (this.assistantApplied) {
      this.assistantApplied = false;
      this.assistantUndo = null;
      this.contactFormService.deleteAssistantDraft().subscribe({ error: () => undefined });
    }
  }

  resetDraft(): void {
    if (!this.form) return;
    firstOpensPage(this.form.questions || [], this.form.layout);
    this.draft = {
      slug: this.form.slug,
      coverImage: this.form.coverImage || '',
      message: this.form.message || '',
      language: pageLanguage(this.form.language),
      published: this.form.published !== false,
      phoneShown: !!this.form.phoneShown,
      phoneRequired: !!this.form.phoneShown && !!this.form.phoneRequired,
      questions: cloneQuestions(this.form.questions),
      layout: this.form.layout || 'ONE_PAGE',
      intro: this.form.intro || '',
      accentColor: this.form.accentColor || '',
      theme: (this.form.theme === 'DARK' ? 'DARK' : 'LIGHT') as ContactFormTheme,
      style: this.form.style || 'CLASSIC',
    };
    firstOpensPage(this.draft.questions || [], this.draft.layout);
    this.editingId = null;
    this.pendingTemplate = null;
    this.removed = null;
    this.helpOpen.clear();
    if (this.templates && this.templatesLanguage !== this.draftLanguage) this.loadTemplates();
    this.uploadError = '';
    if (this.coverInput) this.coverInput.nativeElement.value = '';
  }

  triggerUpload(): void {
    this.coverInput?.nativeElement.click();
  }

  removeCover(): void {
    if (this.saving || this.processingCover) return;
    this.draft.coverImage = '';
    this.uploadError = '';
    if (this.coverInput) this.coverInput.nativeElement.value = '';
  }

  async onCoverSelected(event: Event): Promise<void> {
    if (this.saving || this.processingCover) return;
    const input = event.target as HTMLInputElement;
    const picked = input.files?.[0];
    if (!picked) return;
    this.uploadError = '';
    if (!/\.(jpe?g|png|webp)$/i.test(picked.name) ||
        !['image/jpeg', 'image/png', 'image/webp'].includes(picked.type)) {
      this.uploadError = this.translate.instant('CONTACT_IMAGE_TYPE_ERROR');
      input.value = '';
      return;
    }
    if (picked.size > WEBSITE_PHOTO_PICK_LIMIT) {
      this.uploadError = this.translate.instant('CONTACT_IMAGE_SIZE_ERROR');
      input.value = '';
      return;
    }
    this.processingCover = true;
    // The cover is made lighter before it is sent (a phone photo of 4000 px slowed the public form down).
    const file = await shrinkWebsitePhoto(picked);
    if (file.size > WEBSITE_PHOTO_SEND_LIMIT) {
      this.uploadError = this.translate.instant('CONTACT_IMAGE_SIZE_ERROR');
      input.value = '';
      this.processingCover = false;
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    try {
      await new Promise<void>((resolve, reject) => {
        const image = new Image();
        image.onload = () => image.naturalWidth > 0 && image.naturalHeight > 0
          ? resolve() : reject(new Error('dimensions'));
        image.onerror = () => reject(new Error('dimensions'));
        image.src = objectUrl;
      });
      const extension = file.name.split('.').pop()!.toLowerCase();
      const storedFile = new File([file], `contact-cover-${Date.now()}.${extension}`, {
        type: file.type, lastModified: file.lastModified,
      });
      const ownerId = sessionStorage.getItem('userId') || 'coach';
      this.draft.coverImage = await firstValueFrom(
        this.documentService.uploadFileInPath(storedFile, `contact-form-images/${ownerId}`));
    } catch (error) {
      this.uploadError = this.translate.instant(error instanceof Error && error.message === 'dimensions'
        ? 'CONTACT_IMAGE_DIMENSIONS_ERROR' : 'CONTACT_IMAGE_UPLOAD_ERROR');
    } finally {
      URL.revokeObjectURL(objectUrl);
      input.value = '';
      this.processingCover = false;
    }
  }

  save(): void {
    if (!this.canSave) return;
    this.saving = true;
    this.saved = false;
    this.error = '';
    this.contactFormService.saveMine({
      ...this.draft,
      message: this.draft.message.trim(),
      intro: (this.draft.intro || '').trim(),
      accentColor: this.draft.accentColor || '',
      questions: (this.draft.questions || []).map((question) => ({
        ...question,
        label: question.label.trim(),
        help: (question.help || '').trim() || null,
        options: hasChoices(question.type) ? question.options.map((option) => option.trim()).filter(Boolean) : [],
        pageTitle: question.pageTitle == null ? null : question.pageTitle.trim(),
      })),
      pagesSent: true,
      published: this.form?.published !== false,
    }).subscribe({
      next: (saved) => {
        this.form = saved;
        this.resetDraft();
        this.saving = false;
        this.saved = true;
        if (this.assistantApplied) {
          this.assistantApplied = false;
          this.assistantUndo = null;
          this.contactFormService.deleteAssistantDraft().subscribe({ error: () => undefined });
        }
        setTimeout(() => (this.saved = false), 2500);
      },
      error: (err) => {
        this.error = err?.error?.error || err?.error?.message
          || (typeof err?.error === 'string' ? err.error : '')
          || this.translate.instant('SAVE_CONTACT_FORM_ERROR');
        this.saving = false;
      },
    });
  }

  /** Online/offline applies at once (it is not part of the look being edited). */
  togglePublished(): void {
    if (!this.form || this.publishing) return;
    const published = this.form.published === false;
    this.publishing = true;
    this.error = '';
    this.contactFormService.saveMine({
      slug: this.form.slug,
      coverImage: this.form.coverImage || '',
      message: this.form.message || '',
      published,
    }).subscribe({
      next: (saved) => {
        this.form = { ...saved };
        this.draft.published = saved.published !== false;
        this.publishing = false;
      },
      error: () => {
        this.error = this.translate.instant('SAVE_CONTACT_FORM_ERROR');
        this.publishing = false;
      },
    });
  }

  copyLink(): void {
    if (!this.publicUrl) return;
    navigator.clipboard.writeText(this.publicUrl).then(() => {
      this.copied = true;
      setTimeout(() => (this.copied = false), 1800);
    });
  }

  openPublicForm(): void {
    if (this.publicUrl) window.open(this.publicUrl, '_blank', 'noopener');
  }

  /** CSS background for an image URL; quotes keep a URL with parentheses from breaking the rule. */
  cssImage(url?: string): string {
    return url ? `url("${url.replace(/"/g, '%22')}")` : '';
  }

  private emptyDraft(): CoachContactFormPayload {
    return {
      slug: '', coverImage: '', message: '', language: 'fr', published: true, phoneShown: false, phoneRequired: false,
      questions: [], layout: 'ONE_PAGE', intro: '', accentColor: '', theme: 'LIGHT', style: 'CLASSIC',
    };
  }
}
