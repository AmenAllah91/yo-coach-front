import { WriteActionDirective } from 'app/shared/subscription/write-action.directive';
import { ToastService } from 'app/service/toast.service';
import { CommonModule } from '@angular/common';
import { Component, EventEmitter, HostListener, Input, OnChanges, Output, SimpleChanges, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { FeatherModule } from 'angular-feather';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { catchError, concatMap, finalize, map, switchMap } from 'rxjs/operators';
import { Observable, from, of } from 'rxjs';
import { TaskOtherClientsComponent } from './task-other-clients.component';
import { PickedClient, SendResult, namesLine, sendSummary } from './task-several-clients.rules';
import { ClientTaskPayload, ClientTasksService, ClientTaskType, HabitPayload, HabitTemplate, HabitUnit, TaskCalendarItem, TaskCalendarResponse, TaskRepeat } from 'app/service/client-tasks.service';
import { ProgressPose } from 'app/components/progress-pictures-module/add-progress-picture-modal/add-progress-picture-modal.component';
import { MANUAL_MEASUREMENT_TYPES, MeasurementTypeItem } from 'app/models/measurement-type.model';
import { Form, FormsApiService } from 'app/components/forms/services/forms-api.service';
import { SectionLoaderComponent } from '@shared/components/section-loader/section-loader.component';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';
import { AuthorTagComponent } from '@shared/components/team-library/author-tag.component';
import { TeamLibraryService } from 'app/service/team-library.service';

type TaskKind = 'general' | 'progress' | 'metrics' | 'form' | 'habit';
type TaskStatus = 'done' | 'missed' | 'upcoming';
type ModalStep = 'type' | 'habits' | 'custom' | 'general' | 'progress' | 'metrics' | 'form';
type WeeksShown = 1 | 2 | 4;
interface CalendarTask {
  id: string; occurrence: string; title: string; subtitle: string; kind: TaskKind; icon: string; status: TaskStatus; goalValue?: number; unit?: string; source: TaskCalendarItem;
  /** Client progress task: poses the client must upload in Progress Pictures. */
  poses?: ProgressPose[];
  /** Body metrics task: Measurements module types the client must record. */
  measurements?: string[];
  /** Just created, the server is saving it (shown greyed, not clickable). */
  pending?: boolean;
}
interface CalendarDay { date: Date; key: string; isToday: boolean; isPast: boolean; tasks: CalendarTask[]; }
interface TaskMenu { day: CalendarDay; task: CalendarTask; top: number; left: number; }
interface TaskTypeOption { kind: TaskKind; icon: string; titleKey: string; descriptionKey: string; examplesKey: string; }
/**
 * A ready-made habit (2026-12-23): its name in the coach's language, and the same 12 habits, goals and days as the
 * coach app (they were in English, and « 3 times a week » created a habit for every day).
 */
interface HabitPreset { key: string; name: string; goal: string; icon: string; tone: string; value: number; unit: string; customUnitKey?: string; days?: string[]; }
type HabitPresetDef = Omit<HabitPreset, 'name' | 'goal'>;
const PRESETS: Record<string, HabitPresetDef> = {
  WATER: { key: 'WATER', icon: 'droplets', tone: 'sky', value: 8, unit: 'CUSTOM', customUnitKey: 'TASKS_PRESET_UNIT_GLASSES' },
  LOG_MEALS: { key: 'LOG_MEALS', icon: 'utensils', tone: 'amber', value: 3, unit: 'TIMES' },
  WALK: { key: 'WALK', icon: 'footprints', tone: 'green', value: 8000, unit: 'STEPS' },
  SLEEP: { key: 'SLEEP', icon: 'moon', tone: 'violet', value: 8, unit: 'HOURS' },
  CARDIO: { key: 'CARDIO', icon: 'heart-pulse', tone: 'rose', value: 30, unit: 'MINUTES', days: ['MONDAY', 'WEDNESDAY', 'FRIDAY'] },
  VEGETABLES: { key: 'VEGETABLES', icon: 'salad', tone: 'green', value: 3, unit: 'SERVINGS' },
  MORNING_RUN: { key: 'MORNING_RUN', icon: 'person-standing', tone: 'orange', value: 20, unit: 'MINUTES' },
  STRETCHING: { key: 'STRETCHING', icon: 'accessibility', tone: 'sky', value: 10, unit: 'MINUTES' },
  YOGA: { key: 'YOGA', icon: 'flower-2', tone: 'violet', value: 20, unit: 'MINUTES', days: ['TUESDAY', 'THURSDAY'] },
  FRUITS: { key: 'FRUITS', icon: 'apple', tone: 'rose', value: 2, unit: 'SERVINGS' },
  PROTEIN: { key: 'PROTEIN', icon: 'fish', tone: 'sky', value: 3, unit: 'SERVINGS' },
  VITAMINS: { key: 'VITAMINS', icon: 'pill', tone: 'amber', value: 1, unit: 'TIMES' },
};
const PRESET_GROUPS: { titleKey: string; keys: string[] }[] = [
  { titleKey: 'TASKS_HABITS_POPULAR', keys: ['WATER', 'LOG_MEALS', 'WALK', 'SLEEP', 'CARDIO', 'VEGETABLES'] },
  { titleKey: 'TASKS_HABITS_EXERCISE', keys: ['MORNING_RUN', 'WALK', 'STRETCHING', 'CARDIO', 'YOGA'] },
  { titleKey: 'TASKS_HABITS_NUTRITION', keys: ['WATER', 'VEGETABLES', 'FRUITS', 'PROTEIN', 'VITAMINS', 'LOG_MEALS'] },
];
interface HabitCategory { titleKey: string; habits: HabitPreset[]; }
/** Fields shared by the client progress and body metrics forms, the ones the Tasks backend stores. */
interface TaskRequestForm { title: string; note: string; date: string; reminder: boolean; reminderTime: string; allowComments: boolean; }
/** Existing coach form offered in the "Form" task step. `frequency` is set when the form already has a Schedule. */
interface FormOption { id: string; name: string; questionCount: number | null; frequency: string | null; }

const KIND_ICON: Record<TaskKind, string> = { general: 'list-checks', progress: 'camera', metrics: 'activity', form: 'clipboard-list', habit: 'repeat' };
const TYPE_TO_KIND: Record<ClientTaskType, TaskKind> = { GENERAL: 'general', CLIENT_PROGRESS: 'progress', BODY_METRICS: 'metrics', FORM: 'form' };
const KIND_TO_TYPE: Partial<Record<TaskKind, ClientTaskType>> = { general: 'GENERAL', progress: 'CLIENT_PROGRESS', metrics: 'BODY_METRICS', form: 'FORM' };
const WEEK_DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];

