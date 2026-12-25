import { TeamSpaceService } from 'app/service/team-space.service';
import { Component, HostListener, inject, OnDestroy, OnInit } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FeatherModule } from 'angular-feather';
import { DragDropModule, CdkDragDrop, moveItemInArray } from '@angular/cdk/drag-drop';
import { ActivatedRoute, Router } from '@angular/router';
import { debounceTime, filter, finalize, takeUntil, catchError } from 'rxjs/operators';
import { BehaviorSubject, Subject, of } from 'rxjs';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';

import {
  FormDetails,
  FormsApiService,
  FormSchedule,
  FormUsage,
  CheckinMeasurement,
  CHECKIN_MEASUREMENTS,
  QuestionBE,
  QuestionTypeBE,
  ShowConditionBE
} from '../services/forms-api.service';
import {
  CheckInScheduleFrequency,
  CheckInValidationIssue,
  isQuestionValid,
  validateCheckInForm,
  validateCheckInParts,
} from './check-in-form-validation';
import { intlLocale } from '@shared/i18n/app-lang';
import { TeamLibraryService } from 'app/service/team-library.service';
import { LeavesUnsavedChanges, warnBeforeUnload } from '../../../config/guard/unsaved-changes.guard';
import {
  availableStarters,
  CheckInStarter,
  defaultStarterPicks,
  STARTER_BLOCKS,
  STARTER_TYPE_LABELS,
  StarterBlock,
  starterQuestions,
} from './check-in-starters';

export type QuestionType =
  | 'scale'
  | 'multiple-choice'
  | 'star-rating'
  | 'yes-no'
  | 'input-text'
  | 'long-text'
  | 'number'
  | 'opinion-rating'
  | 'signature'
  | 'media'
  | 'date'
  | 'progress-photo';

export interface QuestionItem {
  id: string;
  type: QuestionType;
  text: string;
  isRequired: boolean;
  options?: string[];
  /** Stable ids of the options (same index): an answer keeps its choice when options are edited. */
  optionIds?: string[];
  /** Choice: the client can tick several answers (2026-12-03). */
  multiple?: boolean;
  /** Rating: 5 stars, or 10 for a score from 1 to 10. */
  maxStars?: number;
  /** Number: also saved in the client's body measurements (weight, waist). */
  measurement?: CheckinMeasurement | null;
  minDate?: string;
  maxDate?: string;
  /** The part (page) it belongs to; none while the check-in has no parts. */
  sectionId?: string | null;
  /** Shown only when this is met. */
  condition?: ConditionItem | null;
}

/** "Show only if [question] is [answer]": `yes` for a yes/no question, `optionIds` for a choice. */
export interface ConditionItem {
  questionId: string | null;
  yes?: boolean | null;
  optionIds: string[];
}

/** A part of the check-in: one page for the client. */
export interface SectionItem {
  id: string;
  title: string;
  description: string;
  /** The coach's word shown when the client finishes the part. */
  endMessage: string;
  condition?: ConditionItem | null;
}

type ScheduleFrequency = CheckInScheduleFrequency;
type BiweeklyWeekOption = '1-3' | '2-4';
type MonthlyMode = 'start' | 'end' | 'specific';
type SaveStatus = 'UNSAVED' | 'DRAFT' | 'PUBLISHED';

@Component({
  selector: 'app-create-form',
  standalone: true,
  imports: [CommonModule, FormsModule, FeatherModule, DragDropModule, TranslateModule],
  templateUrl: './create-form.component.html',
  styleUrl: './create-form.component.scss'
})
export class CreateFormComponent implements OnInit, OnDestroy, LeavesUnsavedChanges {
  private api = inject(FormsApiService);
  /** Team of coaches (audit 2026-12-24): « Suivi » in « Lecture » = the form opens, nothing is saved. */
  readonly teamReadOnly = !inject(TeamSpaceService).canEdit('TRACKING');
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private location = inject(Location);
  private translate = inject(TranslateService);
  private toastr = inject(ToastrService);
  /** The app's own question window (2026-12-09), instead of the browser's. */
  private confirmDialog = inject(ConfirmDialogService);

  /** Who this saved check-in reaches now: the banner tells the coach who gets the change, and when. */
  usage: FormUsage | null = null;

  private destroy$ = new Subject<void>();
  private autoSaveSubject = new BehaviorSubject<void>(undefined);

  isEditingTitle = false;

  formId: string | null = null;
  isLoading = false;
  isSaving = false;
  isAutoSaving = false;
  /** The library a team shares: a model this assistant may not change opens read only (2026-12-24). */
  readonly teamLibrary = inject(TeamLibraryService);
  lockedForm: FormDetails | null = null;
  duplicating = false;
  /** Something changed since the last save (or autosave). */
  pendingChanges = false;
  hasLoadedInitialData = false;
  private isLeaving = false;

  showPreview = false;
  showQuestionSidebar = false;
  questionMenuOpensAbove = false;
  questionMenuMaxHeight = 430;
  showInSignup = false;
  showValidationSummary = false;
  validationIssues: CheckInValidationIssue[] = [];
  hasPublishAttempted = false;

  formTitle = '';
  detailsTitle = '';
  description = '';

  readonly today = new Date();

  /** Kept in page order: part by part, then the order inside each part. */
  questions: QuestionItem[] = [];
  /** Parts of the check-in; none: a single page. */
  sections: SectionItem[] = [];
  /** Part the next added question goes into (null: the last part, or the only list). */
  addTarget: string | null = null;
  /** Shown after a move that put a condition before its question, with the order to go back to. */
  moveNotice: { names: string; order: Array<{ id: string; sectionId: string | null }>; sectionIds: string[] } | null = null;
  private moveNoticeTimer?: ReturnType<typeof setTimeout>;

  scheduleFrequency: ScheduleFrequency | null = null;
  scheduleFrequencyOptions = [
    { id: 'daily' as ScheduleFrequency, label: 'DAILY' },
    { id: 'weekly' as ScheduleFrequency, label: 'WEEKLY' },
    { id: 'biweekly' as ScheduleFrequency, label: 'BIWEEKLY' },
    { id: 'monthly' as ScheduleFrequency, label: 'MONTHLY' },
  ];

