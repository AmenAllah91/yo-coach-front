import {
  Component, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { catchError, finalize, forkJoin, of, Subscription } from 'rxjs';
import { FenkoAskButtonComponent } from 'app/components/yomate/fenko-ask-button.component';
import { SectionLoaderComponent } from '@shared/components/section-loader/section-loader.component';
import { arLocaleOr, enOrAr, intlLocale, normalizeLang } from '@shared/i18n/app-lang';
import { Answer, AnswerPhoto, QuestionType, Submission } from '../../../models/forms.model';
import {
  AssignmentsApiService, CheckinPreview, CheckinPreviewDelta, correctionPending, FormAssignment,
} from '../services/assignments-api.service';
import { FormDetails, FormsApiService } from '../services/forms-api.service';
import { SubmissionsApiService } from '../services/submissions-api.service';
import { selectedOptionIds } from '../checkin-pages';
import { CheckinPhotosComponent } from '../checkin-photos/checkin-photos.component';
import { CheckinPhotosCompareComponent } from '../checkin-photos/checkin-photos-compare.component';
import { TeamSpaceService } from 'app/service/team-space.service';

export interface DetailOption { id: string; label: string; }

export interface DetailQuestion {
  id: string;
  type: QuestionType;
  label: string;
  required: boolean;
  order: number;
  helpText?: string;
  options?: DetailOption[];
  multiple?: boolean;
  minStars?: number;
  maxStars?: number;
  /** TEXT: LONG, NUMBER, or a short answer. */
  textFormat?: string | null;
}

interface Detail {
  questions: DetailQuestion[];
  answers: Answer[];
  /** Answers to questions removed from the form since (shown apart). */
  orphanAnswers: Answer[];
}

/** What a reviewed check-in became, and whether the coach asked for the next one to review. */
export interface CheckinReviewed { updated: FormAssignment; goNext: boolean; }

/**
 * One check-in as the coach reads it (2026-12-03), the same in the check-in inbox and in the client profile: the
 * answers (the questions frozen with them), the change since the client's previous check-in of this form under each
 * number or rating, the coach's comment the client reads, and « Marquer comme traité » / « Traité, suivant ». A
 * check-in not answered yet shows its questions only.
 */
@Component({
  selector: 'app-checkin-detail',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, SectionLoaderComponent, CheckinPhotosComponent, CheckinPhotosCompareComponent, FenkoAskButtonComponent],
  templateUrl: './checkin-detail.component.html',
  styleUrl: './checkin-detail.component.scss',
})
export class CheckinDetailComponent implements OnChanges, OnDestroy {
  readonly QuestionType = QuestionType;

  @Input({ required: true }) assignment!: FormAssignment;
  /** The changes since last time, when the page already read them (the inbox list); else read here. */
  @Input() preview: CheckinPreview | null | undefined;
  /** Another check-in waits to be reviewed after this one. */
  @Input() hasNext = false;
  /** 2026-12-29 (Fenko lot 2): the client's name, for « Réponses de Sami » above Fenko's box (the server reads it again). */
  @Input() clientName: string | null = null;
  @Output() reviewed = new EventEmitter<CheckinReviewed>();
  /** « Suivant à traiter » on a check-in already reviewed (or not answered yet). */
  @Output() next = new EventEmitter<void>();
  /** « Annuler la demande de correction » done (G5 2026-12-25): the check-in as it is again (answered or reviewed). */
  @Output() correctionCanceled = new EventEmitter<FormAssignment>();

  detail: Detail | null = null;
  loading = false;
  error: string | null = null;
  feedback = '';
  editingFeedback = false;
  saving = false;
  cancelingCorrection = false;
  actionError: string | null = null;
  /**
   * Audit équipe 2026-12-28: an assistant with « Questionnaires » in « Lecture » reads the answers; reviewing, the
   * comment and cancelling a correction are disabled before he types anything (the server refuses them). Always false
   * in one's own space.
   */
  readonly readOnly = !TeamSpaceService.storedCanEdit('TRACKING');

  private ownPreview: CheckinPreview | null = null;
  private loadSub?: Subscription;
  private previewSub?: Subscription;
  private loadedId: string | null = null;