@Component({ selector: 'app-client-tasks-tab', standalone: true, imports: [WriteActionDirective, CommonModule, FormsModule, TranslateModule, FeatherModule, SectionLoaderComponent, TaskOtherClientsComponent, AuthorTagComponent], templateUrl: './client-tasks-tab.component.html', styleUrls: ['./client-tasks-tab.component.scss'] })
export class ClientTasksTabComponent implements OnChanges {
  @Input() clientId = '';
  @Input() archived = false;
  private canCoach(): boolean {
    if (!this.archived) return true;
    this.toast.error(this.translate.instant('ARCHIVED_CLIENT_NOTICE'));
    return false;
  }
  @Input() clientName = '';
  /** « Assigner à plusieurs clients » (2026-12-09): the other clients ticked in the creation window. */
  otherClients: PickedClient[] = [];
  /** Sending to the other clients, one after the other; failed: the ones who did not get it (to try again). */
  several: { total: number; done: number; running: boolean; failed: PickedClient[]; ok: number } | null = null;
  private severalRequest: ((clientId: string) => Observable<unknown>) | null = null;
  /** « Envoyer un check-in »: check-ins are sent from their own list (2026-12-09), not as a task. */
  @Output() sendCheckin = new EventEmitter<void>();
  readonly today = startOfDay(new Date());
  weeksShown: WeeksShown = 2;
  rangeStart = mondayOf(this.today);
  days: CalendarDay[] = [];
  summary = { completionPercent: 0, done: 0, missed: 0, upcoming: 0 };
  loading = false;
  /** The calendar arrived once: the section loader shows before, the grid after (also while changing weeks). */
  loaded = false;
  private expandedDays = new Set<string>();
  taskMenu: TaskMenu | null = null;
  editing = false;
  private editingId: string | null = null;
  private readonly menuWidth = 184;
  modalStep: ModalStep | null = null;
  modalDate: Date = this.today;
  selectedTaskType: ClientTaskType = 'GENERAL';
  habitSearch = '';
  habit = this.emptyHabitForm();
  advancedOpen = false;
  generalTask = this.emptyGeneralTaskForm();
  progressTask = this.emptyProgressTaskForm();
  readonly progressPoses: ProgressPose[] = ['FRONT', 'SIDE', 'BACK'];
  metricsTask = this.emptyMetricsTaskForm();
  /** Types added through "Add measurement": they stay listed next to the first ones once added. */
  private addedMeasurements = new Set<string>();
  measurementPickerOpen = false;
  private readonly shownMeasurementCount = 5;
  forms: FormOption[] = [];
  formSearch = '';
  formsLoading = false;
  formsError = false;
  formAssignError = false;
  taskSaving = false;
  taskSaveError = '';
  /** The calendar could not be read: said instead of empty days (which would look like « nothing planned »). */
  calendarError = false;
  readonly weekOptions: WeeksShown[] = [1, 2, 4];
  /** Mon … Sun initials in the coach's language (they were English letters). 2026-12-07 was a Monday. */
  get weekdayInitials(): string[] {
    const lang = this.translate.currentLang || 'fr';
    let format: Intl.DateTimeFormat;
    try { format = new Intl.DateTimeFormat(lang, { weekday: 'narrow' }); } catch { format = new Intl.DateTimeFormat('fr', { weekday: 'narrow' }); }
    const initials = Array.from({ length: 7 }, (_, i) => format.format(new Date(2026, 11, 7 + i, 12)));
    if (initials.join() !== this.initials.join()) this.initials = initials;
    return this.initials;
  }
  private initials: string[] = [];
  readonly units = ['TIMES', 'MINUTES', 'HOURS', 'LITERS', 'SERVINGS', 'STEPS', 'CUSTOM'];
  readonly nameMax = 90;
  readonly taskTypes: TaskTypeOption[] = [
    { kind: 'general', icon: KIND_ICON.general, titleKey: 'TASKS_TYPE_GENERAL', descriptionKey: 'TASKS_TYPE_GENERAL_DESC', examplesKey: 'TASKS_TYPE_GENERAL_EXAMPLES' },
    { kind: 'progress', icon: KIND_ICON.progress, titleKey: 'TASKS_TYPE_PROGRESS', descriptionKey: 'TASKS_TYPE_PROGRESS_DESC', examplesKey: 'TASKS_TYPE_PROGRESS_EXAMPLES' },
    { kind: 'metrics', icon: KIND_ICON.metrics, titleKey: 'TASKS_TYPE_METRICS', descriptionKey: 'TASKS_TYPE_METRICS_DESC', examplesKey: 'TASKS_TYPE_METRICS_EXAMPLES' },
    // No « Check-in » task any more (2026-12-09): one way to send a check-in, from the Check-ins tab (see sendCheckin).
    // The check-in tasks already sent still show and open as before.
    { kind: 'habit', icon: KIND_ICON.habit, titleKey: 'TASKS_TYPE_HABIT', descriptionKey: 'TASKS_TYPE_HABIT_DESC', examplesKey: 'TASKS_TYPE_HABIT_EXAMPLES' },
  ];
  /** Built in the coach's language each time it is read (the language can change while the page is open). */
  get habitCategories(): HabitCategory[] {
    // Kept while the language and its texts stay the same: the same cards, not new ones at each refresh of the page.
    const stamp = (this.translate.currentLang || '') + '|' + this.translate.instant('TASKS_PRESET_WATER');
    if (stamp !== this.presetStamp) {
      this.presetStamp = stamp;
      this.presetCategories = PRESET_GROUPS.map(group => ({ titleKey: group.titleKey, habits: group.keys.map(key => this.presetOf(PRESETS[key])) }));
    }
    return this.presetCategories;
  }
  private presetStamp = '';
  private presetCategories: HabitCategory[] = [];
  private presetOf(def: HabitPresetDef): HabitPreset {
    const name = this.translate.instant('TASKS_PRESET_' + def.key);
    const unit = def.customUnitKey ? this.translate.instant(def.customUnitKey) : this.translate.instant('TASKS_UNIT_' + def.unit).toLowerCase();
    const value = def.value.toLocaleString(this.translate.currentLang || 'fr');
    const goal = def.days
      ? this.translate.instant('TASKS_PRESET_GOAL_WEEK', { value, unit, count: def.days.length })
      : this.translate.instant('TASKS_PRESET_GOAL_DAY', { value, unit });
    return { ...def, name, goal };
  }