  scheduleWeekDays: string[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  dailySelectedDays: string[] = [];
  weeklySelectedDay: string | null = null;
  biweeklyWeekOption: BiweeklyWeekOption = '1-3';
  biweeklySelectedDay: string | null = null;
  monthlyMode: MonthlyMode | null = null;
  monthDays: number[] = Array.from({ length: 31 }, (_, i) => i + 1);
  monthlyDay: number | null = null;
  scheduleTime: string = '';

  /** Status in the database: a published check-in is saved on demand only, never half-edited by the auto-save. */
  savedStatus: SaveStatus | 'DRAFT' | null = null;

  fromProfile = false;
  clientIdFromProfile: string | null = null;
  addToLibrary = true;

  questionTypes = [
    { id: 'input-text' as QuestionType, label: 'SHORT_ANSWER_LABEL' },
    { id: 'long-text' as QuestionType, label: 'LONG_ANSWER_LABEL' },
    { id: 'multiple-choice' as QuestionType, label: 'MULTIPLE_CHOICE_LABEL' },
    { id: 'star-rating' as QuestionType, label: 'RATING_SCALE_LABEL' },
    { id: 'yes-no' as QuestionType, label: 'YES_NO_LABEL' },
    { id: 'number' as QuestionType, label: 'NUMBER_LABEL' },
  ];

  /** Ready-made questions: shown in place of an empty check-in, or in a window from the add-question menu. */
  readonly starterBlocks = STARTER_BLOCKS;
  starterPicks = new Set<string>(defaultStarterPicks(availableStarters([], () => '')));
  showStarterModal = false;
  /** The coach chose a blank page: the empty check-in shows the add-question button again. */
  starterSkipped = false;

  ngOnInit(): void {
    this.formId = this.route.snapshot.paramMap.get('id');

    const returnTo = this.route.snapshot.queryParamMap.get('returnTo');
    this.clientIdFromProfile = this.route.snapshot.queryParamMap.get('clientId');
    this.fromProfile = returnTo === 'client-profile' && !!this.clientIdFromProfile;

    if (this.formId) {
      this.isLoading = true;

      this.api.getForOwner(this.formId)
        .pipe(finalize(() => {
          this.isLoading = false;
          this.hasLoadedInitialData = true;
        }))
        .subscribe({
          next: (form) => {
            this.patchFromBackend(form);
            this.pendingChanges = false;
          },
          error: () => this.router.navigate(['/forms'])
        });
    } else {
      this.formTitle = '';
      this.detailsTitle = '';
      this.questions = [];
      this.hasLoadedInitialData = true;
    }

    this.autoSaveSubject.pipe(
      debounceTime(900),
      takeUntil(this.destroy$),
      filter(() => this.hasLoadedInitialData),
      filter(() => this.pendingChanges),
      filter(() => !this.isSaving && !this.isAutoSaving)
    ).subscribe(() => {
      this.autoSave();
    });
  }

  /**
   * Saved by the coach once (old drafts too): ready to send, so changes wait for the Save button (a client opening it
   * must not see half an edit). A new check-in is kept by the autosave as "to finish" until the coach saves it.
   */
  get isSaved(): boolean {
    return this.savedStatus === 'PUBLISHED' || this.savedStatus === 'DRAFT';
  }

  ngOnDestroy(): void {
    if (this.pendingChanges && !this.isSaving && !this.isAutoSaving && !this.isSaved) {
      this.autoSave();
    }

    clearTimeout(this.moveNoticeTimer);
    this.destroy$.next();
    this.destroy$.complete();
  }

  @HostListener('input')
  onAnyInput(): void {
    this.triggerAutoSave();
  }

  @HostListener('change')
  onAnyChange(): void {
    this.triggerAutoSave();
  }

  @HostListener('document:click', ['$event'])
  closeQuestionMenuOnOutsideClick(event: MouseEvent): void {
    if (!this.showQuestionSidebar) return;

    const target = event.target as HTMLElement | null;
    if (target?.closest('.question-add-anchor, .question-type-menu')) return;

    this.closeTypeDrawer();
  }

  @HostListener('document:keydown.escape')
  closeQuestionMenuOnEscape(): void {
    this.closeTypeDrawer();
    this.closeStarterModal();
  }

  triggerAutoSave(): void {
    if (!this.hasLoadedInitialData || this.lockedForm || this.teamReadOnly) return;
    if (this.isSaving) return;

    if (this.hasPublishAttempted) {
      this.refreshValidationIssues();
    }

    this.pendingChanges = true;
    this.autoSaveSubject.next();
  }

  private autoSave(): void {
    if (this.isSaving || this.isAutoSaving || this.isSaved || this.lockedForm) return;

    // Only a check-in never saved is autosaved: it stays "to finish" (UNSAVED) until the coach clicks Save.
    const payload = this.buildPayload('UNSAVED');

    this.isAutoSaving = true;
    this.pendingChanges = false;

    const req$ = this.formId
      ? this.api.updateForm(this.formId, payload)
      : this.api.createForm(payload);

    req$
      .pipe(
        finalize(() => (this.isAutoSaving = false)),
        catchError((err) => {
          this.pendingChanges = true;
          console.error('Auto-save error:', err);
          return of(null);
        })
      )
      .subscribe({
        next: (created: any) => {
          const createdId = created?.id ?? created?.formId ?? this.formId ?? null;

          if (!this.formId && createdId) {
            this.formId = createdId;

            if (!this.isLeaving) {
              this.location.replaceState(`/forms/${createdId}/edit`);
            }
          }
        }
      });
  }

  startEditTitle(): void {
    this.isEditingTitle = true;
  }

  finishEditTitle(): void {
    this.isEditingTitle = false;

    if (!this.detailsTitle || !this.detailsTitle.trim()) {
      this.detailsTitle = this.formTitle || this.translate.instant('FORM_TITLE');
    }

    this.triggerAutoSave();
  }

  titleKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.finishEditTitle();
    }
  }

  /**
   * Leaving the editor (unsavedChangesGuard on its routes): a saved check-in keeps its changes for the Save button, so
   * leaving with changes asks first. A check-in never saved is autosaved when leaving (ngOnDestroy): nothing to ask.
   */
  hasUnsavedChanges(): boolean {
    return this.isSaved && this.pendingChanges && !this.isSaving;
  }

  @HostListener('window:beforeunload', ['$event'])
  warnBeforeClosingTab(event: BeforeUnloadEvent): void {
    warnBeforeUnload(event, this);
  }

  back(): void {
    if (this.isSaved) {
      // The route guard asks before losing the changes (same window as the program editors).
      this.router.navigate(['/forms'], { queryParams: { tab: 'active' } });
      return;
    }

    this.isLeaving = true;

    if (this.pendingChanges && !this.isSaving && !this.isAutoSaving) {
      this.autoSave();
    }

    this.router.navigate(['/forms'], {
      queryParams: { tab: 'active' }
    });
  }

  openPreview(): void {
    this.showPreview = true;
  }

  closePreview(): void {
    this.showPreview = false;
  }

  /** `target`: the part the question goes into (null: the last part, or the only list). */
  openTypeDrawer(event: MouseEvent, target: string | null = null): void {
    this.addTarget = target;
    const button = event.currentTarget as HTMLElement;
    const bounds = button.getBoundingClientRect();
    const viewportHeight = window.innerHeight;
    const menuHeight = 360;
    const gap = 8;
    const edge = 8;
    const spaceAbove = bounds.top - gap - edge;
    const spaceBelow = viewportHeight - bounds.bottom - gap - edge;

    this.questionMenuOpensAbove = spaceBelow < menuHeight && spaceAbove > spaceBelow;
    this.questionMenuMaxHeight = Math.max(0, Math.min(430,
      this.questionMenuOpensAbove ? spaceAbove : spaceBelow));
    this.showQuestionSidebar = true;
  }

  closeTypeDrawer(): void {
    this.showQuestionSidebar = false;
  }

  private newId(prefix: string): string {
    return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  }

  addQuestion(type: QuestionType): void {
    const newQuestion: QuestionItem = {
      id: this.newId('q'),
      type,
      text: '',
      isRequired: true,
      options: type === 'multiple-choice' ? ['', ''] : undefined,
      optionIds: type === 'multiple-choice' ? [this.newId('opt'), this.newId('opt')] : undefined,
      ...(type === 'star-rating' ? { maxStars: 5 } : {}),
      sectionId: this.sections.length
        ? (this.addTarget ?? this.sections[this.sections.length - 1].id)
        : null,
      condition: null,
    };

    this.questions = [...this.questions, newQuestion];
    this.keepPageOrder();
    this.showQuestionSidebar = false;
    this.triggerAutoSave();
    setTimeout(() => document.getElementById('question-text-' + newQuestion.id)?.focus());
  }

  // ───────────── Ready-made questions ─────────────

  private tr = (key: string): string => this.translate.instant(key);

  /** The ready-made questions this check-in doesn't have yet. */
  get starters(): CheckInStarter[] {
    return availableStarters(this.questions.map(q => q.text), this.tr);
  }

  /** Our model: the usual ready-made questions, shown as a plain list on an empty questionnaire. */
  get modelStarters(): CheckInStarter[] {
    return this.starters.filter(s => s.picked);
  }

  /** « Use this model »: the usual questions go straight in, the coach edits them afterwards. */
  useModel(): void {
    this.starterPicks = defaultStarterPicks(this.starters);
    this.addStarters();
  }

  /** An empty check-in opens on the ready-made questions (not while an existing one is still loading). */
  get showStarterInline(): boolean {
    return this.hasLoadedInitialData && !this.isLoading && !this.starterSkipped && this.questions.length === 0;
  }

  startersOf(block: StarterBlock): CheckInStarter[] {
    return this.starters.filter(s => s.block === block);
  }

  starterTypeLabel(s: CheckInStarter): string {
    return STARTER_TYPE_LABELS[s.type];
  }

  trackByStarter = (_: number, s: CheckInStarter) => s.id;

  isStarterPicked(id: string): boolean {
    return this.starterPicks.has(id);
  }

  toggleStarter(id: string, event?: Event): void {
    // A tick is not an edit of the check-in: no autosave until the questions are added.
    event?.stopPropagation();
    const picks = new Set(this.starterPicks);
    if (picks.has(id)) picks.delete(id); else picks.add(id);
    this.starterPicks = picks;
  }

  isStarterBlockAllPicked(block: StarterBlock): boolean {
    const items = this.startersOf(block);
    return items.length > 0 && items.every(s => this.starterPicks.has(s.id));
  }

  toggleStarterBlock(block: StarterBlock): void {
    const items = this.startersOf(block);
    const all = this.isStarterBlockAllPicked(block);
    const picks = new Set(this.starterPicks);
    items.forEach(s => (all ? picks.delete(s.id) : picks.add(s.id)));
    this.starterPicks = picks;
  }

  get pickedStarterCount(): number {
    return this.starters.filter(s => this.starterPicks.has(s.id)).length;
  }

  get addStartersLabel(): string {
    const count = this.pickedStarterCount;
    if (count === 0) return this.tr('CHECKIN_STARTER_ADD_NONE');
    return count === 1 ? this.tr('CHECKIN_STARTER_ADD_ONE') : this.translate.instant('CHECKIN_STARTER_ADD_MANY', { count });
  }

  /** From the add-question menu: the questions not added yet, nothing ticked (the coach picks what he wants). */
  openStarterModal(): void {
    this.showQuestionSidebar = false;
    this.starterPicks = new Set<string>();
    this.showStarterModal = true;
  }

  closeStarterModal(): void {
    this.showStarterModal = false;
  }

  skipStarters(): void {
    this.starterSkipped = true;
  }

  /** « Blank page »: the editor opens with the add-question menu already open, so the coach picks a kind straight away. */
  startBlank(): void {
    this.skipStarters();
    setTimeout(() => document.getElementById('add-question-button')?.click());
  }

  /** The ticked questions become ordinary questions, at the end (of the chosen part, when there are parts). */
  addStarters(): void {
    const added = starterQuestions(this.starters, this.starterPicks, this.tr, prefix => this.newId(prefix));
    if (!added.length) return;
    const sectionId = this.sections.length
      ? (this.addTarget ?? this.sections[this.sections.length - 1].id)
      : null;
    this.questions = [...this.questions, ...added.map(q => ({ ...q, sectionId, condition: null }))];
    this.keepPageOrder();
    this.showStarterModal = false;
    this.triggerAutoSave();
  }

  async removeQuestion(questionId: string): Promise<void> {
    const removed = this.questions.find(q => q.id === questionId);
    const dependents = removed ? this.dependentsOf(removed) : [];
    if (dependents.length && !(await this.confirmDialog.ask({
      title: 'CONFIRM_ACTION.REMOVE_QUESTION_TITLE',
      text: 'CONFIRM_ACTION.REMOVE_QUESTION_TEXT',
      params: { names: this.dependentNames(dependents) },
      confirm: 'DELETE',
      icon: 'trash-2',
    }))) return;
    this.questions = this.questions.filter(q => q.id !== questionId);
    // A condition on a removed question no longer means anything.
    [...this.questions, ...this.sections].forEach(holder => {
      if (holder.condition?.questionId === questionId) holder.condition = null;
    });
    this.refreshValidationIssues();
    this.triggerAutoSave();
  }

  onDrop(event: CdkDragDrop<QuestionItem[]>): void {
    this.reorder(() => moveItemInArray(this.questions, event.previousIndex, event.currentIndex));
    this.refreshValidationIssues();
    this.triggerAutoSave();
  }

  // ───────────── Parts (one page each for the client) ─────────────

  trackBySection = (_: number, s: SectionItem) => s.id;

  /** The questions of a part, in their order. */
  partQuestions(sectionId: string): QuestionItem[] {
    return this.questions.filter(q => q.sectionId === sectionId);
  }

  /** The part this question opens (its first question), for the preview's part titles. */
  partStartingAt(q: QuestionItem): SectionItem | null {
    if (!q.sectionId) return null;
    return this.partQuestions(q.sectionId)[0] === q ? this.sections.find(s => s.id === q.sectionId) ?? null : null;
  }

  /** Number shown on a question card: its rank in the whole check-in. */
  displayNumber(q: QuestionItem): number {
    return this.questions.indexOf(q) + 1;
  }

  /** Questions sorted part by part; a question of no known part goes to the first one. */
  private keepPageOrder(): void {
    if (!this.sections.length) {
      this.questions.forEach(q => (q.sectionId = null));
      return;
    }
    const known = new Set(this.sections.map(s => s.id));
    this.questions.forEach(q => {
      if (!q.sectionId || !known.has(q.sectionId)) q.sectionId = this.sections[0].id;
    });
    this.questions = this.sections.flatMap(s => this.questions.filter(q => q.sectionId === s.id));
  }

  private newPart(index: number): SectionItem {
    return {
      id: this.newId('part'),
      title: this.translate.instant('CHECKIN_PART_DEFAULT_TITLE', { number: index + 1 }),
      description: '',
      endMessage: '',
      condition: null,
    };
  }

  /** First split: every current question goes to part 1, part 2 is ready for the next ones. */
  splitIntoParts(): void {
    this.sections = [this.newPart(0), this.newPart(1)];
    this.keepPageOrder();
    this.triggerAutoSave();
  }

  addPart(): void {
    const part = this.newPart(this.sections.length);
    this.sections = [...this.sections, part];
    this.triggerAutoSave();
    setTimeout(() => document.getElementById('part-title-' + part.id)?.focus());
  }

  /** Its questions are kept: they join the part before (or after, for the first). */
  async removePart(index: number): Promise<void> {
    const part = this.sections[index];
    if (!part) return;
    const count = this.partQuestions(part.id).length;
    if (count && !(await this.confirmDialog.ask({
      title: 'CONFIRM_ACTION.REMOVE_PART_TITLE',
      text: 'CONFIRM_ACTION.REMOVE_PART_TEXT',
      params: { count },
      confirm: 'DELETE',
      icon: 'trash-2',
    }))) return;
    // The parts may have moved while the question was open: the part is found again.
    index = this.sections.indexOf(part);
    if (index < 0) return;
    const neighbour = this.sections[index - 1] ?? this.sections[index + 1];
    this.questions.forEach(q => {
      if (q.sectionId === part.id) q.sectionId = neighbour?.id ?? null;
    });
    this.sections = this.sections.filter(s => s.id !== part.id);
    this.keepPageOrder();
    this.refreshValidationIssues();
    this.triggerAutoSave();
  }

  movePart(index: number, step: -1 | 1): void {
    const target = index + step;
    if (target < 0 || target >= this.sections.length) return;
    this.reorder(() => {
      moveItemInArray(this.sections, index, target);
      this.sections = [...this.sections];
      this.keepPageOrder();
    });
    this.refreshValidationIssues();
    this.triggerAutoSave();
  }

  moveQuestionToPart(q: QuestionItem, sectionId: string): void {
    if (q.sectionId === sectionId) return;
    // Goes to the end of its new part.
    this.reorder(() => {
      this.questions = [...this.questions.filter(item => item !== q), { ...q, sectionId }];
      this.keepPageOrder();
    });
    this.refreshValidationIssues();
    this.triggerAutoSave();
  }

  onDropInPart(event: CdkDragDrop<string>, sectionId: string): void {
    this.reorder(() => {
      const list = this.partQuestions(sectionId);
      moveItemInArray(list, event.previousIndex, event.currentIndex);
      this.questions = this.sections.flatMap(s => s.id === sectionId ? list : this.partQuestions(s.id));
    });
    this.refreshValidationIssues();
    this.triggerAutoSave();
  }

  // ───────────── Conditions ("show only if…") ─────────────

  private canDecide(q: QuestionItem): boolean {
    return q.type === 'yes-no' || q.type === 'multiple-choice';
  }

  /** Earlier yes/no or choice questions a question may depend on. */
  sourcesBefore(q: QuestionItem): QuestionItem[] {
    return this.questions.slice(0, this.questions.indexOf(q)).filter(item => this.canDecide(item));
  }

  /** Questions of the earlier parts a part may depend on. */
  sourcesBeforePart(part: SectionItem): QuestionItem[] {
    const earlier = new Set(this.sections.slice(0, this.sections.indexOf(part)).map(s => s.id));
    return this.questions.filter(q => earlier.has(q.sectionId ?? '') && this.canDecide(q));
  }

  sourceOf(holder: QuestionItem | SectionItem): QuestionItem | undefined {
    const id = holder.condition?.questionId;
    return id ? this.questions.find(q => q.id === id) : undefined;
  }

  /** Its question is no longer one it may depend on (moved below it, or into a later part). */
  isConditionMisplaced(holder: QuestionItem | SectionItem, sources: QuestionItem[]): boolean {
    const source = this.sourceOf(holder);
    return !!source && !sources.includes(source);
  }

  /** Questions and parts shown or hidden by this question's answer. */
  dependentsOf(q: QuestionItem): Array<QuestionItem | SectionItem> {
    return [...this.questions, ...this.sections].filter(holder => holder.condition?.questionId === q.id);
  }

  /** "Q4, Partie 3". */
  dependentNames(holders: Array<QuestionItem | SectionItem>): string {
    return holders.map(holder => {
      const index = this.questions.indexOf(holder as QuestionItem);
      if (index >= 0) return `Q${index + 1}`;
      const part = holder as SectionItem;
      return part.title?.trim()
        || this.translate.instant('CHECKIN_PART_DEFAULT_TITLE', { number: this.sections.indexOf(part) + 1 });
    }).join(', ');
  }

  private misplacedConditions(): Array<QuestionItem | SectionItem> {
    return [
      ...this.questions.filter(q => this.isConditionMisplaced(q, this.sourcesBefore(q))),
      ...this.sections.filter(s => this.isConditionMisplaced(s, this.sourcesBeforePart(s))),
    ];
  }

  /** Runs a reordering; when it puts a condition before its question, says so and offers to undo it. */
  private reorder(move: () => void): void {
    const order = this.questions.map(q => ({ id: q.id, sectionId: q.sectionId ?? null }));
    const sectionIds = this.sections.map(s => s.id);
    const alreadyMisplaced = new Set(this.misplacedConditions().map(holder => holder.id));
    move();
    const broken = this.misplacedConditions().filter(holder => !alreadyMisplaced.has(holder.id));
    if (!broken.length) return;
    clearTimeout(this.moveNoticeTimer);
    this.moveNotice = { names: this.dependentNames(broken), order, sectionIds };
    this.moveNoticeTimer = setTimeout(() => (this.moveNotice = null), 10000);
  }

  undoMove(): void {
    const notice = this.moveNotice;
    if (!notice) return;
    const questionsById = new Map(this.questions.map(q => [q.id, q]));
    const kept = new Set(notice.order.map(item => item.id));
    this.questions = [
      ...notice.order
        .filter(item => questionsById.has(item.id))
        .map(item => ({ ...questionsById.get(item.id)!, sectionId: item.sectionId })),
      ...this.questions.filter(q => !kept.has(q.id)),
    ];
    const sectionsById = new Map(this.sections.map(s => [s.id, s]));
    this.sections = [
      ...notice.sectionIds.filter(id => sectionsById.has(id)).map(id => sectionsById.get(id)!),
      ...this.sections.filter(s => !notice.sectionIds.includes(s.id)),
    ];
    this.keepPageOrder();
    this.closeMoveNotice();
    this.refreshValidationIssues();
    this.triggerAutoSave();
  }

  closeMoveNotice(): void {
    clearTimeout(this.moveNoticeTimer);
    this.moveNotice = null;
  }

  startCondition(holder: QuestionItem | SectionItem, sources: QuestionItem[]): void {
    // The closest earlier question is the most likely one.
    holder.condition = { questionId: sources[sources.length - 1]?.id ?? null, yes: null, optionIds: [] };
    this.triggerAutoSave();
  }

  setConditionSource(holder: QuestionItem | SectionItem, questionId: string): void {
    holder.condition = { questionId, yes: null, optionIds: [] };
    this.triggerAutoSave();
  }

  setConditionYes(holder: QuestionItem | SectionItem, yes: boolean): void {
    if (!holder.condition) return;
    holder.condition.yes = yes;
    this.refreshValidationIssues();
    this.triggerAutoSave();
  }

  isConditionOption(holder: QuestionItem | SectionItem, source: QuestionItem, index: number): boolean {
    const id = source.optionIds?.[index];
    return !!id && !!holder.condition?.optionIds.includes(id);
  }

  toggleConditionOption(holder: QuestionItem | SectionItem, source: QuestionItem, index: number): void {
    if (!holder.condition) return;
    source.optionIds = source.optionIds || [];
    if (!source.optionIds[index]) source.optionIds[index] = this.newId('opt');
    const id = source.optionIds[index];
    const ids = holder.condition.optionIds;
    holder.condition.optionIds = ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id];
    this.refreshValidationIssues();
    this.triggerAutoSave();
  }

  clearCondition(holder: QuestionItem | SectionItem): void {
    holder.condition = null;
    this.refreshValidationIssues();
    this.triggerAutoSave();
  }

  /** "Partie 2 · Si Q3 = Oui": a short reading of a condition, for the preview. */
  conditionSummary(holder: QuestionItem | SectionItem): string {
    const source = this.sourceOf(holder);
    if (!source || !holder.condition) return '';
    const answers = source.type === 'yes-no'
      ? (holder.condition.yes == null ? '' : this.translate.instant(holder.condition.yes ? 'YES' : 'NO'))
      : (source.options ?? [])
          .filter((_, i) => holder.condition!.optionIds.includes(source.optionIds?.[i] ?? ''))
          .join(' / ');
    return this.translate.instant('CHECKIN_CONDITION_SUMMARY', { number: this.displayNumber(source), answers });
  }

  onQuestionChange(): void {
    this.triggerAutoSave();
  }

  /** Choice: one answer, or several (each ticked answer counts for a « show only if »). */
  setMultiple(q: QuestionItem, multiple: boolean): void {
    if (!!q.multiple === multiple) return;
    q.multiple = multiple;
    this.triggerAutoSave();
  }

  /** Rating: 5 stars or a score from 1 to 10. */
  setScale(q: QuestionItem, max: 5 | 10): void {
    if ((q.maxStars ?? 5) === max) return;
    q.maxStars = max;
    this.refreshValidationIssues();
    this.triggerAutoSave();
  }

  /** Number: « Enregistrer dans les mensurations » (none, weight or waist). */
  readonly measurementChoices: ReadonlyArray<{ id: CheckinMeasurement | null; label: string }> = [
    { id: null, label: 'CHECKIN_MEASUREMENT_NONE' },
    { id: 'BODYWEIGHT', label: 'CHECKIN_MEASUREMENT_BODYWEIGHT' },
    { id: 'WAIST', label: 'CHECKIN_MEASUREMENT_WAIST' },
  ];

  setMeasurement(q: QuestionItem, value: CheckinMeasurement | null): void {
    const next = value && CHECKIN_MEASUREMENTS.includes(value) ? value : null;
    if ((q.measurement ?? null) === next) return;
    q.measurement = next;
    this.triggerAutoSave();
  }

  /** The poses a photo question asks for (each one optional for the client). */
  readonly photoPoses = ['CHECKIN_POSE_FRONT', 'CHECKIN_POSE_SIDE', 'CHECKIN_POSE_BACK'];
  readonly oneToTen = Array.from({ length: 10 }, (_, i) => i + 1);

  addOption(q: QuestionItem): void {
    q.options = q.options || [];
    q.optionIds = q.optionIds || [];
    q.options.push('');
    q.optionIds[q.options.length - 1] = this.newId('opt');
    this.triggerAutoSave();
  }

  async removeOption(q: QuestionItem, index: number): Promise<void> {
    const optionId = q.optionIds?.[index];
    const users = optionId ? this.dependentsOf(q).filter(holder => holder.condition!.optionIds.includes(optionId)) : [];
    if (users.length) {
      const confirmed = await this.confirmDialog.ask({
        title: 'CONFIRM_ACTION.REMOVE_OPTION_TITLE',
        text: 'CONFIRM_ACTION.REMOVE_OPTION_TEXT',
        params: { names: this.dependentNames(users) },
        confirm: 'DELETE',
        icon: 'trash-2',
      });
      // The options may have changed while the question was open: the option is found again.
      index = confirmed && optionId ? (q.optionIds?.indexOf(optionId) ?? -1) : -1;
      if (index < 0) return;
    }
    q.options = q.options || [];
    q.options.splice(index, 1);
    const [removedId] = q.optionIds?.splice(index, 1) ?? [];
    // Conditions on this option forget it.
    if (removedId) {
      [...this.questions, ...this.sections].forEach(holder => {
        if (holder.condition?.questionId === q.id) {
          holder.condition.optionIds = holder.condition.optionIds.filter(id => id !== removedId);
        }
      });
    }
    this.refreshValidationIssues();
    this.triggerAutoSave();
  }

  trackById = (_: number, q: QuestionItem) => q.id;
  trackByOptionIndex = (index: number, _opt: string) => index;
  trackByDay = (_: number, day: string) => day;

  private toQuestionTypeBE(t: QuestionType): QuestionTypeBE {
    switch (t) {
      case 'multiple-choice':
        return 'MULTIPLE_CHOICE';
      case 'yes-no':
        return 'YES_NO';
      case 'star-rating':
        return 'STAR_RATING';
      case 'date':
        return 'DATE';
      case 'progress-photo':
        return 'PHOTO';
      case 'scale':
      case 'input-text':
      case 'long-text':
      case 'number':
      case 'opinion-rating':
      case 'signature':
      case 'media':
      default:
        return 'TEXT';
    }
  }

  /** The back stores long answers and numbers as TEXT with a format. */
  private toTextFormat(t: QuestionType): 'LONG' | 'NUMBER' | null {
    return t === 'long-text' ? 'LONG' : t === 'number' ? 'NUMBER' : null;
  }

  private toQuestionTypeUI(t: string, textFormat?: string | null): QuestionType {
    if (t === 'TEXT' && textFormat === 'LONG') return 'long-text';
    if (t === 'TEXT' && textFormat === 'NUMBER') return 'number';
    switch (t) {
      case 'MULTIPLE_CHOICE':
        return 'multiple-choice';
      case 'YES_NO':
        return 'yes-no';
      case 'STAR_RATING':
        return 'star-rating';
      case 'DATE':
        return 'date';
      case 'PHOTO':
        return 'progress-photo';
      case 'TEXT':
      default:
        return 'input-text';
    }
  }

  private toBeBiweeklyWeeks(ui: BiweeklyWeekOption): 'W1_3' | 'W2_4' {
    return ui === '1-3' ? 'W1_3' : 'W2_4';
  }

  private fromBeBiweeklyWeeks(be: 'W1_3' | 'W2_4'): BiweeklyWeekOption {
    return be === 'W1_3' ? '1-3' : '2-4';
  }

  private patchFromBackend(form: FormDetails): void {
    this.lockedForm = !form.clientOnlyFor && this.teamLibrary.locked(form) ? form : null;
    if (this.lockedForm) this.teamLibrary.load();
    this.formTitle = form.title || this.translate.instant('FORM_TITLE');
    this.detailsTitle = form.title || this.translate.instant('FORM_TITLE');
    this.description = form.description ?? '';
    this.showInSignup = !!form.showInSignup;
    this.savedStatus = (form.status as SaveStatus | 'DRAFT' | undefined) ?? null;
    this.loadUsage();

    this.questions = (form.questions ?? [])
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .map(q => ({
        id: q.id || this.newId('q'),
        type: this.toQuestionTypeUI(q.type, q.textFormat),
        text: q.label ?? '',
        isRequired: !!q.required,
        options: (q.options ?? []).map(o => o.label),
        optionIds: (q.options ?? []).map(o => o.id || this.newId('opt')),
        ...(q.type === 'MULTIPLE_CHOICE' && q.multiple ? { multiple: true } : {}),
        ...(q.type === 'STAR_RATING' ? { maxStars: q.maxStars === 10 ? 10 : 5 } : {}),
        ...(q.type === 'TEXT' && q.textFormat === 'NUMBER' && q.measurement && CHECKIN_MEASUREMENTS.includes(q.measurement)
          ? { measurement: q.measurement } : {}),
        sectionId: q.sectionId ?? null,
        condition: this.fromConditionBE(q.condition),
      }));
    this.sections = (form.sections ?? []).map(s => ({
      id: s.id,
      title: s.title ?? '',
      description: s.description ?? '',
      endMessage: s.endMessage ?? '',
      condition: this.fromConditionBE(s.condition),
    }));
    this.keepPageOrder();

    this.scheduleFrequency = null;
    this.dailySelectedDays = [];
    this.weeklySelectedDay = null;
    this.biweeklySelectedDay = null;
    this.monthlyMode = null;
    this.monthlyDay = null;
    this.scheduleTime = '';

    if (form.schedule?.frequency) {
      this.scheduleFrequency = form.schedule.frequency.toLowerCase() as ScheduleFrequency;
      this.scheduleTime = form.schedule.time ?? '09:00';

      if (form.schedule.daysOfWeek?.length) {
        const uiDays = form.schedule.daysOfWeek.map(d => this.fromBeWeekday(d));

        if (this.scheduleFrequency === 'daily') {
          this.dailySelectedDays = uiDays;
        }

        if (this.scheduleFrequency === 'weekly') {
          this.weeklySelectedDay = uiDays[0];
        }

        if (this.scheduleFrequency === 'biweekly') {
          this.biweeklySelectedDay = uiDays[0];
        }
      }

      if (form.schedule.biweeklyWeeks) {
        this.biweeklyWeekOption = this.fromBeBiweeklyWeeks(form.schedule.biweeklyWeeks);
      }

      if (form.schedule.monthlyMode) {
        this.monthlyMode = form.schedule.monthlyMode.toLowerCase() as MonthlyMode;
      }

      if (this.scheduleFrequency === 'monthly') {
        this.monthlyDay = form.schedule.monthlyMode === 'START'
          ? 1
          : form.schedule.monthlyMode === 'END'
            ? 31
            : form.schedule.monthlyDay ?? null;
      }
    }
  }

  private toBeWeekday(d: string): string {
    const map: Record<string, string> = {
      Mon: 'MON',
      Tue: 'TUE',
      Wed: 'WED',
      Thu: 'THU',
      Fri: 'FRI',
      Sat: 'SAT',
      Sun: 'SUN',
    };

    return map[d] ?? 'MON';
  }

  private fromBeWeekday(d: string): string {
    const map: Record<string, string> = {
      MON: 'Mon',
      TUE: 'Tue',
      WED: 'Wed',
      THU: 'Thu',
      FRI: 'Fri',
      SAT: 'Sat',
      SUN: 'Sun',
    };

    return map[d] ?? 'Mon';
  }

  private fromConditionBE(condition?: ShowConditionBE | null): ConditionItem | null {
    if (!condition?.questionId) return null;
    return { questionId: condition.questionId, yes: condition.yes ?? null, optionIds: [...(condition.optionIds ?? [])] };
  }

  /** A condition still being chosen is saved as is in a draft; publishing checks it is complete. */
  private toConditionBE(condition?: ConditionItem | null): ShowConditionBE | null {
    if (!condition?.questionId) return null;
    return { questionId: condition.questionId, yes: condition.yes ?? null, optionIds: condition.optionIds };
  }

  private buildPayload(status: SaveStatus = 'UNSAVED'): any {
    const title = this.detailsTitle?.trim() || this.formTitle?.trim() || this.translate.instant('FORM_TITLE');

    const questionsBE: QuestionBE[] = this.questions.map((q, idx) => ({
      id: q.id,
      type: this.toQuestionTypeBE(q.type),
      label: q.text ?? '',
      required: !!q.isRequired,
      order: idx,
      textFormat: this.toTextFormat(q.type),
      options: q.type === 'multiple-choice'
        ? (q.options ?? []).map((label, optionIndex) => ({
          id: q.optionIds?.[optionIndex] || `${q.id}-opt-${optionIndex}`,
          label: label ?? ''
        }))
        : [],
      ...(q.type === 'multiple-choice' && q.multiple ? { multiple: true } : {}),
      ...(q.type === 'star-rating' ? { maxStars: q.maxStars === 10 ? 10 : 5 } : {}),
      ...(q.type === 'number' && q.measurement ? { measurement: q.measurement } : {}),
      sectionId: q.sectionId ?? null,
      condition: this.toConditionBE(q.condition),
    }));

    const payload: any = {
      title,
      description: this.description ?? '',
      questions: questionsBE,
      // This editor knows photos, several answers, 1–10 and measurements: the server need not protect them (2026-12-03).
      editorVersion: 2,
      sections: this.sections.map(s => ({
        id: s.id,
        title: s.title?.trim() ?? '',
        description: s.description?.trim() ?? '',
        endMessage: s.endMessage?.trim() ?? '',
        condition: this.toConditionBE(s.condition),
      })),
      status,
      // « Quand ? » is asked when the check-in is sent (2026-12-22): no schedule sent, the server keeps the old one
      // as it is (the series already planned have their own copy).
    };

    if (this.fromProfile && !this.addToLibrary && this.clientIdFromProfile) {
      payload.clientOnlyFor = this.clientIdFromProfile;
    } else {
      payload.showInSignup = !!this.showInSignup;
    }

    return payload;
  }

  private loadUsage(): void {
    if (!this.isSaved || !this.formId) return;
    this.api.getUsage(this.formId)
      .pipe(takeUntil(this.destroy$), catchError(() => of(null)))
      .subscribe(usage => (this.usage = usage));
  }

  get reachesClients(): boolean {
    return (this.usage?.clients ?? 0) > 0;
  }

  /** e.g. "lun. 24 nov., 09:00" in the coach's language and time zone. */
  usageDate(iso: string | null | undefined): string {
    if (!iso) return '';
    const lang = this.translate.currentLang || this.translate.getDefaultLang() || 'fr';
    return new Intl.DateTimeFormat(intlLocale(lang, 'en', 'fr'), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
      .format(new Date(iso));
  }

  /** The singular or plural key: ngx-translate has no plural rules. */
  plural(key: string, count: number, params: Record<string, unknown> = {}): string {
    return this.translate.instant(`${key}_${count === 1 ? 'ONE' : 'MANY'}`, { count, ...params });
  }

  /** After saving a check-in in use: who gets this version, and when. */
  private announceSavedVersion(usage: FormUsage | null): void {
    if (!usage) return;
    if (usage.scheduledClients > 0 && usage.nextSendAt) {
      this.toastr.success(this.plural('CHECKIN_SAVED_NEXT', usage.scheduledClients, { date: this.usageDate(usage.nextSendAt) }));
    } else if (usage.openCheckins > 0) {
      this.toastr.success(this.plural('CHECKIN_SAVED_OPEN', usage.openCheckins));
    }
  }

  /** « Dupliquer » on a model that opens read only: the copy is the assistant's, it opens in this editor. */
  duplicateLocked(): void {
    if (!this.lockedForm || this.duplicating) return;
    this.duplicating = true;
    const title = `${this.lockedForm.title || this.translate.instant('FORM_TITLE')} (${this.translate.instant('COPY')})`;
    const status: SaveStatus = this.lockedForm.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT';
    this.api.createForm({ ...this.buildPayload(status), title, showInSignup: false })
      .pipe(takeUntil(this.destroy$), finalize(() => (this.duplicating = false)))
      .subscribe({
        next: (copy) => {
          this.toastr.success(this.translate.instant('ASSIGN_FLOW.DUPLICATED'));
          // Through the list: the editor of this route reads its check-in once, on opening.
          void this.router.navigateByUrl('/forms', { skipLocationChange: true })
            .then(() => this.router.navigate(copy?.id ? ['/forms', copy.id, 'edit'] : ['/forms']));
        },
        error: () => this.toastr.error(this.translate.instant('DUPLICATE_FORM_ERROR')),
      });
  }

  saveForm(): void {
    if (this.lockedForm || this.teamReadOnly) return;
    this.hasPublishAttempted = true;
    this.refreshValidationIssues();

    if (this.validationIssues.length > 0) {
      this.showValidationSummary = true;
      return;
    }

    const payload = this.buildPayload('PUBLISHED');
    // Only an edit of a check-in already in use is announced (a new one reaches nobody yet).
    const usageBefore = this.isSaved ? this.usage : null;

    this.isSaving = true;
    this.pendingChanges = false;

    const returnTo = this.route.snapshot.queryParamMap.get('returnTo');
    const clientId = this.route.snapshot.queryParamMap.get('clientId');

    const req$ = this.formId
      ? this.api.updateForm(this.formId, payload)
      : this.api.createForm(payload);

    req$
      .pipe(finalize(() => (this.isSaving = false)))
      .subscribe({
        next: (created: any) => {
          const createdId = created?.id ?? created?.formId ?? this.formId ?? null;
          this.announceSavedVersion(usageBefore);

          if (returnTo === 'client-profile' && clientId && createdId) {
            this.router.navigate(['/clients/profil-client/', clientId], {
              queryParams: {
                tab: 'checkins',
                openAssign: 1,
                preselectFormId: createdId
              },
              queryParamsHandling: 'merge'
            });
            return;
          }

          if (returnTo === 'dashboard') {
            this.router.navigate(['/coach-dashboard'], {
              state: {
                assignAfterCreate: {
                  type: 'checkin',
                  item: created,
                },
              },
            });
            return;
          }

          // A check-in started here (« Nouveau »): the list offers to assign it (Settings › Préférences, 2026-12-09).
          const isNew = !this.route.snapshot.paramMap.get('id');
          this.router.navigate(['/forms'], {
            queryParams: { tab: 'active' },
            ...(isNew && createdId ? { state: { assignAfterCreate: { type: 'checkin', item: created } } } : {}),
          });
        },
        error: (err) => {
          this.pendingChanges = true;
          console.error(err);
          this.toastr.error(this.translate.instant('SAVE_FORM_ERROR'));
        }
      });
  }

  /** Switch on: every Monday at 09:00, so the coach only adjusts. Switch off: no automatic sending. */
  toggleAutoSend(on: boolean): void {
    if (on) {
      this.setScheduleFrequency('weekly');
      this.weeklySelectedDay = 'Mon';
      this.scheduleTime = this.scheduleTime || '09:00';
    } else {
      this.scheduleFrequency = null;
      this.dailySelectedDays = [];
      this.weeklySelectedDay = null;
      this.biweeklySelectedDay = null;
      this.monthlyMode = null;
      this.monthlyDay = null;
      this.scheduleTime = '';
    }
    this.refreshValidationIssues();
    this.triggerAutoSave();
  }

  setScheduleFrequency(freq: ScheduleFrequency): void {
    if (this.scheduleFrequency === freq) return;

    this.scheduleFrequency = freq;
    this.dailySelectedDays = [];
    this.weeklySelectedDay = null;
    this.biweeklySelectedDay = null;
    this.monthlyMode = null;
    this.monthlyDay = null;

    this.triggerAutoSave();
  }

  setBiweeklyWeek(option: BiweeklyWeekOption): void {
    this.biweeklyWeekOption = option;
    this.triggerAutoSave();
  }

  setMonthlyMode(mode: MonthlyMode): void {
    this.monthlyMode = mode;
    this.triggerAutoSave();
  }

  get daySectionTitle(): string {
    if (this.scheduleFrequency === 'weekly' || this.scheduleFrequency === 'biweekly') return 'DAY_OF_WEEK';
    return '';
  }

  isDayActive(day: string): boolean {
    switch (this.scheduleFrequency) {
      case 'daily':
        return this.dailySelectedDays.includes(day);
      case 'weekly':
        return this.weeklySelectedDay === day;
      case 'biweekly':
        return this.biweeklySelectedDay === day;
      default:
        return false;
    }
  }

  onDayClick(day: string): void {
    switch (this.scheduleFrequency) {
      case 'daily':
        this.dailySelectedDays = this.dailySelectedDays.includes(day)
          ? this.dailySelectedDays.filter(d => d !== day)
          : [...this.dailySelectedDays, day];
        break;
      case 'weekly':
        this.weeklySelectedDay = day;
        break;
      case 'biweekly':
        this.biweeklySelectedDay = day;
        break;
    }

    this.triggerAutoSave();
  }

  isQuestionIncomplete(question: QuestionItem, index: number): boolean {
    return !isQuestionValid(question, index);
  }

  hasValidationError(targetId: string): boolean {
    return this.validationIssues.some(issue => issue.targetId === targetId);
  }

  closeValidationSummary(): void {
    this.showValidationSummary = false;
  }

  focusValidationIssue(issue: CheckInValidationIssue): void {
    this.showValidationSummary = false;

    setTimeout(() => {
      const target = document.getElementById(issue.targetId);
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (target instanceof HTMLElement) {
        target.focus({ preventScroll: true });
      }
    });
  }

  private refreshValidationIssues(): void {
    if (!this.hasPublishAttempted) return;

    // « Quand ? » is asked when the check-in is sent (2026-12-22): the editor no longer checks a rhythm.
    this.validationIssues = validateCheckInForm(this.questions, {
      frequency: null,
      sendTime: this.scheduleTime,
      weeklyDay: this.weeklySelectedDay,
      biweeklyDay: this.biweeklySelectedDay,
      monthlyDay: this.monthlyDay,
    }).concat(validateCheckInParts(this.sections, this.questions));

    if (this.validationIssues.length === 0) {
      this.showValidationSummary = false;
    }
  }

  ordinal(n: number): string {
    if (this.translate.currentLang === 'fr') return `${n}${n === 1 ? 'er' : 'e'}`;
    const v = n % 100;
    if (v >= 11 && v <= 13) return `${n}th`;

    switch (n % 10) {
      case 1:
        return `${n}st`;
      case 2:
        return `${n}nd`;
      case 3:
        return `${n}rd`;
      default:
        return `${n}th`;
    }
  }

  uiTypeLabel(t: QuestionType): string {
    switch (t) {
      case 'multiple-choice':
        return 'MULTIPLE_CHOICE_LABEL';
      case 'yes-no':
        return 'YES_NO_LABEL';
      case 'star-rating':
        return 'RATING_SCALE_LABEL';
      case 'scale':
        return 'SCALE_LABEL';
      case 'date':
        return 'DATE';
      case 'input-text':
        return 'SHORT_ANSWER_LABEL';
      case 'long-text':
        return 'LONG_ANSWER_LABEL';
      case 'number':
        return 'NUMBER_LABEL';
      case 'progress-photo':
        return 'PHOTO_QUESTION_LABEL';
      default:
        return 'QUESTION';
    }
  }
}