  constructor(
    private assignmentsApi: AssignmentsApiService,
    private formsApi: FormsApiService,
    private submissionsApi: SubmissionsApiService,
    private translate: TranslateService,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['assignment'] || !this.assignment) return;
    if (this.assignment.id !== this.loadedId) {
      this.comparing = null;
      this.load();
    } else if (!this.saving) {
      // The same check-in, updated (reviewed, comment saved): the comment field follows.
      this.feedback = this.assignment.coachFeedback ?? '';
      this.editingFeedback = this.toReview;
    }
  }

  ngOnDestroy(): void {
    this.loadSub?.unsubscribe();
    this.previewSub?.unsubscribe();
  }

  get toReview(): boolean { return this.assignment?.status === 'SUBMITTED'; }
  get isReviewed(): boolean { return this.assignment?.status === 'REVIEWED'; }
  get isSubmitted(): boolean { return this.toReview || this.isReviewed; }
  /**
   * G5 2026-12-25: sent back for a correction, not corrected yet. Its answers are still the client's: they are shown
   * (before, the check-in read « Pas encore rempli » with its questions only, as if nothing had been answered).
   */
  get correctionPending(): boolean { return correctionPending(this.assignment); }
  /** The answers are shown: answered, or sent back for a correction. */
  get showsAnswers(): boolean { return this.isSubmitted || this.correctionPending; }

  /** « Correction demandée le 8 déc. » */
  get correctionAskedOn(): string { return this.shortDate(this.assignment?.correctionRequestedAt); }

  /** « Annuler la demande de correction »: the check-in is answered again, with these answers. */
  cancelCorrection(): void {
    if (!this.assignment || this.cancelingCorrection) return;
    const id = this.assignment.id;
    this.cancelingCorrection = true;
    this.actionError = null;
    this.assignmentsApi.cancelCorrection(id).pipe(finalize(() => (this.cancelingCorrection = false))).subscribe({
      next: (updated) => {
        if (this.assignment?.id !== id) return;
        this.correctionCanceled.emit({ ...this.assignment, ...updated, formName: updated?.formName || this.assignment.formName });
      },
      error: (err) => {
        this.actionError = err?.error?.message ?? this.translate.instant('CHK_CANCEL_CORRECTION_ERROR');
      },
    });
  }

  private load(): void {
    const a = this.assignment;
    this.loadSub?.unsubscribe();
    this.previewSub?.unsubscribe();
    this.loadedId = a.id;
    this.detail = null;
    this.error = null;
    this.actionError = null;
    this.ownPreview = null;
    this.feedback = a.coachFeedback ?? '';
    this.editingFeedback = this.toReview;
    this.loading = true;

    // Sent back for a correction (G5): the answers sent and their frozen questions too.
    const answered = this.isSubmitted || !!a.submittedAt || this.correctionPending;
    // Answered: the questions frozen with these answers (the form may have been edited since).
    const form$ = answered ? this.formsApi.getFormById(a.formId, true, a.id) : this.formsApi.getFormById(a.formId, true);
    const submission$ = answered
      ? this.submissionsApi.getByAssignmentId(a.id, true).pipe(catchError(() => of(null as Submission | null)))
      : of(null as Submission | null);

    if (this.isSubmitted && this.preview === undefined) {
      this.previewSub = this.assignmentsApi.ownerPreviews([a.id]).pipe(catchError(() => of({} as Record<string, CheckinPreview>)))
        .subscribe(byId => { if (this.loadedId === a.id) this.ownPreview = byId?.[a.id] ?? null; });
    }

    this.loadSub = forkJoin([form$, submission$]).subscribe({
      next: ([form, submission]) => {
        if (this.loadedId !== a.id) return;
        const questions = this.questionsOf(form);
        const answers = submission?.answers ?? [];
        const ids = new Set(questions.map(q => q.id));
        this.detail = {
          questions,
          answers,
          orphanAnswers: answers.filter(x => !ids.has(x.questionId) && this.hasValue(x)),
        };
        this.loading = false;
      },
      error: (err) => {
        if (this.loadedId !== a.id) return;
        this.loading = false;
        this.error = err?.status === 404
          ? this.translate.instant('CHK_FORM_DELETED_ERROR')
          : err?.error?.message ?? this.translate.instant('CHK_DETAIL_ERROR');
      },
    });
  }

  private questionsOf(form: FormDetails): DetailQuestion[] {
    return (form.questions ?? [])
      .slice()
      .sort((x, y) => (x.order ?? 0) - (y.order ?? 0))
      .map((q: any) => ({
        id: q.id,
        type: q.type as QuestionType,
        label: q.label,
        required: !!q.required,
        order: q.order,
        helpText: q.helpText || undefined,
        minStars: q.minStars ?? undefined,
        maxStars: q.maxStars ?? undefined,
        multiple: !!q.multiple,
        textFormat: q.textFormat ?? null,
        options: (q.options ?? []).map((o: any) => ({ id: o.id, label: o.label })),
      }));
  }

  // ───────────────────────── Answers ─────────────────────────

  getAnswer(questionId: string): Answer | undefined {
    return this.detail?.answers.find(x => x.questionId === questionId);
  }

  hasValue(answer?: Answer): boolean {
    if (!answer) return false;
    const a = answer as any;
    switch (answer.type) {
      case QuestionType.TEXT: return !!String(a.text ?? '').trim();
      case QuestionType.MULTIPLE_CHOICE: return selectedOptionIds(a).length > 0;
      case QuestionType.STAR_RATING: return a.rating !== null && a.rating !== undefined;
      case QuestionType.YES_NO: return a.yes !== null && a.yes !== undefined;
      case QuestionType.DATE: return !!a.date;
      // An older app sends text instead of pictures.
      case QuestionType.PHOTO: return !!a.photos?.length || !!String(a.text ?? '').trim();
      default: return false;
    }
  }

  private optionLabel(question: DetailQuestion | undefined, optionId?: string | null): string {
    if (!optionId) return '';
    return question?.options?.find(o => o.id === optionId)?.label || this.translate.instant('CHK_REMOVED_OPTION');
  }

  /** The ticked options, one each (several when the question allows it). */
  optionLabels(question: DetailQuestion | undefined, answer: Answer): string[] {
    return selectedOptionIds(answer as any).map(id => this.optionLabel(question, id));
  }

  answerText(answer: Answer, question?: DetailQuestion): string {
    const a = answer as any;
    switch (answer.type) {
      case QuestionType.TEXT: return question && this.isNumber(question) ? this.numberText(a.text) : (a.text ?? '');
      case QuestionType.MULTIPLE_CHOICE: return this.optionLabels(question, answer).join(', ');
      case QuestionType.YES_NO: return this.translate.instant(a.yes ? 'YES' : 'NO');
      case QuestionType.STAR_RATING: return `${a.rating ?? 0} / ${question?.maxStars || 5}`;
      case QuestionType.DATE: return this.formatDate(a.date);
      case QuestionType.PHOTO: return a.photos?.length ? this.photosCount(a.photos.length) : (a.text ?? '');
      default: return '';
    }
  }

  /** A number reads on the line of its question (« 72,4 »), like a score. */
  isNumber(question: DetailQuestion): boolean {
    return question.type === QuestionType.TEXT && question.textFormat === 'NUMBER';
  }

  /** Answers read under their question: texts, dates, photos, several ticked answers. */
  isBlock(question: DetailQuestion): boolean {
    if (!this.showsAnswers) return true;
    if (question.type === QuestionType.TEXT) return !this.isNumber(question);
    return question.type === QuestionType.PHOTO || question.type === QuestionType.DATE
      || (question.type === QuestionType.MULTIPLE_CHOICE && !!question.multiple);
  }

  photosOf(answer: Answer): AnswerPhoto[] {
    return (answer as any).photos ?? [];
  }

  /** A number as the coach reads numbers (« 72,4 » in French), whatever the client typed (« 72.4 »). */
  numberText(text: string | null | undefined): string {
    const raw = String(text ?? '').trim();
    const value = Number(raw.replace(',', '.'));
    return raw && Number.isFinite(value)
      ? new Intl.NumberFormat(this.locale, { maximumFractionDigits: 2 }).format(value)
      : raw;
  }

  // ───────────────────────── Photos beside the previous check-in's ─────────────────────────

  /** Open « compare » window: the previous pictures, this week's, and the two dates. */
  comparing: { before: AnswerPhoto[]; now: AnswerPhoto[]; beforeLabel: string; nowLabel: string } | null = null;

  photosBeforeFor(questionId: string) {
    return this.changes?.photosBefore?.find(p => p.questionId === questionId && p.photos?.length);
  }

  shortDate(iso?: string | null): string {
    if (!iso) return '';
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(this.locale, { day: 'numeric', month: 'short' });
  }

  openCompare(questionId: string, answer: Answer): void {
    const before = this.photosBeforeFor(questionId);
    if (!before) return;
    this.comparing = {
      before: before.photos,
      now: this.photosOf(answer),
      beforeLabel: this.shortDate(before.previousAt),
      nowLabel: this.shortDate((this.assignment as any)?.submittedAt) || this.translate.instant('CHK_COMPARE_NOW'),
    };
  }

  /** A rating up to 10 reads as a score (« 8 / 10 »), not a row of stars. */
  isScale(question: DetailQuestion): boolean {
    return (question.maxStars || 5) > 5;
  }

  photosCount(count: number): string {
    return this.translate.instant(count === 1 ? 'CHECKIN_PHOTOS_ONE' : 'CHECKIN_PHOTOS_MANY', { count });
  }

  stars(question: DetailQuestion): number[] {
    return Array.from({ length: Math.max(1, question.maxStars || 5) }, (_, i) => i + 1);
  }

  rating(questionId: string): number {
    return Number((this.getAnswer(questionId) as any)?.rating ?? 0);
  }

  // ───────────────────────── Changes since last time ─────────────────────────

  private get changes(): CheckinPreview | null {
    return this.preview !== undefined ? this.preview : this.ownPreview;
  }

  /** « ↓0,8 (avant : 73,2, le 12 nov.) » under a number or a rating. */
  deltaFor(questionId: string): CheckinPreviewDelta | undefined {
    return this.changes?.deltas?.find(d => d.questionId === questionId);
  }

  deltaText(delta: CheckinPreviewDelta): string {
    const change = this.changeText(delta.current - delta.previous);
    const date = delta.previousAt
      ? new Date(delta.previousAt).toLocaleDateString(this.locale, { day: 'numeric', month: 'short' })
      : '';
    const was = delta.kind === 'RATING'
      ? `${this.formatNumber(delta.previous)}/${delta.maxStars || 5}`
      : this.formatNumber(delta.previous);
    return this.translate.instant('CHK_DELTA_SINCE', { change, was, date });
  }

  /** Up for a gain, down for a loss: the text says it, the colour only helps (a lower weight may be the goal). */
  deltaDirection(delta: CheckinPreviewDelta): 'up' | 'down' | 'same' {
    const diff = delta.current - delta.previous;
    return Math.abs(diff) < 0.05 ? 'same' : diff > 0 ? 'up' : 'down';
  }

  private changeText(diff: number): string {
    if (Math.abs(diff) < 0.05) return '=';
    return `${diff > 0 ? '↑' : '↓'}${this.formatNumber(Math.abs(diff))}`;
  }

  private formatNumber(value: number): string {
    return new Intl.NumberFormat(this.locale, { maximumFractionDigits: 1 }).format(value);
  }

  formatDate(iso?: string | null): string {
    if (!iso) return '';
    const date = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T12:00:00`) : new Date(iso);
    return Number.isNaN(date.getTime()) ? iso : date.toLocaleDateString(this.locale, { day: 'numeric', month: 'short', year: 'numeric' });
  }

  private get locale(): string {
    return intlLocale(this.translate.currentLang || this.translate.defaultLang, 'en-GB');
  }

  // ───────────────────────── Comment and review ─────────────────────────

  /** Marks the check-in reviewed with the optional comment the client reads (or saves the edited comment). */
  saveReview(goNext = false): void {
    if (!this.assignment || this.saving || this.readOnly) return;
    const feedback = this.feedback.trim() || null;
    this.saving = true;
    this.actionError = null;
    this.assignmentsApi.reviewAssignment(this.assignment.id, feedback).pipe(finalize(() => (this.saving = false))).subscribe({
      next: (updated) => {
        this.editingFeedback = false;
        this.reviewed.emit({ updated: { ...this.assignment, ...updated }, goNext: goNext && this.hasNext });
      },
      error: (err) => {
        this.actionError = err?.error?.message ?? this.translate.instant('MARK_REVIEWED_ERROR');
      },
    });
  }

  cancelFeedbackEdit(): void {
    this.editingFeedback = false;
    this.feedback = this.assignment?.coachFeedback ?? '';
  }

  /** Ready-made openings (mobile check_in_detail_modal.dart): added to the text, to be edited before sending. */
  get quickReplies(): string[] {
    return this.isFrench
      ? ['Bravo pour la régularité, continuez comme ça !', 'Belle semaine, vos efforts se voient.',
         'Merci pour vos réponses détaillées.', 'On ajuste un peu le programme cette semaine.',
         'Pensez à bien vous reposer et à vous hydrater.']
      : ['Great consistency, keep it up!', 'Nice week, your effort shows.', 'Thanks for the detailed answers.',
         'We will adjust the plan a little this week.', 'Remember to rest and stay hydrated.'];
  }

  addQuickReply(reply: string, field?: HTMLTextAreaElement): void {
    const current = this.feedback.trim();
    this.feedback = current ? `${current} ${reply}` : reply;
    setTimeout(() => { field?.focus(); field?.setSelectionRange(this.feedback.length, this.feedback.length); });
  }

  /** « Lu le 30 oct., 14:05 » under the comment, or « Pas encore lu ». */
  feedbackReadLabel(): string {
    const seen = this.assignment?.feedbackSeenAt;
    const date = seen ? new Date(seen) : null;
    if (!date || isNaN(date.getTime())) return this.isFrench ? 'Pas encore lu par le client' : enOrAr('Not read by the client yet');
    const when = new Intl.DateTimeFormat(this.isFrench ? 'fr-FR' : arLocaleOr('en-US'), {
      day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
    }).format(date);
    return this.isFrench ? `Lu par le client le ${when}` : enOrAr(`Read by the client on ${when}`);
  }

  private get isFrench(): boolean { return normalizeLang(this.translate.currentLang || this.translate.defaultLang) === 'fr'; }

  /** Ctrl/⌘ + Entrée: reviewed (and the next one when there is one). */
  onFeedbackKeydown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      this.saveReview(this.toReview && this.hasNext);
    }
  }
}