  constructor(private toast: ToastService, private api: ClientTasksService, private translate: TranslateService, private formsApi: FormsApiService, private router: Router, private route: ActivatedRoute, private confirmDialog: ConfirmDialogService) {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
      const date = params.get('date');
      if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
        this.rangeStart = mondayOf(new Date(date + 'T12:00:00'));
        this.refresh();
      }
    });
    this.buildEmptyDays();
  }
  ngOnChanges(changes: SimpleChanges): void { if (changes['clientId'] && this.clientId) this.refresh(); }
  get rangeEnd(): Date { return addDays(this.rangeStart, this.weeksShown * 7 - 1); }
  get weeks(): CalendarDay[][] { const result: CalendarDay[][] = []; for (let i = 0; i < this.days.length; i += 7) result.push(this.days.slice(i, i + 7)); return result; }
  get maxVisible(): number { return this.weeksShown === 1 ? 6 : this.weeksShown === 2 ? 3 : 2; }
  get compactCards(): boolean { return this.weeksShown === 4; }
  get isCurrentRange(): boolean { return this.rangeStart.getTime() === mondayOf(this.today).getTime(); }
  setWeeks(weeks: WeeksShown): void { this.weeksShown = weeks; this.refresh(); }
  shiftRange(direction: 1 | -1): void { this.rangeStart = addDays(this.rangeStart, direction * this.weeksShown * 7); this.refresh(); }
  goToToday(): void { this.rangeStart = mondayOf(this.today); this.refresh(); }
  visibleTasks(day: CalendarDay): CalendarTask[] { return this.expandedDays.has(day.key) ? day.tasks : day.tasks.slice(0, this.maxVisible); }
  hiddenCount(day: CalendarDay): number { return this.expandedDays.has(day.key) ? 0 : Math.max(0, day.tasks.length - this.maxVisible); }
  expandDay(day: CalendarDay): void { this.expandedDays.add(day.key); }
  trackByKey(_: number, day: CalendarDay): string { return day.key; }

  private refreshVersion = 0;
  retryCalendar(): void { this.refresh(); }
  /** silent: after a change, the calendar stays on screen and is replaced when the new one arrives (no flicker). */
  private refresh(silent = false): void {
    if (!silent) this.buildEmptyDays(); if (!this.clientId) return; this.loading = !silent;
    const version = ++this.refreshVersion;
    this.api.calendar(this.clientId, toInputDate(this.rangeStart), toInputDate(this.rangeEnd), true).pipe(finalize(() => { if (version === this.refreshVersion) { this.loading = false; this.loaded = true; } })).subscribe({
      next: response => {
        if (version !== this.refreshVersion) return;
        this.calendarError = false;
        if (silent) this.buildEmptyDays();
        this.applyCalendar(response);
      },
      // Not read: an error with « Réessayer », never empty days that look like « nothing planned ».
      error: () => { if (version === this.refreshVersion) this.calendarError = true; },
    });
  }

  /** Created items shown at once on their days while the server saves them; the silent refresh replaces them. */
  private showPending(title: string, kind: TaskKind, subtitle: string, dates: string[]): string[] {
    const byDate = new Map(this.days.map(day => [day.key, day]));
    const stamp = Date.now();
    return dates.filter(date => byDate.has(date)).map((date, index) => {
      const occurrence = `pending-${stamp}-${index}`;
      byDate.get(date)!.tasks.push({ id: occurrence, occurrence, title, subtitle, kind, icon: KIND_ICON[kind], status: 'upcoming', pending: true, source: {} as TaskCalendarItem });
      return occurrence;
    });
  }

  private dropPending(occurrences: string[]): void {
    this.days.forEach(day => day.tasks = day.tasks.filter(task => !occurrences.includes(task.occurrence)));
  }

  /** Days of the visible range where a new habit occurs (same repeat rules as the server). */
  private habitDates(start: string, end: string | null, repeat: 'DAILY' | 'WEEKLY', weekDays: string[]): string[] {
    return this.days
      .filter(day => day.key >= start && (!end || day.key <= end)
        && (repeat !== 'WEEKLY' || weekDays.includes(WEEK_DAYS[(day.date.getDay() + 6) % 7])))
      .map(day => day.key);
  }

  /** Creation: the modal closes at once and the item shows greyed until the server answers. */
  private createInBackground(request$: import('rxjs').Observable<unknown>, pending: string[]): void {
    this.closeModal();
    request$.subscribe({
      next: () => this.refresh(true),
      error: (error) => {
        this.dropPending(pending);
        const message = typeof error?.error === 'string' ? error.error.trim() : '';
        this.toast.error(message || this.translate.instant('TASK_CREATE_ERROR'));
      },
    });
  }
  private buildEmptyDays(): void {
    this.expandedDays.clear();
    this.days = Array.from({ length: this.weeksShown * 7 }, (_, index) => { const date = addDays(this.rangeStart, index); return { date, key: toInputDate(date), isToday: date.getTime() === this.today.getTime(), isPast: date < this.today, tasks: [] }; });
  }
  private applyCalendar(response: TaskCalendarResponse): void {
    const byDate = new Map(this.days.map(day => [day.key, day]));
    response.items.forEach(item => byDate.get(item.date)?.tasks.push(this.toCalendarTask(item))); this.summary = response.summary;
  }
  private toCalendarTask(item: TaskCalendarItem): CalendarTask {
    const kind: TaskKind = item.itemType === 'HABIT' ? 'habit' : TYPE_TO_KIND[item.taskType || 'GENERAL'];
    // « 2 liters », « 8000 steps » in the coach's language, not the stored code (« 2 LITERS », 2026-12-10).
    const unit = item.unit === 'CUSTOM' ? item.customUnit : item.unit ? this.translate.instant('TASKS_UNIT_' + item.unit).toLowerCase() : '';
    const subtitle = kind === 'habit' ? `${item.goalValue ?? ''} ${unit || ''}`.trim() : this.translate.instant(kind === 'progress' ? 'TASKS_TYPE_PROGRESS' : kind === 'metrics' ? 'TASKS_TYPE_METRICS' : kind === 'form' ? 'TASKS_TYPE_FORM' : 'TASKS_TYPE_GENERAL');
    return { id: item.id, occurrence: item.occurrenceId, title: item.title, subtitle, kind, icon: KIND_ICON[kind], status: item.status.toLowerCase() as TaskStatus, goalValue: item.goalValue, unit: item.unit, source: item, poses: item.requestedPoses, measurements: item.requestedMeasurements };
  }
  toggleTaskMenu(event: MouseEvent, day: CalendarDay, task: CalendarTask): void {
    event.stopPropagation(); if (this.taskMenu?.task.occurrence === task.occurrence) { this.closeTaskMenu(); return; }
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect(); const opensUp = rect.bottom + 138 > window.innerHeight;
    this.taskMenu = { day, task, top: opensUp ? rect.top - 138 : rect.bottom + 6, left: Math.max(8, Math.min(rect.right - this.menuWidth, window.innerWidth - this.menuWidth - 8)) };
  }
  isMenuOpenFor(task: CalendarTask): boolean { return this.taskMenu?.task.occurrence === task.occurrence; }
  closeTaskMenu(): void { this.taskMenu = null; }
  editTask(): void { if (!this.canCoach()) return;
    if (!this.taskMenu) return;
    const { task, day } = this.taskMenu;
    this.closeTaskMenu();
    this.editCalendarTask(day, task);
  }
  editCalendarTask(day: CalendarDay, task: CalendarTask): void { if (!this.canCoach()) return;
    this.closeTaskMenu(); this.modalDate = day.date; this.editing = true; this.editingId = task.id; this.taskSaveError = ''; this.taskSaving = false; const s = task.source;
    if (task.kind === 'habit') {
      this.habit = { name: s.title, instructions: s.instructions || '', icon: task.icon, tone: 'sky', goalValue: s.goalValue ?? null, unit: s.unit || 'TIMES', customUnit: s.customUnit || '', startDate: s.startDate || s.date, endDate: s.endDate || '', repeat: s.repeatType || 'DAILY', repeatDays: WEEK_DAYS.map(d => !!s.weekDays?.includes(d)), reminder: s.reminderEnabled, reminderTime: s.reminderTime || '08:00', allowComments: s.allowClientComment };
      this.modalStep = 'custom';
    } else if (task.kind === 'progress' || task.kind === 'metrics') {
      const saved = { note: s.instructions || '', date: s.date, reminder: s.reminderEnabled, reminderTime: s.reminderTime || '08:00', allowComments: s.allowClientComment };
      if (task.kind === 'progress') {
        this.progressTask = { ...this.emptyProgressTaskForm(), ...saved, title: s.title, poses: [...(task.poses || ['FRONT'])] };
        this.modalStep = 'progress';
      } else {
        this.openMetricsForm({ title: s.title, measurements: [...(task.measurements || ['BODYWEIGHT'])] });
        this.metricsTask = { ...this.metricsTask, ...saved };
      }
    } else {
      this.selectedTaskType = s.taskType || 'GENERAL'; this.generalTask = { title: s.title, instructions: s.instructions || '', date: s.date, reminder: s.reminderEnabled, reminderTime: s.reminderTime || '08:00', allowComments: s.allowClientComment, formId: s.formId || '' };
      if (task.kind === 'form') this.openFormStep(); else this.modalStep = 'general';
    }
    this.advancedOpen = false;
  }
  /** The client stops seeing it at once (a habit: all its days): always asked. */
  /** `following`: a repeated task, this one and the next ones (2026-12-23). */
  async deleteTask(following = false): Promise<void> { if (!this.canCoach()) return;
    if (!this.taskMenu) return; const task = this.taskMenu.task; this.closeTaskMenu();
    const habit = task.kind === 'habit';
    const confirmed = await this.confirmDialog.ask({
      title: habit ? 'CONFIRM_ACTION.DELETE_HABIT_TITLE' : 'CONFIRM_ACTION.DELETE_TASK_TITLE',
      text: habit ? 'CONFIRM_ACTION.DELETE_HABIT_TEXT' : following ? 'CONFIRM_ACTION.DELETE_TASK_FOLLOWING_TEXT' : 'CONFIRM_ACTION.DELETE_TASK_TEXT',
      params: { name: task.title },
      confirm: 'DELETE',
      icon: 'trash-2',
    });
    if (!confirmed) return;
    // Removed at once; the calendar comes back as it was if the server refuses.
    const fromDate = task.source.date;
    this.days.forEach(day => day.tasks = day.tasks.filter(item => item.id !== task.id
      && !(following && task.source.seriesId && item.source.seriesId === task.source.seriesId && item.source.date >= fromDate)));
    (task.kind === 'habit' ? this.api.deleteHabit(task.id) : this.api.deleteTask(task.id, following)).subscribe({
      next: () => this.refresh(true),
      error: () => { this.toast.error(this.translate.instant('TASK_DELETE_ERROR')); this.refresh(true); },
    });
  }
  /**
   * Two buttons (2026-12-23): « + Tâche » shows the task types only, « + Habitude » the habits at once. The « + » of a
   * day still offers both.
   */
  openCreateTask(date?: Date, withHabit = true): void { if (!this.canCoach()) return; this.closeTaskMenu(); this.editing = false; this.editingId = null; this.otherClients = []; this.modalDate = date || this.today; this.typesWithHabit = withHabit; this.habitDirect = false; this.modalStep = 'type'; }
  openCreateHabit(): void { if (!this.canCoach()) return; this.closeTaskMenu(); this.editing = false; this.editingId = null; this.otherClients = []; this.modalDate = this.today; this.habitDirect = true; this.habitSearch = ''; this.loadMyHabits(); this.modalStep = 'habits'; }

  // ---- « Répéter » a task (2026-12-23): one task per date, the client told once ----
  repeatEvery: '' | TaskRepeat = '';
  repeatCount = 4;
  readonly repeatCounts = [2, 3, 4, 5, 6, 8, 10, 12];
  private withRepeat(payload: ClientTaskPayload): ClientTaskPayload {
    return this.editingId || !this.repeatEvery ? payload : { ...payload, repeatEvery: this.repeatEvery, repeatCount: this.repeatCount };
  }
  private repeatedDates(date: string): string[] {
    if (this.editingId || !this.repeatEvery) return [date];
    const first = new Date(date + 'T12:00:00');
    return Array.from({ length: this.repeatCount }, (_, i) => toInputDate(this.repeatEvery === 'MONTH'
      ? new Date(first.getFullYear(), first.getMonth() + i, first.getDate(), 12)
      : addDays(first, i * (this.repeatEvery === 'TWO_WEEKS' ? 14 : 7))));
  }

  // ---- « Mes habitudes » (2026-12-23) ----
  myHabits: HabitTemplate[] = [];
  /** The habits a team shares (2026-12-24): « Créé par Sami »; the ones an assistant may not remove. */
  readonly teamLibrary = inject(TeamLibraryService);
  saveAsMine = false;
  private loadMyHabits(): void {
    this.api.habitTemplates().subscribe({ next: list => this.myHabits = list || [], error: () => this.myHabits = [] });
  }
  get filteredMyHabits(): HabitTemplate[] {
    const term = this.habitSearch.trim().toLowerCase();
    return term ? this.myHabits.filter(h => h.name.toLowerCase().includes(term)) : this.myHabits;
  }
  myHabitGoal(value: HabitTemplate): string {
    const unit = value.unit === 'CUSTOM' ? value.customUnit || '' : this.translate.instant('TASKS_UNIT_' + value.unit).toLowerCase();
    const amount = value.goalValue.toLocaleString(this.translate.currentLang || 'fr');
    return value.repeatType === 'WEEKLY'
      ? this.translate.instant('TASKS_PRESET_GOAL_WEEK', { value: amount, unit, count: value.weekDays.length })
      : this.translate.instant('TASKS_PRESET_GOAL_DAY', { value: amount, unit });
  }
  openMyHabit(value: HabitTemplate): void {
    this.openCustomHabit();
    this.habit.name = value.name; this.habit.instructions = value.instructions || ''; this.habit.goalValue = value.goalValue;
    this.habit.unit = value.unit; this.habit.customUnit = value.customUnit || ''; this.habit.repeat = value.repeatType;
    if (value.repeatType === 'WEEKLY') this.habit.repeatDays = WEEK_DAYS.map(day => value.weekDays.includes(day));
  }
  async removeMyHabit(event: Event, value: HabitTemplate): Promise<void> {
    event.stopPropagation();
    if (!value.id) return;
    const confirmed = await this.confirmDialog.ask({ title: 'TASKS_MY_HABIT_REMOVE_TITLE', text: 'TASKS_MY_HABIT_REMOVE_TEXT', params: { name: value.name }, confirm: 'DELETE', icon: 'trash-2' });
    if (!confirmed) return;
    this.myHabits = this.myHabits.filter(h => h.id !== value.id);
    this.api.deleteHabitTemplate(value.id).subscribe({ error: () => this.loadMyHabits() });
  }

  // ---- Follow-up of the coach (2026-12-23): « 82 % fait » and the streak of today ----
  get hasSummary(): boolean { return this.summary.done + this.summary.missed > 0; }
  streakOf(task: CalendarTask, day: CalendarDay): number { return task.kind === 'habit' && day.isToday ? task.source.streak || 0 : 0; }
  typesWithHabit = true;
  private habitDirect = false;
  get shownTaskTypes(): TaskTypeOption[] { return this.typesWithHabit ? this.taskTypes : this.taskTypes.filter(type => type.kind !== 'habit'); }

  /** « Arrêter » is offered while the habit still has days to come (2026-12-23). */
  canStop(task: CalendarTask): boolean {
    return task.kind === 'habit' && (!task.source.endDate || task.source.endDate >= toInputDate(this.today));
  }
  /** « Arrêter »: no day from today on; the days already lived stay, with their ticks (2026-12-23). */
  async stopHabit(): Promise<void> { if (!this.canCoach()) return;
    if (!this.taskMenu) return; const task = this.taskMenu.task; this.closeTaskMenu();
    const confirmed = await this.confirmDialog.ask({
      title: 'CONFIRM_ACTION.STOP_HABIT_TITLE',
      text: 'CONFIRM_ACTION.STOP_HABIT_TEXT',
      params: { name: task.title },
      confirm: 'TASKS_STOP_HABIT',
      icon: 'pause-circle',
      tone: 'primary',
    });
    if (!confirmed) return;
    this.api.stopHabit(task.id).subscribe({
      next: () => this.refresh(true),
      error: () => { this.toast.error(this.translate.instant('TASK_DELETE_ERROR')); this.refresh(true); },
    });
  }
  chooseTaskType(option: TaskTypeOption): void {
    this.repeatEvery = ''; this.repeatCount = 4;
    if (option.kind === 'habit') { this.habitSearch = ''; this.loadMyHabits(); this.modalStep = 'habits'; return; }
    this.selectedTaskType = KIND_TO_TYPE[option.kind] || 'GENERAL'; this.advancedOpen = false;
    if (option.kind === 'progress') { this.progressTask = this.emptyProgressTaskForm(); this.modalStep = 'progress'; return; }
    if (option.kind === 'metrics') { this.openMetricsForm(); return; }
    this.generalTask = this.emptyGeneralTaskForm();
    if (option.kind === 'form') this.openFormStep(); else this.modalStep = 'general';
  }
  get filteredHabitCategories(): HabitCategory[] { const term = this.habitSearch.trim().toLowerCase(); if (!term) return this.habitCategories; return this.habitCategories.map(c => ({ ...c, habits: c.habits.filter(h => h.name.toLowerCase().includes(term)) })).filter(c => c.habits.length); }
  openCustomHabit(preset?: HabitPreset): void {
    this.habit = this.emptyHabitForm(); if (preset) { this.habit.name = preset.name; this.habit.icon = preset.icon; this.habit.tone = preset.tone; this.habit.goalValue = preset.value ?? null; this.habit.unit = preset.unit || 'TIMES';
      if (preset.customUnitKey) this.habit.customUnit = this.translate.instant(preset.customUnitKey);
      // « 3 times a week »: weekly, on the days of the preset (it was created for every day).
      if (preset.days?.length) { this.habit.repeat = 'WEEKLY'; this.habit.repeatDays = WEEK_DAYS.map(day => preset.days!.includes(day)); } }
    this.advancedOpen = false; this.editing = false; this.editingId = null; this.modalStep = 'custom';
  }
  toggleRepeatDay(index: number): void { this.habit.repeatDays[index] = !this.habit.repeatDays[index]; }
  back(): void {
    if (this.editing) { this.closeModal(); return; }
    // Opened by « + Habitude »: back from the list closes (there is no type chooser behind it).
    if (this.modalStep === 'habits' && this.habitDirect) { this.closeModal(); return; }
    this.modalStep = this.modalStep === 'custom' ? 'habits' : 'type';
  }
  createGeneralTask(): void { if (!this.canCoach()) return;
    if (!this.generalTask.title.trim() || !this.clientId) return;
    const payload: ClientTaskPayload = { clientId: this.clientId, type: this.selectedTaskType, title: this.generalTask.title.trim(), instructions: this.generalTask.instructions.trim(), date: this.generalTask.date, reminderEnabled: this.generalTask.reminder, reminderTime: this.generalTask.reminder ? this.generalTask.reminderTime : undefined, allowClientComment: this.generalTask.allowComments, formId: this.generalTask.formId || undefined };
    if (!this.editingId) {
      const kind = TYPE_TO_KIND[payload.type];
      const repeated = this.withRepeat(payload);
      this.alsoForOtherClients((clientId) => this.api.createTask({ ...repeated, clientId }));
      this.createInBackground(this.api.createTask(repeated), this.showPending(payload.title, kind, this.translate.instant(kind === 'form' ? 'TASKS_TYPE_FORM' : 'TASKS_TYPE_GENERAL'), this.repeatedDates(payload.date)));
      return;
    }
    this.saveEdit(this.api.updateTask(this.editingId, payload));
  }

  /** A change to a task or habit: the window stays open with its button usable again when the server refuses it. */
  private saveEdit(request: Observable<unknown>): void {
    if (this.taskSaving) return;
    this.taskSaving = true;
    this.taskSaveError = '';
    request.pipe(finalize(() => this.taskSaving = false)).subscribe({
      next: () => { this.closeModal(); this.refresh(true); },
      error: () => this.taskSaveError = this.translate.instant('TASKS_SAVE_ERROR'),
    });
  }

  isPoseSelected(pose: ProgressPose): boolean {
    return this.progressTask.poses.includes(pose);
  }

  toggleProgressPose(pose: ProgressPose): void {
    const poses = this.progressTask.poses;
    // Kept in Front / Side / Back order, the order the client uploads them in.
    this.progressTask.poses = poses.includes(pose)
      ? poses.filter((selected) => selected !== pose)
      : this.progressPoses.filter((option) => option === pose || poses.includes(option));
  }

  get canCreateProgressTask(): boolean {
    return !!this.progressTask.title.trim() && this.progressTask.poses.length > 0 && !!this.progressTask.date;
  }

  createProgressTask(): void { if (!this.canCoach()) return;
    if (!this.canCreateProgressTask) return;
    this.saveTaskRequest('CLIENT_PROGRESS', this.progressTask);
  }

  private openMetricsForm(values: { title?: string; measurements?: string[] } = {}): void {
    this.metricsTask = { ...this.emptyMetricsTaskForm(), ...values };
    // Keep any requested type outside the first ones visible, e.g. when editing a task.
    this.addedMeasurements = new Set(this.metricsTask.measurements);
    this.measurementPickerOpen = false;
    this.taskSaving = false;
    this.taskSaveError = '';
    this.advancedOpen = false;
    this.modalStep = 'metrics';
  }

  /** First manual types of the Measurements module, plus the ones added with "Add measurement". */
  get shownMeasurements(): MeasurementTypeItem[] {
    return MANUAL_MEASUREMENT_TYPES.filter(
      (type, index) => index < this.shownMeasurementCount || this.addedMeasurements.has(type.key));
  }

  /** Remaining manual types, offered in the "Add measurement" picker. */
  get otherMeasurements(): MeasurementTypeItem[] {
    const shown = this.shownMeasurements;
    return MANUAL_MEASUREMENT_TYPES.filter((type) => !shown.includes(type));
  }

  isMeasurementSelected(key: string): boolean {
    return this.metricsTask.measurements.includes(key);
  }

  toggleMeasurement(key: string): void {
    const selected = this.metricsTask.measurements;
    // Kept in the Measurements module order.
    this.metricsTask.measurements = selected.includes(key)
      ? selected.filter((selectedKey) => selectedKey !== key)
      : MANUAL_MEASUREMENT_TYPES.map((type) => type.key).filter((typeKey) => typeKey === key || selected.includes(typeKey));
  }

  toggleMeasurementPicker(event: MouseEvent): void {
    event.stopPropagation();
    this.measurementPickerOpen = !this.measurementPickerOpen;
  }

  addMeasurement(key: string): void {
    this.addedMeasurements.add(key);
    if (!this.isMeasurementSelected(key)) this.toggleMeasurement(key);
    this.measurementPickerOpen = false;
  }

  get canCreateMetricsTask(): boolean {
    return !!this.metricsTask.title.trim() && this.metricsTask.measurements.length > 0 && !!this.metricsTask.date;
  }

  createMetricsTask(): void { if (!this.canCoach()) return;
    if (!this.canCreateMetricsTask || this.taskSaving) return;
    this.saveTaskRequest('BODY_METRICS', this.metricsTask);
  }

  /** One-off form task: recurrence is not set here, it stays in the Schedule tab of the form. */
  private openFormStep(): void {
    this.formSearch = '';
    this.formAssignError = false;
    this.modalStep = 'form';
    this.loadForms();
  }

  private loadForms(): void {
    this.formsLoading = true;
    this.formsError = false;
    this.formsApi.getMyFormsPage(0, 50).pipe(finalize(() => this.formsLoading = false)).subscribe({
      next: (page) => this.forms = (page?.content ?? []).filter((form) => form.status !== 'ARCHIVED').map(toFormOption),
      error: () => this.formsError = true,
    });
  }

  get filteredForms(): FormOption[] {
    const term = this.formSearch.trim().toLowerCase();
    return term ? this.forms.filter((form) => form.name.toLowerCase().includes(term)) : this.forms;
  }

  isFormSelected(form: FormOption): boolean {
    return this.generalTask.formId === form.id;
  }

  selectForm(form: FormOption): void {
    this.generalTask.formId = form.id;
    // The task is shown with the form name in the calendar.
    this.generalTask.title = form.name;
    this.formAssignError = false;
  }

  get canAssignForm(): boolean {
    return !!this.generalTask.formId && !!this.generalTask.date;
  }

  assignFormTask(): void {
    if (!this.canAssignForm) return;
    this.formAssignError = false;
    // As when assigning from Check-ins: a draft form is published first so the client can fill it in.
    if (this.editingId) {
      this.formsApi.ensurePublished(this.generalTask.formId).subscribe({
        next: () => this.createGeneralTask(),
        error: () => this.formAssignError = true,
      });
      return;
    }
    // New form task: shown at once; the form is published (if it is a draft) then the task is created.
    const payload: ClientTaskPayload = { clientId: this.clientId, type: 'FORM', title: this.generalTask.title.trim(), instructions: this.generalTask.instructions.trim(), date: this.generalTask.date, reminderEnabled: this.generalTask.reminder, reminderTime: this.generalTask.reminder ? this.generalTask.reminderTime : undefined, allowClientComment: this.generalTask.allowComments, formId: this.generalTask.formId || undefined };
    if (!payload.title || !this.clientId) return;
    const pending = this.showPending(payload.title, 'form', 'Form', [payload.date]);
    this.createInBackground(this.formsApi.ensurePublished(this.generalTask.formId).pipe(switchMap(() => this.api.createTask(payload))), pending);
  }

  createNewForm(): void { if (!this.canCoach()) return;
    this.closeModal();
    this.router.navigate(['/forms/create-form']);
  }

  private saveTaskRequest(type: ClientTaskType, form: TaskRequestForm & { poses?: ProgressPose[]; measurements?: string[] }): void {
    if (!this.clientId) return;
    this.taskSaving = true;
    this.taskSaveError = '';
    const payload: ClientTaskPayload = { clientId: this.clientId, type, title: form.title.trim(), instructions: form.note.trim(), date: form.date, reminderEnabled: form.reminder, reminderTime: form.reminder ? form.reminderTime : undefined, allowClientComment: form.allowComments, requestedPoses: form.poses, requestedMeasurements: form.measurements };
    if (!this.editingId) {
      this.taskSaving = false;
      const kind = TYPE_TO_KIND[type];
      const repeated = this.withRepeat(payload);
      this.alsoForOtherClients((clientId) => this.api.createTask({ ...repeated, clientId }));
      this.createInBackground(this.api.createTask(repeated), this.showPending(payload.title, kind, this.translate.instant(kind === 'progress' ? 'TASKS_TYPE_PROGRESS' : 'TASKS_TYPE_METRICS'), this.repeatedDates(payload.date)));
      return;
    }
    (this.editingId ? this.api.updateTask(this.editingId, payload) : this.api.createTask(payload))
      .pipe(finalize(() => this.taskSaving = false))
      .subscribe({
        next: () => { this.closeModal(); this.refresh(true); },
        error: (error) => {
          const message = typeof error?.error === 'string' ? error.error.trim() : '';
          this.taskSaveError = message || this.translate.instant('TASKS_SAVE_ERROR');
        },
      });
  }

  openNativePicker(event: Event): void {
    const input = event.currentTarget as HTMLInputElement & { showPicker?: () => void };
    if (typeof input.showPicker !== 'function') return;
    try { input.showPicker(); } catch { /* The browser can still use its normal date/time interaction. */ }
  }

  saveHabit(): void { if (!this.canCoach()) return;
    if (!this.clientId || !this.habit.name.trim() || !this.habit.goalValue) return;
    const payload: HabitPayload = { clientId: this.clientId, name: this.habit.name.trim(), instructions: this.habit.instructions.trim() || undefined, goalValue: this.habit.goalValue, unit: this.habit.unit as HabitUnit, customUnit: this.habit.unit === 'CUSTOM' ? this.habit.customUnit.trim() : undefined, startDate: this.habit.startDate, endDate: this.habit.endDate || null, repeatType: this.habit.repeat, weekDays: this.habit.repeat === 'WEEKLY' ? WEEK_DAYS.filter((_, i) => this.habit.repeatDays[i]) : [], reminderEnabled: this.habit.reminder, reminderTime: this.habit.reminder ? this.habit.reminderTime : undefined, allowClientComment: this.habit.allowComments };
    if (!this.editingId) {
      const dates = this.habitDates(payload.startDate, payload.endDate || null, payload.repeatType, payload.weekDays || []);
      this.alsoForOtherClients((clientId) => this.api.createHabit({ ...payload, clientId }));
      if (this.saveAsMine && payload.goalValue) {
        this.api.saveHabitTemplate({ name: payload.name, instructions: payload.instructions, goalValue: payload.goalValue, unit: payload.unit, customUnit: payload.customUnit, repeatType: payload.repeatType, weekDays: payload.weekDays })
          .subscribe({ next: () => this.toast.success(this.translate.instant('TASKS_MY_HABIT_SAVED')), error: () => this.toast.error(this.translate.instant('TASKS_MY_HABIT_SAVE_ERROR')) });
      }
      this.createInBackground(this.api.createHabit(payload), this.showPending(payload.name, 'habit', `${payload.goalValue ?? ''} ${payload.unit === 'CUSTOM' ? payload.customUnit || '' : payload.unit}`.trim(), dates));
      return;
    }
    this.saveEdit(this.api.updateHabit(this.editingId, payload));
  }
  closeModal(): void { this.modalStep = null; this.editingId = null; this.taskSaveError = ''; this.taskSaving = false; }
  sendCheckinFromTasks(): void { this.closeModal(); this.sendCheckin.emit(); }

  /** The same task or habit for the other clients ticked: one creation per client, one after the other. */
  private alsoForOtherClients(create: (clientId: string) => Observable<unknown>): void {
    const others = this.otherClients.filter((client) => client.id !== this.clientId);
    this.otherClients = [];
    if (!others.length) return;
    this.severalRequest = create;
    this.sendToOtherClients(others);
  }

  private sendToOtherClients(clients: PickedClient[]): void {
    const create = this.severalRequest;
    if (!create || !clients.length) return;
    const results: SendResult[] = [];
    this.several = { total: clients.length, done: 0, running: true, failed: [], ok: 0 };
    from(clients).pipe(
      concatMap((client) => create(client.id).pipe(
        map(() => ({ ...client, ok: true })),
        catchError(() => of({ ...client, ok: false })),
      )),
    ).subscribe({
      next: (result) => {
        results.push(result);
        if (this.several) this.several = { ...this.several, done: results.length };
      },
      complete: () => {
        const summary = sendSummary(results);
        if (summary.allOk) {
          this.several = null;
          this.toast.success(this.translate.instant(summary.done === 1 ? 'TASKS_SEVERAL_DONE_ONE' : 'TASKS_SEVERAL_DONE_MANY', { count: summary.done }));
          return;
        }
        this.several = { total: summary.total, done: summary.total, running: false, failed: summary.failed, ok: summary.done };
      },
    });
  }

  /** « Réessayer pour ces clients »: only the ones who did not get it. */
  retryOtherClients(): void {
    if (this.several && !this.several.running && this.several.failed.length) this.sendToOtherClients(this.several.failed);
  }

  closeSeveral(): void {
    if (this.several?.running) return;
    this.several = null;
  }

  get severalFailedNames(): { names: string; more: number } {
    return namesLine(this.several?.failed || []);
  }
  @HostListener('document:click') @HostListener('window:resize') onOutsideInteraction(): void { if (this.taskMenu) this.closeTaskMenu(); this.measurementPickerOpen = false; }
  @HostListener('window:scroll') onWindowScroll(): void { if (this.taskMenu) this.closeTaskMenu(); }
  @HostListener('document:keydown.escape') onEscape(): void { if (this.taskMenu) this.closeTaskMenu(); else if (this.measurementPickerOpen) this.measurementPickerOpen = false; else if (this.modalStep) this.closeModal(); }
  private emptyGeneralTaskForm() { return { title: '', instructions: '', date: toInputDate(this.modalDate || new Date()), reminder: false, reminderTime: '08:00', allowComments: true, formId: '' }; }

  /** Client progress = a progress pictures request: no status and no recurrence (only habits repeat). */
  private emptyProgressTaskForm() {
    return {
      title: this.translate.instant('TASKS_PROGRESS_DEFAULT_TITLE') as string,
      poses: ['FRONT'] as ProgressPose[],
      note: '',
      date: toInputDate(this.modalDate || new Date()),
      reminder: false,
      reminderTime: '08:00',
      allowComments: true,
    };
  }

  /** Body metrics = a request to record Measurements types: the coach never enters values here. */
  private emptyMetricsTaskForm() {
    return {
      title: this.translate.instant('TASKS_METRICS_DEFAULT_TITLE') as string,
      measurements: ['BODYWEIGHT'],
      note: '',
      date: toInputDate(this.modalDate || new Date()),
      reminder: false,
      reminderTime: '08:00',
      allowComments: true,
    };
  }

  private emptyHabitForm() { const weekday = this.modalDate?.getDay?.() ?? new Date().getDay(); const repeatDays = [false, false, false, false, false, false, false]; repeatDays[(weekday + 6) % 7] = true; this.saveAsMine = false; return { name: '', instructions: '', icon: 'dumbbell', tone: 'orange', goalValue: null as number | null, unit: 'TIMES', customUnit: '', startDate: toInputDate(this.modalDate || new Date()), endDate: '', repeat: 'DAILY' as 'DAILY' | 'WEEKLY', repeatDays, reminder: false, reminderTime: '08:00', allowComments: true }; }
}
function startOfDay(date: Date): Date { return new Date(date.getFullYear(), date.getMonth(), date.getDate()); }
function addDays(date: Date, days: number): Date { return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days); }
function mondayOf(date: Date): Date { return addDays(startOfDay(date), -((date.getDay() + 6) % 7)); }
/** Same question count fallback as the Check-ins form selection modal; null when the page gives neither. */
function toFormOption(form: Form & { questions?: unknown[]; questionsCount?: number }): FormOption {
  return { id: String(form.id), name: form.title || form.name || '(Untitled)', questionCount: Array.isArray(form.questions) ? form.questions.length : form.questionsCount ?? null, frequency: form.schedule?.frequency ?? null };
}
function toInputDate(date: Date): string { const pad = (v: number) => String(v).padStart(2, '0'); return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`; }
