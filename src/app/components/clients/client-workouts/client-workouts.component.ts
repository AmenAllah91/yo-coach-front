import { Component, HostListener, Input, OnDestroy, OnInit, inject } from '@angular/core';
import { YoFallbackDirective } from 'app/shared/yo-fallback.directive';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { FeatherModule } from 'angular-feather';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { EMPTY, Observable, Subject, Subscription, catchError, concatMap, distinctUntilChanged, of, skip, tap } from 'rxjs';
import { ProgramPauseState } from 'app/service/program-pause.state';
import { WorkoutService } from 'app/service/workout.service';
import { DocumentService } from 'app/service/document.service';
import { WorkoutDayService } from 'app/service/workout-day.service';
import {
  applyWorkoutSessionUpdate, hasSeveralSessions, playableSessions, sessionStatus, sessionTitle, sessionView,
} from '../shared/workout-session-log';
import { CoachSettingsService } from 'app/service/coach-settings.service';
import { ClientThemeService } from 'app/core/service/client-theme.service';
import { CompletionCelebrationComponent } from '../shared/completion-celebration.component';
import { CelebrationView, workoutCelebration } from '../shared/celebration';
import { PlayerRun, PlayerRunGroup, WorkoutPlayerComponent } from './workout-player.component';
import { NumberOnlyDirective } from 'app/shared/number-only.directive';
import { WeekMark, WeekStripComponent, addDays, mondayOf } from '../shared/week-strip.component';
import { HistoryTimelineComponent } from '../shared/history-timeline.component';
import {
  allExercises, capitalizeFirst, dateKey, estimatedWorkoutMinutes, exerciseCardImage, isRestDay, nothingToLog, planDate,
  programWeek, workoutDayTitle, youtubeVideoId,
} from '../shared/client-plan-utils';
import {
  LocalWorkoutDraft, clearLocalDraft, elapsedSince, isNetworkError, localDraftNeeded, readLocalDraft, workoutDayKey,
  writeLocalDraft,
} from './workout-local-draft';
import { arLocaleOr, enOrAr, rangeArrow } from '@shared/i18n/app-lang';
import { ExerciseHistoryService } from 'app/service/exercise-history.service';
import {
  ExerciseLastTime, ExerciseMetric, HistorySet, HistoryWords, exerciseHistoryKey, historySetText, lastSetsFor,
  metricText, sessionDoneLine, sessionForOccurrence, setBeatsLastTime,
} from '@shared/models/exercise-history';
import { yearIfOther } from '@shared/models/date-year';

/** « Dernière fois » d'un exercice du jour, déjà écrit pour l'écran (calculé une fois quand la réponse arrive). */
interface LastTimeView {
  /** « 10 nov. » */
  date: string;
  /** « 60 kg × 8, 8, 6 » */
  done: string;
  feel: string | null;
  feelTone: 'easy' | 'good' | 'hard' | null;
  /** Le meilleur chiffre d'avant, seulement quand la dernière fois était en dessous (« 65 kg »). */
  record: string | null;
  note: string | null;
  metric: ExerciseMetric;
  /** En face de chaque série du jour : la série de la dernière fois, et son texte court. */
  previous: (HistorySet | null)[];
  sets: (string | null)[];
}

/** One request of the day's save queue (M15): sent one after the other, in the order they were asked. */
interface DaySave {
  seq: number;
  kind: 'draft' | 'final';
  planId: string;
  dayKey: string;
  payload: any;
  ok?: (response: unknown) => void;
  failed?: (error: any) => void;
  /** Not sent: a newer draft or the end of the day follows. */
  skipped?: () => void;
}

/** Days during which the client can correct a finished workout (ClientDayRules.CLIENT_EDIT_DAYS on the server). */
const CLIENT_EDIT_DAYS = 7;

type RunStatus ='NOT_STARTED' | 'OVERDUE' | 'MISSED' | 'IN_PROGRESS' | 'PAUSED' | 'LOG_WORKOUT' | 'COMPLETED' | 'ALREADY_COMPLETED' | 'EDIT';
type SetStatus = 'PENDING' | 'COMPLETED' | 'MISSED';

/** One scheduled day of a program (mobile WorkoutDayItem). */
interface DayItem { plan: any; day: any; date: Date; }

interface RunSet {
  setNumber: number; reps: number | null; duration: number | null; weight: number | null;
  /** Secondes, pour un exercice au temps (exercise.measure = 'TIME'). */
  durationSec?: number | null;
  restMin: number | null; restSec: number | null; type: string | null; status: SetStatus;
}

/** What the coach planned for a set (never sent back: the server keeps the program as it is). A weight of 0 or
 *  nothing means « not set »; a cardio duration falls back on the exercise's. */
interface PlannedSet { reps: number | null; duration: number | null; durationSec?: number | null; weight: number | null; }

/** Run state of one exercise of the opened day (mobile _ExerciseRunData). */
interface RunExercise {
  key: string;          // "1", "2.1" — displayNumber saved in the logs
  displayLabel: string; // "1", "2A"
  exercise: any;
  sets: RunSet[];
  completed: boolean;
  skipped: boolean;
  note: string;
  showNote: boolean;
  /** Ce que le client a ressenti sur l'exercice (pour que le coach règle la charge) : '' tant qu'il n'a rien dit. */
  difficulty: ExerciseDifficulty | '';
}

type ExerciseDifficulty = 'EASY' | 'GOOD' | 'HARD';

interface ExerciseGroup {
  label: string; isSuperset: boolean; letters: string[]; exercises: RunExercise[];
  /** Circuit : tours = nombre de séries ; repos du groupe en secondes (null = anciennes séances). */
  isCircuit?: boolean; rounds?: number; rest?: number | null;
}

/** One day of the week shown: its date and what is planned on it (nothing = empty line). */
interface WeekRow { key: string; date: Date; today: boolean; selected: boolean; items: DayItem[]; }

interface FileProgram { plan: any; type: 'PDF' | 'EXCEL'; isCurrent: boolean; upcoming: boolean; }

/**
 * Client workouts, same content and logic as the mobile WorkoutScreen, WorkoutDetailScreen and
 * ExerciseDetailScreen: month list (upcoming / past), program files, the day run (timer, set by set
 * tracking, log as completed, missed) and the exercise page.
 */
import { programFileOpenErrorKey } from '@shared/models/program-file-check';
import { fileProgramWeek, isFilePlan } from '@shared/models/program-file-check';
import { isoDate } from '@shared/models/program-schedule';
import { ProgramFileViewerComponent } from '@shared/components/program-file-viewer/program-file-viewer.component';
import { PdfDay, workoutPdfDays } from '../shared/workout-pdf';
import { displayFullName } from '@shared/models/display-name';
@Component({
  selector: 'app-client-workouts',
  standalone: true,
  imports: [CommonModule, FormsModule, FeatherModule, TranslateModule, ProgramFileViewerComponent, CompletionCelebrationComponent, WorkoutPlayerComponent, NumberOnlyDirective, WeekStripComponent, HistoryTimelineComponent, YoFallbackDirective],
  templateUrl: './client-workouts.component.html',
  styleUrl: './client-workouts.component.scss',
})
export class ClientWorkoutsComponent implements OnInit, OnDestroy {
  @Input() previewClientId = '';
  /** The tab to open first (the coach's « Voir comme mon client » on a file: « Fichiers »). */
  @Input() startTab: 'program' | 'files' = 'program';
  @Input() previewMode = false;

  view: 'list' | 'history' | 'files' | 'file' | 'sessions' | 'day' = 'list';
  loading = true;
  error = '';
  upcoming = true;
  month = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  /** Week shown in the list (its Monday) and the day opened in it. Display only. */
  weekStart = mondayOf(new Date());
  selectedDate = new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());
  plans: any[] = [];
  showExerciseWeight = true;
  workoutFilesEnabled = true;
  toast: { message: string; tone: 'success' | 'error' | 'info' } | null = null;

  // Opened day
  item: DayItem | null = null;

  /** A day of several workouts (« Cardio » then « Musculation », 2026-12-15): the page where the client picks one. */
  sessionsItem: DayItem | null = null;
  runStatus: RunStatus = 'NOT_STARTED';
  elapsedSeconds = 0;
  groups: ExerciseGroup[] = [];
  runExercises: RunExercise[] = [];
  overallNote = '';
  saving = false;
  showLogCompletedNotice = false;
  showMenu = false;
  showSetTypes = false;
  showFinishSheet = false;
  skipTarget: RunExercise | null = null;
  /** Pending confirmation of an action that cannot be undone from here (cancel, missed). */
  confirmation: { title: string; text: string; label: string; run: () => void } | null = null;
  statusTarget: DayItem | null = null;
  showPdfPreview = false;

  // Exercise page
  exercisePage: RunExercise | null = null;
  startedFromExercise = false;
  playing = false;
  playerUrl: SafeResourceUrl | null = null;

  // Files
  openedFile: FileProgram | null = null;
  private fileReturnView: 'list' | 'files' = 'files';
  fileDoneBusy: string | null = null;
  private startTabPicked = false;

  private clientId = sessionStorage.getItem('userId') || '';
  private initialDayId = '';
  private initialPlanId = '';
  private openedInitial = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private draftTimer: ReturnType<typeof setTimeout> | null = null;
  private noticeTimer: ReturnType<typeof setTimeout> | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private hasPendingDraft = false;
  /** M14: the timer counts from the real clock (Date.now()), not from ticks (a sleeping tab stops them). */
  private runningSince: number | null = null;
  private runningFrom = 0;
  /**
   * M15: drafts and the end of the workout go one after the other, in order (a slow draft never lands after
   * « Terminer »). A draft already followed by a newer draft or by the end of the same day is not sent.
   */
  private readonly saveQueue = new Subject<DaySave>();
  private saveSeq = 0;
  private readonly latestDraft = new Map<string, number>();
  private readonly latestFinal = new Map<string, number>();
  /** M16: drafts of this device being sent again (one at a time per day). */
  private readonly resending = new Set<string>();
  /** M16: a draft is kept on this device, waiting for the network (small note under the timer). */
  offlineSaved = false;
  private destroyed = false;
  private subscriptions = new Subscription();
  private plansRequest?: Subscription;

  private readonly documents = inject(DocumentService);
  private readonly pause = inject(ProgramPauseState);

  constructor(
    private workoutService: WorkoutService,
    private workoutDayService: WorkoutDayService,
    private coachSettings: CoachSettingsService,
    private sanitizer: DomSanitizer,
    private translate: TranslateService,
    private route: ActivatedRoute,
    private theme: ClientThemeService,
    private exerciseHistories: ExerciseHistoryService,
  ) {
    // Not tied to the page's subscriptions: what was asked before leaving still reaches the server, in order.
    this.saveQueue.pipe(concatMap(job => this.send(job))).subscribe();
  }

  get fr(): boolean { return this.translate.currentLang?.startsWith('fr') ?? false; }
  private get locale(): string { return this.fr ? 'fr-FR' : arLocaleOr('en-US'); }
  t(en: string, fr: string): string { return this.fr ? fr : enOrAr(en); }

  ngOnInit(): void {
    this.theme.ensureLoaded();
    if (this.previewClientId) this.clientId = this.previewClientId;
    this.subscriptions.add(this.coachSettings.loadConfig(true).subscribe({ error: () => undefined }));
    if (!this.previewMode) {
      // 2026-12-19: the pause starts or ends (the coach is blocked / unblocked): the programs are read again.
      this.subscriptions.add(this.pause.paused$.pipe(distinctUntilChanged(), skip(1)).subscribe(() => this.load()));
      this.subscriptions.add(this.route.queryParamMap.subscribe(params => {
        this.initialDayId = params.get('dayId') || '';
        this.initialPlanId = params.get('planId') || '';
        this.openedInitial = false;
        this.load();
      }));
    } else {
      this.load();
    }
  }

  ngOnDestroy(): void {
    if (this.hasPendingDraft && this.canEditWorkout) this.saveProgress();
    this.destroyed = true;
    // The requests already asked still go (in order); nothing new comes after.
    this.saveQueue.complete();
    this.stopTimer();
    [this.draftTimer, this.noticeTimer, this.toastTimer].forEach(timer => timer && clearTimeout(timer));
    this.subscriptions.unsubscribe();
    this.plansRequest?.unsubscribe();
    this.lastTimesRequest?.unsubscribe();
    document.body.classList.remove('client-workout-detail-open');
  }

  // -------------------------------------------------------------------------
  // Loading (mobile WorkoutProvider.load + _loadClientWorkouts)
  // -------------------------------------------------------------------------
  load(): void {
    if (!this.clientId) { this.loading = false; this.error = this.somethingWentWrong; return; }
    this.plansRequest?.unsubscribe();
    this.loading = !this.plans.length;
    this.error = '';
    this.plansRequest = this.workoutService.getWorkoutPlansByClient(this.clientId).subscribe({
      next: plans => {
        this.plans = this.plansOfCurrentCoach((plans as any[]) || []);
        this.loading = false;
        // M16: what this device kept while offline is shown and sent again before anything opens.
        this.resendLocalDrafts();
        this.refreshSessionsItem();
        this.loadCoachSettings();
        this.pickStartTab();
        this.openInitialTarget();
      },
      // Never the raw English text of the HTTP error.
      error: () => { this.loading = false; this.error = this.somethingWentWrong; },
    });
  }

  /** Only the plans of the client's current coach (mobile _resolveCurrentCoachId). */
  private plansOfCurrentCoach(plans: any[]): any[] {
    const coachId = this.currentCoachId(plans);
    return coachId ? plans.filter(plan => this.planCoachId(plan) === coachId) : plans;
  }

  private currentCoachId(plans: any[]): string | null {
    const clientCoach = plans.map(plan => String(plan?.clientCoachId || plan?.client?.coachId || '').trim()).find(Boolean);
    if (clientCoach) return clientCoach;
    const today = new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()).getTime();
    for (const plan of plans) {
      const start = planDate(plan?.startDate); const end = planDate(plan?.endDate);
      if ((!start || start.getTime() <= today) && (!end || end.getTime() >= today)) {
        const coachId = this.planCoachId(plan);
        if (coachId) return coachId;
      }
    }
    return plans.map(plan => this.planCoachId(plan)).find(Boolean) || null;
  }

  private planCoachId(plan: any): string | null {
    const coachId = String(plan?.coach?.id || '').trim();
    if (coachId) return coachId;
    const createdBy = String(plan?.createdBy || '').trim();
    return createdBy || null;
  }

  /** Program files and the weight column follow the coach's settings. */
  private loadCoachSettings(): void {
    const coachId = this.plans.map(plan => String(plan?.coach?.id || '').trim()).find(Boolean);
    // The program files given by the coach are always shown (audit PDF/Excel, G1): before, a settings read that failed
    // (or the coach turning the option off) hid them from the client.
    if (!coachId) return;
    this.subscriptions.add(this.coachSettings.getConfigForCoach(coachId, true).pipe(catchError(() => of(null))).subscribe(config => {
      this.showExerciseWeight = config ? config.workout?.showExerciseWeight !== false : true;
      // « Dernière fois » already written with the weights: written again with this setting (and the coach's unit).
      this.buildLastTimeViews();
    }));
  }

  /** ?planId= opens the program (its files, or its first day), ?dayId= that day. */
  private openInitialTarget(): void {
    if (this.openedInitial || this.view === 'day' || this.view === 'sessions') return;
    if (this.initialPlanId) {
      const plan = this.plans.find(item => item.id === this.initialPlanId);
      if (plan) {
        this.openedInitial = true;
        if (this.isFileProgram(plan)) {
          // From the home card: the file itself opens (« Retour » comes back to the week).
          const file = this.filePrograms.find(item => item.plan.id === plan.id);
          if (file) this.openFile(file); else this.view = 'files';
          return;
        }
        const first = plan.workoutDays?.[0];
        const focus = planDate(plan.startDate) || (first ? this.scheduledDate(plan, first) : null);
        if (focus) { this.month = new Date(focus.getFullYear(), focus.getMonth(), 1); this.showWeekOf(focus); }
        const day = this.initialDayId ? (plan.workoutDays || []).find((d: any) => d.id === this.initialDayId) : first;
        if (day) this.openDay({ plan, day, date: this.scheduledDate(plan, day) });
        return;
      }
    }
    if (this.initialDayId) {
      for (const plan of this.plans) {
        const day = (plan.workoutDays || []).find((d: any) => d.id === this.initialDayId);
        if (day) {
          this.openedInitial = true;
          this.openDay({ plan, day, date: this.scheduledDate(plan, day) });
          return;
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // List
  // -------------------------------------------------------------------------
  private scheduledDate(plan: any, day: any): Date {
    const explicit = planDate(day?.date);
    if (explicit) return explicit;
    const start = planDate(plan?.startDate);
    const number = Number(day?.dayNumber);
    if (start && Number.isFinite(number)) return new Date(start.getFullYear(), start.getMonth(), start.getDate() + number - 1);
    return new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());
  }

  private get dayItems(): DayItem[] {
    const items: DayItem[] = [];
    for (const plan of this.plans) {
      if (this.isFileProgram(plan)) continue;
      for (const day of plan.workoutDays || []) items.push({ plan, day, date: this.scheduledDate(plan, day) });
    }
    return items.sort((a, b) => a.date.getTime() - b.date.getTime());
  }

  get visibleItems(): DayItem[] {
    const today = this.today.getTime();
    return this.dayItems.filter(item => (this.upcoming ? item.date.getTime() >= today : item.date.getTime() < today)
      && item.date.getFullYear() === this.month.getFullYear() && item.date.getMonth() === this.month.getMonth());
  }

  /**
   * The coach fills a program as it goes (backlog-programmes.md R6): the client gets the filled days, the program runs
   * until its end date. Shown in "Upcoming" for the months between the last day received and that end date.
   */
  get preparingNext(): boolean {
    if (!this.upcoming) return false;
    const today = this.today.getTime();
    const monthStart = this.month.getTime();
    const monthEnd = new Date(this.month.getFullYear(), this.month.getMonth() + 1, 0).getTime();
    return this.plans.some(plan => {
      if (this.isFileProgram(plan)) return false;
      const end = planDate(plan?.endDate);
      const days = (plan.workoutDays || []).map((day: any) => this.scheduledDate(plan, day).getTime());
      if (!end || end.getTime() < today) return false;
      const after = days.length ? Math.max(...days) + 86_400_000 : (planDate(plan?.startDate)?.getTime() ?? today);
      const from = Math.max(after, today);
      return from <= end.getTime() && from <= monthEnd && end.getTime() >= monthStart;
    });
  }

  private get today(): Date { const now = new Date(); return new Date(now.getFullYear(), now.getMonth(), now.getDate()); }
  private get isCurrentMonth(): boolean {
    const now = new Date();
    return this.month.getFullYear() === now.getFullYear() && this.month.getMonth() === now.getMonth();
  }
  get canGoPrevious(): boolean { return this.upcoming ? !this.isCurrentMonth : true; }
  get canGoNext(): boolean { return this.upcoming ? true : !this.isCurrentMonth; }
  get monthLabel(): string {
    const label = new Intl.DateTimeFormat(this.locale, { month: 'long', year: 'numeric' }).format(this.month);
    return label ? label[0].toUpperCase() + label.slice(1) : label;
  }

  setTab(upcoming: boolean): void {
    this.upcoming = upcoming;
    const now = new Date();
    const nowIndex = now.getFullYear() * 12 + now.getMonth();
    const viewIndex = this.month.getFullYear() * 12 + this.month.getMonth();
    if (upcoming ? viewIndex < nowIndex : viewIndex > nowIndex) this.month = new Date(now.getFullYear(), now.getMonth(), 1);
  }

  shiftMonth(delta: number): void {
    if (delta < 0 ? !this.canGoPrevious : !this.canGoNext) return;
    this.month = new Date(this.month.getFullYear(), this.month.getMonth() + delta, 1);
  }

  // -------------------------------------------------------------------------
  // Week view: the same days and statuses, shown one week at a time (display only)
  // -------------------------------------------------------------------------
  /** Monday to Sunday of the week shown, each with its planned days. */
  get weekRows(): WeekRow[] {
    const items = this.dayItems;
    const today = this.today.getTime();
    const selected = dateKey(this.selectedDate);
    return Array.from({ length: 7 }, (_, index) => {
      const date = addDays(this.weekStart, index);
      const key = dateKey(date);
      return { key, date, today: date.getTime() === today, selected: key === selected, items: items.filter(item => dateKey(item.date) === key) };
    });
  }

  weekIsEmpty(rows: WeekRow[]): boolean { return rows.every(row => !row.items.length); }

  /** Mark under each day of the strip: ✓ done, ✗ missed, a dot when there is a workout (late in orange). */
  get weekMarks(): Record<string, WeekMark> {
    const marks: Record<string, WeekMark> = {};
    const rank: WeekMark[] = ['late', 'planned', 'missed', 'done'];
    for (const row of this.weekRows) {
      for (const item of row.items) {
        const status = this.dayStatus(item);
        if (status === 'NOTHING' || status === 'COACH_PAUSE') continue;
        const mark: WeekMark = status === 'COMPLETED' ? 'done' : status === 'MISSED' ? 'missed' : status === 'OVERDUE' ? 'late' : 'planned';
        if (!marks[row.key] || rank.indexOf(mark) < rank.indexOf(marks[row.key])) marks[row.key] = mark;
      }
    }
    return marks;
  }

  /** Same rule as preparingNext, for the week shown instead of the month. */
  get preparingNextWeek(): boolean {
    const today = this.today.getTime();
    const weekStart = this.weekStart.getTime();
    const weekEnd = addDays(this.weekStart, 6).getTime();
    return this.plans.some(plan => {
      if (this.isFileProgram(plan)) return false;
      const end = planDate(plan?.endDate);
      const days = (plan.workoutDays || []).map((day: any) => this.scheduledDate(plan, day).getTime());
      if (!end || end.getTime() < today) return false;
      const after = days.length ? Math.max(...days) + 86_400_000 : (planDate(plan?.startDate)?.getTime() ?? today);
      const from = Math.max(after, today);
      return from <= end.getTime() && from <= weekEnd && end.getTime() >= weekStart;
    });
  }

  shiftWeek(delta: number): void { this.showWeekOf(addDays(this.weekStart, delta * 7), false); }
  goToday(): void { this.showWeekOf(this.today); }

  /** Shows the week of `date`. The day opened in it: `date` itself, or today / the first planned day when browsing. */
  private showWeekOf(date: Date, select = true): void {
    this.weekStart = mondayOf(date);
    if (select) { this.selectedDate = date; return; }
    const rows = this.weekRows;
    this.selectedDate = (rows.find(row => row.today) ?? rows.find(row => row.items.length) ?? rows[0]).date;
  }

  /** A day of the strip (or of the list) is picked: it opens in the list and comes into view. */
  selectDate(date: Date): void {
    this.selectedDate = date;
    const key = dateKey(date);
    setTimeout(() => document.querySelector(`.cw [data-day="${key}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 0);
  }

  weekdayLabel(date: Date): string { return new Intl.DateTimeFormat(this.locale, { weekday: 'short' }).format(date).toUpperCase(); }
  trackByRow = (_: number, row: WeekRow) => row.key;

  /** The day shown in full under the strip (today at first, or the day picked in the strip). */
  focusRow(rows: WeekRow[]): WeekRow { return rows.find(row => row.selected) ?? rows.find(row => row.today) ?? rows[0]; }
  /** The other days of the week that have something planned: one short line each. */
  otherRows(rows: WeekRow[]): WeekRow[] { return rows.filter(row => !row.selected && row.items.length); }

  /** « Today · Tue, Nov 17 » / « Aujourd’hui · mar. 17 nov. », or the date alone for another day. */
  focusLabel(row: WeekRow): string {
    const date = new Intl.DateTimeFormat(this.locale, { weekday: 'short', day: 'numeric', month: 'short' }).format(row.date);
    return row.today ? `${this.t('Today', 'Aujourd’hui')} · ${date}` : capitalizeFirst(date);
  }

  /** Sets of the day, warm-ups left out (as in the workout totals). */
  setsCount(item: DayItem): number {
    const sets = this.exercises(item).flatMap(exercise => Array.isArray(exercise?.sets) ? exercise.sets : []);
    const regular = sets.filter(set => this.normalizedType(set?.type) !== 'WARM_UP');
    return (regular.length ? regular : sets).length;
  }

  /** « 7 exercises · 52 min · 18 sets » for the short lines. */
  shortMeta(item: DayItem): string {
    const parts = [this.exercisesCount(item)];
    if (this.minutes(item) > 0) parts.push(`${this.minutes(item)} min`);
    const sets = this.setsCount(item);
    if (sets) parts.push(`${sets} ${this.t(sets > 1 ? 'sets' : 'set', sets > 1 ? 'séries' : 'série')}`);
    return parts.join(' · ');
  }

  /** The focus card only shows a chip when the day is not simply planned (done, missed, late, in progress). */
  showsFocusChip(item: DayItem): boolean { return !['PENDING', 'NOT_STARTED'].includes(this.dayStatus(item)); }


  // -------------------------------------------------------------------------
  // History: the days up to today on a timeline, under the week strip (display only)
  // -------------------------------------------------------------------------
  /** Day the client last opened from the history: the timeline comes back on it. */
  historyDay: Date | null = null;
  private dayOpenedFrom: 'list' | 'history' = 'list';

  openHistory(): void { this.historyDay = null; this.view = 'history'; window.scrollTo({ top: 0 }); }

  /** Today and before, by day ("2026-11-16"): what is planned later stays on the main page. */
  get historyByDay(): Record<string, DayItem[]> {
    const today = this.today.getTime();
    const byDay: Record<string, DayItem[]> = {};
    for (const item of this.dayItems) {
      if (item.date.getTime() <= today) (byDay[dateKey(item.date)] ||= []).push(item);
    }
    return byDay;
  }

  historyFirstDay(byDay: Record<string, DayItem[]>): Date {
    const first = Object.keys(byDay).sort()[0];
    return (first ? planDate(first) : null) ?? this.today;
  }

  openDayFromHistory(item: DayItem): void {
    this.dayOpenedFrom = 'history';
    this.historyDay = item.date;
    this.openDay(item);
  }

  historyMarks(byDay: Record<string, DayItem[]>): Record<string, WeekMark> {
    const marks: Record<string, WeekMark> = {};
    const rank: WeekMark[] = ['late', 'planned', 'missed', 'done'];
    for (const [key, items] of Object.entries(byDay)) {
      for (const item of items) {
        const status = this.dayStatus(item);
        if (status === 'NOTHING' || status === 'COACH_PAUSE') continue;
        const mark: WeekMark = status === 'COMPLETED' ? 'done' : status === 'MISSED' ? 'missed' : status === 'OVERDUE' ? 'late' : 'planned';
        if (!marks[key] || rank.indexOf(mark) < rank.indexOf(marks[key])) marks[key] = mark;
      }
    }
    return marks;
  }

  isToday(item: DayItem): boolean { return item.date.getTime() === this.today.getTime(); }

  /**
   * 2026-12-19: the coach's subscription is blocked: « Votre programme est en pause » in place of the program (never in
   * the coach's preview of his client's pages).
   */
  get programsPaused(): boolean { return !this.previewMode && this.pause.paused$.value; }

  /** A day of a pause of the coach: « En pause », never late. */
  pausedDay(date: Date): boolean { return !this.previewMode && this.pause.isPausedDay(date); }

  /** Persisted status, or OVERDUE for a past day that was never resolved (COACH_PAUSE when the coach was blocked). */
  dayStatus(item: DayItem): string {
    const persisted = String(item.day?.status || 'PENDING').toUpperCase();
    // Rest day or no exercise: nothing to do, so never "overdue" nor "to do" (the server refuses any log).
    if (nothingToLog(item.day) && !['COMPLETED', 'MISSED'].includes(persisted)) return 'NOTHING';
    return item.date.getTime() < this.today.getTime() && ['PENDING', 'NOT_STARTED', 'IN_PROGRESS', 'PAUSED'].includes(persisted)
      ? (this.pausedDay(item.date) ? 'COACH_PAUSE' : 'OVERDUE') : persisted;
  }

  highlighted(item: DayItem): boolean {
    const status = this.dayStatus(item);
    return this.isToday(item) && status !== 'COMPLETED' && status !== 'MISSED' && status !== 'NOTHING';
  }

  inProgress(item: DayItem): boolean { return ['IN_PROGRESS', 'PAUSED'].includes(this.dayStatus(item)); }

  /** [label, chip color class] of the list chip (mobile _statusChip). */
  statusChip(item: DayItem): { label: string; color: string; icon?: string } {
    switch (this.dayStatus(item)) {
      case 'COMPLETED': {
        const logged = this.loggedSets(item.day);
        if (logged && logged[0] > 0 && logged[0] < logged[1] && item.day?.clientCompletionMode !== 'ALREADY_COMPLETED') {
          return { label: `${this.t('Partial', 'Partielle')} · ${logged[0]}/${logged[1]}`, color: '#D97706' };
        }
        return { label: this.t('Done', 'Terminé'), color: '#1E8E4E', icon: 'check' };
      }
      case 'MISSED': return { label: this.t('Missed', 'Manqué'), color: '#D93A3A', icon: 'x' };
      case 'OVERDUE': return { label: this.t('Overdue', 'En retard'), color: '#D99100' };
      case 'COACH_PAUSE': return { label: this.t('Paused', 'En pause'), color: 'var(--yc-text-secondary)', icon: 'pause' };
      case 'NOTHING': return isRestDay(item.day) ? { label: this.t('Rest day', 'Repos'), color: '#7455D9' }
        : { label: this.t('No exercise', 'Aucun exercice'), color: 'var(--yc-text-secondary)' };
      case 'IN_PROGRESS':
      case 'PAUSED': return { label: this.t('In progress', 'En cours'), color: 'var(--yc-primary)' };
      default:
        return this.isToday(item) ? { label: this.t('Today', 'Aujourd’hui'), color: 'var(--yc-primary)' }
          : { label: this.t('Planned', 'Prévu'), color: 'var(--yc-text-secondary)', icon: 'calendar' };
    }
  }

  private loggedSets(day: any): [number, number] | null {
    let done = 0; let total = 0;
    for (const log of day?.clientExerciseLogs || []) {
      for (const set of Array.isArray(log?.sets) ? log.sets : []) {
        total += 1;
        if (String(set?.status || '').toUpperCase() === 'COMPLETED') done += 1;
      }
    }
    return total === 0 ? null : [done, total];
  }

  dayTitle(item: DayItem): string { return workoutDayTitle(item.day, this.fr); }
  planLine(item: DayItem): string {
    return `${capitalizeFirst(item.plan?.name)} · ${this.t('Week', 'Semaine')} ${programWeek(item.plan?.startDate, item.date)}`;
  }
  exercises(item: DayItem): any[] { return isRestDay(item.day) ? [] : allExercises(item.day); }
  exercisesCount(item: DayItem): string { const n = this.exercises(item).length; return `${n} ${this.t('exercises', 'exercices')}`; }
  minutes(item: DayItem): number { return estimatedWorkoutMinutes(item.day); }
  isRest(item: DayItem): boolean { return isRestDay(item.day); }
  previewExercises(item: DayItem): any[] { return this.exercises(item).slice(0, 3); }

  /** Display labels (1, 2A, 2B, 3...) matching the day page. */
  exerciseLabels(item: DayItem): string[] {
    const exercises = this.exercises(item);
    const labels = new Array<string>(exercises.length).fill('');
    let group = 0; let i = 0;
    while (i < exercises.length) {
      const id = this.supersetId(exercises[i]);
      let j = i + 1;
      if (id) while (j < exercises.length && this.supersetId(exercises[j]) === id) j += 1;
      group += 1;
      if (j - i > 1) for (let k = i; k < j; k++) labels[k] = `${group}${String.fromCharCode(65 + k - i)}`;
      else labels[i] = `${group}`;
      i = j;
    }
    return labels;
  }

  private supersetId(exercise: any): string { return String(exercise?.supersetGroupId ?? exercise?.supersetWith ?? '').trim(); }

  /** « 3 séries · 12–8 rép. · 20 kg », « 3 × 30 min »: every set counts (not only the first one). */
  exerciseVolume(exercise: any): string {
    const sets: any[] = exercise?.sets || [];
    if (!sets.length) return '';
    const range = (values: (number | null)[], format: (n: number) => string): string | null => {
      const known = values.filter((value): value is number => value != null);
      if (!known.length) return null;
      const min = Math.min(...known); const max = Math.max(...known);
      if (min === max) return format(min);
      // In the coach's order (12–8 for a pyramid down).
      return known[0] >= known[known.length - 1] ? `${format(max)}–${format(min)}` : `${format(min)}–${format(max)}`;
    };
    const planned = sets.map(set => this.plannedOf(exercise, set));
    if (String(exercise?.measure || '').toUpperCase() === 'TIME') {
      const seconds = range(planned.map(set => set.durationSec ?? null), n => String(n));
      if (!seconds) return this.setsWord(exercise, sets.length);
      return sets.length > 1 ? `${sets.length} × ${seconds} s` : `${seconds} s`;
    }
    if (exercise?.type === 'CARDIO') {
      const minutes = range(planned.map(set => set.duration), n => String(n));
      if (!minutes) return this.setsWord(exercise, sets.length);
      return sets.length > 1 ? `${sets.length} × ${minutes} min` : `${minutes} min`;
    }
    const parts = [this.setsWord(exercise, sets.length)];
    const reps = range(planned.map(set => set.reps), n => String(n));
    if (reps) parts.push(`${reps} ${this.t('reps', 'rép.')}`);
    const weight = this.showExerciseWeight ? range(planned.map(set => set.weight), n => this.displayWeight(n)) : null;
    if (weight) parts.push(`${weight} ${this.weightUnit}`);
    return parts.join(' · ');
  }

  readonly freshImageUrl = (url: string): string => this.documents.freshUrl(url);
  exerciseImage(exercise: any): string | null { return exerciseCardImage(exercise, (url) => this.documents.freshUrl(url)); }
  capitalize(value: string): string { return capitalizeFirst(value); }

  weekdayShort(date: Date): string { return new Intl.DateTimeFormat(this.locale, { weekday: 'short' }).format(date).toUpperCase().replace('.', ''); }
  dayNumber(date: Date): string { return String(date.getDate()).padStart(2, '0'); }
  monthShort(date: Date): string { return new Intl.DateTimeFormat(this.locale, { month: 'short' }).format(date).toUpperCase().replace('.', ''); }

  /** Right click on a day: mobile long press, quick status change. */
  openStatusSheet(event: MouseEvent, item: DayItem): void {
    if (this.previewMode) return;
    event.preventDefault();
    // A later day can only stay planned (the server refuses any other status).
    if (item.date.getTime() > this.today.getTime() || nothingToLog(item.day)) return;
    // Several workouts in the day: each is marked on its own, on the day's page (2026-12-15).
    if (hasSeveralSessions(item.day)) { this.openDay(item); return; }
    // A finished workout older than the correction window is read-only (the server refuses it too).
    const finished = ['COMPLETED', 'MISSED'].includes(String(item.day?.status || '').toUpperCase());
    const deadline = new Date(item.date.getFullYear(), item.date.getMonth(), item.date.getDate() + CLIENT_EDIT_DAYS);
    if (finished && this.today.getTime() > deadline.getTime()) return;
    this.statusTarget = item;
  }

  applyQuickStatus(status: 'COMPLETED' | 'MISSED' | 'PENDING'): void {
    const item = this.statusTarget;
    this.statusTarget = null;
    if (!item) return;
    // « Completed » needs the sets: the workout opens to log them (as « Log completed », or « Edit » if it was missed),
    // instead of a completion without any result for the coach.
    if (status === 'COMPLETED') {
      this.openDay(item);
      if (this.runStatus === 'MISSED') this.startEdit();
      else if (this.runStatus === 'NOT_STARTED' || this.runStatus === 'OVERDUE') this.enterLogCompletedMode();
      return;
    }
    const previous = item.day.status;
    item.day.status = status;
    const dayKey = workoutDayKey(item.day);
    // The client's choice replaces what this device kept (it must not come back as « in progress »).
    clearLocalDraft(this.storage, item.plan.id, dayKey);
    // In the same queue as the drafts (M15): after them, never before.
    this.enqueue({
      kind: 'final', planId: item.plan.id, dayKey,
      payload: { id: item.day.id, status, ...(item.day.dayNumber != null ? { dayNumber: item.day.dayNumber } : {}) },
      ok: () => {
        if (this.destroyed) return;
        this.showToast(status === 'MISSED' ? this.t('Workout marked as missed', 'Séance marquée comme manquée')
          : this.t('Workout reset to pending', 'Séance remise en attente'), status === 'MISSED' ? 'error' : 'success');
      },
      failed: (error) => {
        item.day.status = previous;
        if (!this.destroyed) this.showToast(this.serverMessage(error), 'error');
      },
    });
  }

  get statusOptions(): { value: 'COMPLETED' | 'MISSED' | 'PENDING'; icon: string; color: string; label: string; hint: string }[] {
    const status = String(this.statusTarget?.day?.status || 'PENDING').toUpperCase();
    const options: { value: 'COMPLETED' | 'MISSED' | 'PENDING'; icon: string; color: string; label: string; hint: string }[] = [
      { value: 'COMPLETED', icon: 'check-circle', color: '#1E8E4E', label: this.t('Completed', 'Terminé'), hint: this.t('Opens the workout to enter your sets', 'Ouvre la séance pour saisir vos séries') },
      { value: 'MISSED', icon: 'x-circle', color: '#D93A3A', label: this.t('Missed', 'Manqué'), hint: this.t('The workout was not done', 'La séance n’a pas été faite') },
    ];
    // No "back to planned" for the client: a finished workout is corrected with "Edit workout" (7 days).
    return options.filter(option => option.value !== status);
  }

  get statusTargetIsCurrent(): string { return String(this.statusTarget?.day?.status || 'PENDING').toUpperCase(); }

  // -------------------------------------------------------------------------
  // Program files (mobile _buildFilesEntry / _openFilesPage)
  // -------------------------------------------------------------------------
  isFileProgram(plan: any): boolean {
    return isFilePlan(plan);
  }

  get filePrograms(): FileProgram[] {
    if (!this.workoutFilesEnabled) return [];
    const files = this.plans.filter(plan => this.isFileProgram(plan)).map(plan => ({
      plan, type: this.fileType(plan), isCurrent: this.isCurrentFile(plan), upcoming: this.isUpcomingFile(plan),
    }) as FileProgram);
    return files.sort((a, b) => {
      if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
      const ad = (planDate(a.plan.createdAt) || planDate(a.plan.startDate) || new Date(0)).getTime();
      const bd = (planDate(b.plan.createdAt) || planDate(b.plan.startDate) || new Date(0)).getTime();
      return bd - ad;
    });
  }
  get currentFiles(): FileProgram[] { return this.filePrograms.filter(file => file.isCurrent); }
  get upcomingFiles(): FileProgram[] { return this.filePrograms.filter(file => file.upcoming); }
  get historyFiles(): FileProgram[] { return this.filePrograms.filter(file => !file.isCurrent && !file.upcoming); }

  get filesSummary(): string {
    const n = this.filePrograms.length; const active = this.currentFiles.length; const s = n > 1 ? 's' : '';
    return this.fr ? `${n} document${s} de votre coach${active > 0 ? ` · ${active} actif${active > 1 ? 's' : ''}` : ''}`
      : `${n} document${s} from your coach${active > 0 ? ` · ${active} active` : ''}`;
  }

  /** Started and not ended (its real end when another program took its place). A future file is « À venir ». */
  private isCurrentFile(plan: any): boolean {
    const start = planDate(plan?.startDate);
    const end = planDate(plan?.stoppedAt) || planDate(plan?.endDate);
    const today = this.today.getTime();
    return (!start || start.getTime() <= today) && (!end || end.getTime() >= today);
  }

  private isUpcomingFile(plan: any): boolean {
    const start = planDate(plan?.startDate);
    return !!start && start.getTime() > this.today.getTime();
  }

  /** The stored type first, then the extension: « Programme Excel.pdf » is a PDF (audit PDF/Excel 2026-11-23). */
  private fileType(plan: any): 'PDF' | 'EXCEL' {
    const type = String(plan?.resourceType || '').toUpperCase();
    if (['XLS', 'XLSX', 'EXCEL'].includes(type)) return 'EXCEL';
    if (type === 'PDF') return 'PDF';
    const name = String(plan?.originalFileName || plan?.fileName || '').toLowerCase().trim();
    if (/\.xlsx?$/.test(name)) return 'EXCEL';
    if (name.endsWith('.pdf')) return 'PDF';
    return /spreadsheet|excel/.test(String(plan?.fileContentType || '').toLowerCase()) ? 'EXCEL' : 'PDF';
  }

  fileMeta(file: FileProgram): string {
    const parts: string[] = [file.type];
    if (file.plan.originalFileName) parts.push(file.plan.originalFileName);
    const size = Number(file.plan.fileSizeBytes || 0);
    if (size > 0) parts.push(this.formatFileSize(size));
    return parts.join(' · ');
  }

  private formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    const kb = bytes / 1024;
    if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
    const mb = kb / 1024;
    return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
  }

  fileDates(file: FileProgram): string {
    const start = planDate(file.plan.startDate); const end = planDate(file.plan.endDate);
    const format = (date: Date) => new Intl.DateTimeFormat(this.locale, { year: 'numeric', month: 'short', day: 'numeric' }).format(date);
    return `${start ? format(start) : ''}${end ? ` ${rangeArrow()} ${format(end)}` : ''}`;
  }

  /** A client with only PDF / Excel programs lands on « Fichiers ». */
  private pickStartTab(): void {
    if (this.startTabPicked || this.view !== 'list') return;
    this.startTabPicked = true;
    if (!this.filePrograms.length) return;
    // No program built in the app running or to come, but a file is: the files open first (2026-11-24).
    const builderLive = this.builderPlans.some(plan => this.isCurrentFile(plan) || this.isUpcomingFile(plan));
    const fileLive = this.currentFiles.length > 0 || this.upcomingFiles.length > 0;
    if (this.startTab === 'files' || !this.builderPlans.length || (!builderLive && fileLive)) this.view = 'files';
  }

  /** The programs built in the app (not a PDF / Excel). */
  get builderPlans(): any[] { return this.plans.filter(plan => !this.isFileProgram(plan)); }

  /** « Programme » | « Fichiers » only when the client has both; one kind alone is shown without tabs (2026-11-24). */
  get showPlanTabs(): boolean { return this.filePrograms.length > 0 && this.builderPlans.length > 0; }

  /** « Votre coach vous a envoyé 2 fichiers. » under an empty week. */
  get filesSentLine(): string {
    const n = this.filePrograms.length;
    return n > 1 ? this.t(`Your coach sent you ${n} files.`, `Votre coach vous a envoyé ${n} fichiers.`)
      : this.t('Your coach sent you a file.', 'Votre coach vous a envoyé un fichier.');
  }

  openFiles(): void { this.view = 'files'; }

  /** The file opens in the shared viewer (audit PDF/Excel 2026-11-23, lot 2): sharp PDF, Excel read here. */
  /** Opened from the files list or from a day card: « Retour » goes back there. */
  openFile(file: FileProgram): void {
    this.fileReturnView = this.view === 'list' ? 'list' : 'files';
    this.openedFile = file;
    this.view = 'file';
  }
  closeFile(): void { this.openedFile = null; this.view = this.fileReturnView; }

  /** Week N of M of a file program today. */
  fileWeek(file: FileProgram): { week: number; weeks: number } | null {
    return fileProgramWeek(file.plan, isoDate(new Date()));
  }

  fileDoneCount(file: FileProgram): number {
    return new Set<string>((file.plan.fileDoneDates || []).map((d: string) => String(d).slice(0, 10))).size;
  }

  isFileDoneToday(file: FileProgram): boolean {
    const today = isoDate(new Date());
    return (file.plan.fileDoneDates || []).some((d: string) => String(d).slice(0, 10) === today);
  }

  /** « J'ai fait » on a file program (audit PDF/Excel 2026-11-23, lot 3): shown at once, undone if the server refuses. */
  toggleFileDone(file: FileProgram): void {
    if (this.fileDoneBusy || !file.plan?.id) return;
    const today = isoDate(new Date());
    const before: string[] = [...(file.plan.fileDoneDates || [])];
    const done = !this.isFileDoneToday(file);
    file.plan.fileDoneDates = done ? [...before, today] : before.filter(d => String(d).slice(0, 10) !== today);
    this.fileDoneBusy = file.plan.id;
    this.subscriptions.add(this.workoutService.markWorkoutFileDay(file.plan.id, today, done).subscribe({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      next: (plan: any) => {
        this.fileDoneBusy = null;
        if (plan?.fileDoneDates) file.plan.fileDoneDates = plan.fileDoneDates;
      },
      error: () => {
        this.fileDoneBusy = null;
        file.plan.fileDoneDates = before;
        this.showToast(this.t('Could not save. Please try again.', 'Enregistrement impossible. Réessayez.'), 'error');
      },
    }));
  }

  downloadFile(file: FileProgram): void {
    this.subscriptions.add(this.workoutService.getWorkoutFileBlob(file.plan).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        const extension = file.type === 'EXCEL' ? '.xlsx' : '.pdf';
        link.href = url;
        link.download = (file.plan.originalFileName || file.plan.fileName || `${file.plan.name || 'workout-file'}${extension}`)
          .trim().replace(/[\\/:*?"<>|]+/g, '_');
        document.body.appendChild(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
        this.showToast(this.t(`Downloaded: ${link.download}`, `Téléchargé : ${link.download}`), 'success');
      },
      error: (error: any) => this.showToast(this.translate.instant(programFileOpenErrorKey(error, true)), 'error'),
    }));
  }

  // -------------------------------------------------------------------------
  // Day page (mobile WorkoutDetailScreen)
  // -------------------------------------------------------------------------
  openDay(item: DayItem): void {
    // Several workouts in the day: each is started, logged or missed on its own, picked first (2026-12-15).
    if (hasSeveralSessions(item.day)) { this.openSessions(item); return; }
    this.stopTimer();
    this.item = item;
    const day = item.day;
    this.overallNote = day.overallWorkoutNote || '';
    this.elapsedSeconds = Number(day.workoutElapsedSeconds || 0);
    const persisted = String(day.status || 'PENDING').toUpperCase();
    const isPast = item.date.getTime() < this.today.getTime();
    this.runStatus = nothingToLog(day) && !['COMPLETED', 'MISSED'].includes(persisted) ? 'NOT_STARTED'
      : persisted === 'COMPLETED'
      ? (day.clientCompletionMode === 'ALREADY_COMPLETED' ? 'ALREADY_COMPLETED' : 'COMPLETED')
      : persisted === 'MISSED' ? 'MISSED'
      : (persisted === 'OVERDUE' || (isPast && ['IN_PROGRESS', 'PAUSED', 'PENDING'].includes(persisted))) ? 'OVERDUE'
      : (persisted === 'IN_PROGRESS' || persisted === 'PAUSED') ? persisted as RunStatus : 'NOT_STARTED';
    this.buildRunData();
    this.loadLastTimes();
    this.showLogCompletedNotice = false;
    this.showMenu = false;
    this.exercisePage = null;
    this.view = 'day';
    // Phone width: the day page is full screen like the mobile pushed page (styles.scss).
    if (!this.previewMode) document.body.classList.add('client-workout-detail-open');
    if (this.runStatus === 'IN_PROGRESS') this.startTimer();
    window.scrollTo({ top: 0 });
  }

  // -------------------------------------------------------------------------
  // « Dernière fois » (mobile _lastTimes): what the client did the last time, above the sets and under each set
  // -------------------------------------------------------------------------
  private lastTimes = new Map<string, ExerciseLastTime>();
  private lastTimeViews = new Map<string, LastTimeView>();
  private lastTimesRequest?: Subscription;

  /** Read when a day opens. Nothing shows until it comes, or if it fails: the workout works without it. */
  private loadLastTimes(): void {
    this.lastTimesRequest?.unsubscribe();
    this.lastTimes = new Map();
    this.lastTimeViews = new Map();
    const item = this.item;
    // The coach's preview of the client app has no client logged in: nothing to read.
    if (!item || this.previewMode || nothingToLog(item.day) || !item.day?.id) return;
    this.lastTimesRequest = this.exerciseHistories
      .myLastTimes(String(item.day.id), item.plan?.id ? String(item.plan.id) : null)
      .subscribe({
        next: list => {
          if (this.item !== item) return;
          this.lastTimes = new Map(list.map(entry => [entry.key, entry]));
          this.buildLastTimeViews();
        },
        error: () => undefined,
      });
  }

  private buildLastTimeViews(): void {
    this.lastTimeViews = new Map();
    if (!this.item || !this.lastTimes.size) return;
    const words: HistoryWords = { fr: this.fr, weight: kg => `${this.displayWeight(kg)} ${this.weightUnit}` };
    const exercises = allExercises(this.item.day);
    for (const run of this.runExercises) {
      const key = exerciseHistoryKey(run.exercise?.name);
      const lastTime = this.lastTimes.get(key);
      if (!lastTime) continue;
      // The same exercise twice in the workout: the 2nd squat faces the 2nd squat of last time.
      let occurrence = 0;
      for (const exercise of exercises) {
        if (exerciseHistoryKey(exercise?.name) === key) occurrence += 1;
        if (exercise === run.exercise) break;
      }
      const session = sessionForOccurrence(lastTime.last, Math.max(occurrence, 1));
      if (!session) continue;
      const showWeight = this.showExerciseWeight && !this.isCardio(run);
      const metric: ExerciseMetric = !showWeight && lastTime.metric === 'WEIGHT' ? 'REPS' : lastTime.metric;
      const done = sessionDoneLine(session, metric, words);
      if (!done) continue;
      const feel = this.difficulties.find(item => item.value === session.difficulty);
      const lastValue = lastTime.last.value;
      const record = metric === lastTime.metric && lastTime.best != null && lastValue != null && lastTime.best > lastValue + 0.01
        ? metricText(lastTime.best, metric, words) : null;
      const [year, month, day] = String(session.date).split('-').map(Number);
      const date = new Date(year, (month || 1) - 1, day || 1);
      const note = String(session.note ?? '').trim();
      const previous = lastSetsFor(run.sets.map(set => this.normalizedType(set.type)), session);
      this.lastTimeViews.set(run.key, {
        date: date.toLocaleDateString(this.locale, { day: 'numeric', month: 'short', ...yearIfOther(date) }),
        done,
        feel: feel ? this.t(feel.en, feel.fr) : null,
        feelTone: feel ? (feel.value.toLowerCase() as 'easy' | 'good' | 'hard') : null,
        record,
        note: note ? (this.fr ? `« ${note} »` : `“${note}”`) : null,
        metric,
        previous,
        sets: previous.map(set => (set ? historySetText(set, metric, words, showWeight) : null)),
      });
    }
  }

  lastTimeOf(run: RunExercise): LastTimeView | null {
    return this.lastTimeViews.get(run.key) ?? null;
  }

  /** This set last time, in short (« 60 kg × 8 »); null for a warm-up or a set not done last time. */
  lastSetText(run: RunExercise, index: number): string | null {
    return this.lastTimeViews.get(run.key)?.sets[index] ?? null;
  }

  /** The set done today beats the same set last time (shown in green). */
  beatsLast(run: RunExercise, index: number): boolean {
    const view = this.lastTimeViews.get(run.key);
    const previous = view?.previous[index];
    const set = run.sets[index];
    if (!view || !previous || !set) return false;
    return setBeatsLastTime({
      done: set.status === 'COMPLETED',
      // Weights hidden by the coach: only the repetitions (or the time) are compared.
      weight: this.showExerciseWeight && !this.isCardio(run) ? set.weight : previous.weight,
      reps: set.reps, duration: set.duration, durationSec: set.durationSec,
    }, previous, view.metric);
  }

  // -------------------------------------------------------------------------
  // A day of several workouts: one card per workout, each with its title, status and own start (2026-12-15)
  // -------------------------------------------------------------------------
  private openSessions(item: DayItem): void {
    this.stopTimer();
    this.item = null;
    this.exercisePage = null;
    this.player = null;
    this.sessionsItem = item;
    this.view = 'sessions';
    if (!this.previewMode) document.body.classList.add('client-workout-detail-open');
    window.scrollTo({ top: 0 });
  }

  get sessionCards(): { index: number; title: string; status: string; chip: { label: string; color: string; icon?: string };
    exercises: number; minutes: number; names: string; action: string; finished: boolean }[] {
    const item = this.sessionsItem;
    if (!item) return [];
    return playableSessions(item.day).map(index => {
      const view = sessionView(item.day, index);
      const status = sessionStatus(item.day, index);
      const finished = ['COMPLETED', 'MISSED', 'OFF_PLAN'].includes(status);
      const started = ['IN_PROGRESS', 'PAUSED'].includes(status);
      const exercises = allExercises(view);
      return {
        index, status, finished,
        title: sessionTitle(item.day, index, this.fr),
        chip: this.statusChip({ ...item, day: view }),
        exercises: exercises.length,
        minutes: estimatedWorkoutMinutes(view),
        names: exercises.slice(0, 4).map((e: any) => capitalizeFirst(String(e?.exerciseRef?.name || e?.name || ''))).join(' · '),
        action: finished ? this.t('See the workout', 'Voir la séance')
          : started ? this.t('Continue the workout', 'Continuer la séance') : this.t('Start workout', 'Commencer la séance'),
      };
    });
  }

  get sessionsSubtitle(): string {
    const item = this.sessionsItem;
    if (!item) return '';
    const date = new Intl.DateTimeFormat(this.locale, { weekday: 'short', month: 'short', day: 'numeric' }).format(item.date);
    return `${date} · ${this.planLine(item)}`;
  }

  get sessionsDone(): number { return this.sessionCards.filter(card => card.status === 'COMPLETED').length; }

  openSession(index: number): void {
    const item = this.sessionsItem;
    if (!item) return;
    this.openDay({ plan: item.plan, day: sessionView(item.day, index), date: item.date });
  }

  backFromSessions(): void {
    this.sessionsItem = null;
    this.view = this.dayOpenedFrom;
    this.dayOpenedFrom = 'list';
    document.body.classList.remove('client-workout-detail-open');
    this.load();
  }

  /** After a reload: the day of the workouts page, as the server has it now. */
  private refreshSessionsItem(): void {
    const item = this.sessionsItem;
    if (!item) return;
    const plan = this.plans.find(p => p?.id === item.plan?.id);
    const day = (plan?.workoutDays || []).find((d: any) => workoutDayKey(d) === workoutDayKey(item.day));
    if (plan && day) this.sessionsItem = { plan, day, date: item.date };
  }

  backToList(): void {
    if (this.hasPendingDraft && this.canEditWorkout) this.saveProgress();
    // One workout of a day that has several: back to the day's workouts.
    if (this.item?.day?.sessionIndex != null && this.sessionsItem) {
      this.stopTimer();
      this.item = null;
      this.exercisePage = null;
      this.player = null;
      this.view = 'sessions';
      window.scrollTo({ top: 0 });
      this.load();
      return;
    }
    this.stopTimer();
    this.item = null;
    this.exercisePage = null;
    this.player = null;
    this.view = this.dayOpenedFrom;
    this.dayOpenedFrom = 'list';
    document.body.classList.remove('client-workout-detail-open');
    this.load();
  }

  private buildRunData(): void {
    const day = this.item!.day;
    const exercises = allExercises(day);
    const logs: any[] = day.clientExerciseLogs || [];
    this.groups = [];
    this.runExercises = [];
    let groupIndex = 0; let i = 0;
    while (i < exercises.length) {
      const id = this.supersetId(exercises[i]);
      let j = i + 1;
      if (id) while (j < exercises.length && this.supersetId(exercises[j]) === id) j += 1;
      groupIndex += 1;
      const members = exercises.slice(i, j);
      const isSuperset = members.length > 1;
      const label = `${groupIndex}`;
      const letters = members.map((_, index) => `${label}${String.fromCharCode(65 + index)}`);
      const isCircuit = !!id && String(members[0]?.groupType || '').toUpperCase() === 'CIRCUIT';
      const group: ExerciseGroup = {
        label, isSuperset: isSuperset || isCircuit, letters, exercises: [], isCircuit,
        rounds: Math.max(0, ...members.map((m: any) => m?.sets?.length || 0)),
        rest: this.toInt(members[0]?.groupRestSec),
      };
      members.forEach((exercise, index) => {
        const key = group.isSuperset ? `${label}.${index + 1}` : label;
        // By exercise first, by its number only for a log without id (a reordered program must not swap logs).
        const log = logs.find(item => !!exercise?.id && String(item?.exerciseId ?? '') === String(exercise.id))
          ?? logs.find(item => !item?.exerciseId && String(item?.displayNumber ?? '') === key);
        const legacy: SetStatus = log?.completed === true ? 'COMPLETED' : log?.skipped === true ? 'MISSED' : 'PENDING';
        const savedSets: any[] = Array.isArray(log?.sets) ? log.sets : [];
        const run: RunExercise = {
          key, displayLabel: group.isSuperset ? letters[index] : label, exercise,
          completed: log?.completed === true, skipped: log?.skipped === true,
          note: String(log?.note ?? ''), showNote: !!String(log?.note ?? '').trim(),
          difficulty: (['EASY', 'GOOD', 'HARD'].includes(String(log?.difficulty)) ? log.difficulty : '') as ExerciseDifficulty | '',
          sets: (exercise?.sets || []).map((source: any, setIndex: number) => {
            const setNumber = Number(source?.setNumber) || setIndex + 1;
            const saved = savedSets.find(item => Number(item?.setNumber) === setNumber);
            const planned = this.plannedOf(exercise, source);
            // The fields start on the plan (a ✓ is enough); a weight only when the coach set one.
            return {
              setNumber,
              reps: this.toInt(saved?.reps) ?? planned.reps,
              duration: this.toInt(saved?.duration) ?? planned.duration,
              durationSec: this.toInt(saved?.durationSec) ?? planned.durationSec ?? null,
              weight: this.positive(saved?.weight) ?? planned.weight,
              restMin: this.toInt(saved?.restMin) ?? this.toInt(source?.restMin),
              restSec: this.toInt(saved?.restSec) ?? this.toInt(source?.restSec),
              type: saved?.type != null ? String(saved.type) : this.setType(source),
              status: this.normalizeStatus(saved?.status ?? legacy),
            } as RunSet;
          }),
        };
        this.recalculate(run);
        group.exercises.push(run);
        this.runExercises.push(run);
      });
      this.groups.push(group);
      i = j;
    }
  }

  private toInt(value: any): number | null {
    if (value === null || value === undefined || value === '') return null;
    const n = parseInt(String(value), 10);
    return Number.isFinite(n) ? n : null;
  }
  private toNumber(value: any): number | null {
    if (value === null || value === undefined || value === '') return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  /** A weight: 0 or less is « not set » (the coach's editor saves 0 when the field is left empty). */
  private positive(value: any): number | null {
    const n = this.toNumber(value);
    return n != null && n > 0 ? n : null;
  }

  private plannedOf(exercise: any, source: any): PlannedSet {
    return {
      reps: this.toInt(source?.reps),
      duration: this.toInt(source?.duration) ?? this.toInt(exercise?.duration),
      durationSec: this.toInt(source?.durationSec),
      weight: this.positive(source?.weight),
    };
  }

  planned(run: RunExercise, index: number): PlannedSet {
    return this.plannedOf(run.exercise, (run.exercise?.sets || [])[index]);
  }

  /** « 10 rép. · 20 kg », « 10 rép. », « 30 min », « — »: what the coach planned for this set. */
  plannedText(run: RunExercise, index: number): string {
    const planned = this.planned(run, index);
    if (this.isTime(run)) return planned.durationSec != null ? `${planned.durationSec} s` : '—';
    if (this.isCardio(run)) return planned.duration != null ? `${planned.duration} min` : '—';
    const parts = [planned.reps != null ? `${planned.reps} ${this.t('reps', 'rép.')}` : '—'];
    if (this.showExerciseWeight && planned.weight != null) parts.push(`${this.displayWeight(planned.weight)} ${this.weightUnit}`);
    return parts.join(' · ');
  }

  /** What the client did, in the same words: « 8 rép. · 22,5 kg ». */
  doneText(run: RunExercise, set: RunSet): string {
    if (this.isTime(run)) return set.durationSec != null ? `${set.durationSec} s` : '—';
    if (this.isCardio(run)) return set.duration != null ? `${set.duration} min` : '—';
    const parts = [set.reps != null ? `${set.reps} ${this.t('reps', 'rép.')}` : '—'];
    if (this.showExerciseWeight && set.weight != null) parts.push(`${this.displayWeight(set.weight)} ${this.weightUnit}`);
    return parts.join(' · ');
  }

  /** The client entered something else than the plan (shown in colour, for them and for the coach). */
  changed(run: RunExercise, index: number, field: 'amount' | 'weight'): boolean {
    const set = run.sets[index];
    const planned = this.planned(run, index);
    if (field === 'weight') return set.weight != null && set.weight !== planned.weight;
    if (this.isTime(run)) return set.durationSec != null && set.durationSec !== planned.durationSec;
    return this.isCardio(run) ? set.duration != null && set.duration !== planned.duration : set.reps != null && set.reps !== planned.reps;
  }
  private normalizeStatus(value: any): SetStatus {
    const status = String(value || '').trim().toUpperCase();
    return status === 'COMPLETED' || status === 'MISSED' ? status : 'PENDING';
  }
  private setType(set: any): string {
    const raw = set?.type ?? set?.setType ?? set?.workoutSetType ?? set?.typeSet ?? set?.exerciseSetType ?? set?.set_type;
    return this.normalizedType(raw);
  }
  normalizedType(raw: any): string {
    const value = String(raw ?? 'REGULAR').trim().toUpperCase().replace(/[\s-]+/g, '_');
    if (value === 'W' || value === 'WARMUP' || value === 'WARM_UP') return 'WARM_UP';
    if (value === 'D' || value === 'DROPSET' || value === 'DROP_SET') return 'DROP_SET';
    if (value === 'F' || value === 'FAILURE') return 'FAILURE';
    return 'REGULAR';
  }

  exerciseStatus(run: RunExercise): string {
    if (!run.sets.length) return run.completed ? 'COMPLETED' : run.skipped ? 'MISSED' : 'PENDING';
    const statuses = run.sets.map(set => set.status);
    if (statuses.every(status => status === 'PENDING')) return 'PENDING';
    if (statuses.every(status => status === 'COMPLETED')) return 'COMPLETED';
    if (statuses.every(status => status === 'MISSED')) return 'MISSED';
    if (statuses.some(status => status === 'PENDING')) return 'IN_PROGRESS';
    return 'PARTIALLY_COMPLETED';
  }

  private recalculate(run: RunExercise): void {
    const status = this.exerciseStatus(run);
    run.completed = status === 'COMPLETED';
    run.skipped = status === 'MISSED';
  }

  count(run: RunExercise, status: SetStatus): number { return run.sets.filter(set => set.status === status).length; }

  get canEditWorkout(): boolean { return ['IN_PROGRESS', 'PAUSED', 'LOG_WORKOUT', 'EDIT'].includes(this.runStatus); }
  get isFinished(): boolean { return this.runStatus === 'COMPLETED' || this.runStatus === 'ALREADY_COMPLETED'; }
  /** Les séries d'échauffement ne comptent pas dans les totaux (sauf si la séance n'a que des échauffements). */
  private get countedSets(): RunSet[] {
    const all = this.runExercises.flatMap(run => run.sets);
    const regular = all.filter(set => this.normalizedType(set.type) !== 'WARM_UP');
    return regular.length ? regular : all;
  }
  private counted(status: SetStatus): number { return this.countedSets.filter(set => set.status === status).length; }
  get totalSets(): number { return this.countedSets.length; }
  get doneSets(): number { return this.counted('COMPLETED'); }
  get missedSets(): number { return this.counted('MISSED'); }
  /** Séries en attente du total affiché (sans les échauffements) ; `pendingSets` garde toutes les séries à renseigner. */
  get pendingCountedSets(): number { return this.counted('PENDING'); }
  get pendingSets(): number { return this.runExercises.reduce((sum, run) => sum + this.count(run, 'PENDING'), 0); }
  get reviewedExercises(): number { return this.runExercises.filter(run => this.exerciseStatus(run) === 'COMPLETED').length; }
  get progress(): number { return this.totalSets ? Math.min((this.doneSets + this.missedSets) / this.totalSets, 1) : 0; }

  /** First exercise that still has work to do while the session is running. */
  get currentKey(): string | null {
    if (this.runStatus !== 'IN_PROGRESS' && this.runStatus !== 'PAUSED') return null;
    return this.runExercises.find(run => run.sets.length > 0 && this.count(run, 'PENDING') > 0)?.key ?? null;
  }

  get formattedTime(): string {
    const h = Math.floor(this.elapsedSeconds / 3600);
    const m = Math.floor((this.elapsedSeconds % 3600) / 60);
    const s = this.elapsedSeconds % 60;
    return (h === 0 ? [m, s] : [h, m, s]).map(value => String(value).padStart(2, '0')).join(':');
  }

  get dayHeaderTitle(): string { return this.item ? workoutDayTitle(this.item.day, this.fr) : ''; }

  /** The description the coach wrote for this day (rest notes too). */
  get dayCoachText(): string | null { return this.clean((this.item?.day as any)?.description); }
  get dayHeaderSubtitle(): string {
    if (!this.item) return '';
    const date = new Intl.DateTimeFormat(this.locale, { weekday: 'short', month: 'short', day: 'numeric' }).format(this.item.date);
    return `${date} · ${this.planLine(this.item)}`;
  }

  /** The day opened was paused (the coach was blocked): no « overdue » warning. */
  get runPausedDay(): boolean { return !!this.item && this.pausedDay(this.item.date); }

  get runBadge(): { label: string; color: string } {
    const labels: Record<RunStatus, string> = {
      NOT_STARTED: this.t('Not started', 'Non commencé'), IN_PROGRESS: this.t('In progress', 'En cours'),
      PAUSED: this.t('Paused', 'En pause'), LOG_WORKOUT: this.t('Logging afterwards', 'Saisie après coup'),
      OVERDUE: this.runPausedDay ? this.t('Paused', 'En pause') : this.t('Overdue', 'En retard'), MISSED: this.t('Missed', 'Manqué'),
      COMPLETED: this.t('Finished', 'Terminée'), ALREADY_COMPLETED: this.t('Finished (logged afterwards)', 'Terminée (saisie après coup)'),
      EDIT: this.t('Editing', 'Modification'),
    };
    const color = this.runStatus === 'OVERDUE' && this.runPausedDay ? 'var(--yc-text-secondary)'
      : this.runStatus === 'OVERDUE' ? '#D99100' : this.runStatus === 'MISSED' ? '#D93A3A'
      : this.runStatus === 'IN_PROGRESS' || this.runStatus === 'LOG_WORKOUT' ? 'var(--yc-primary)'
      : this.runStatus === 'PAUSED' ? '#B57A00' : this.isFinished ? '#1E8E4E' : 'var(--yc-text-secondary)';
    return { label: labels[this.runStatus], color };
  }

  badgeColor(run: RunExercise): string {
    const status = this.exerciseStatus(run);
    return status === 'COMPLETED' ? '#1E8E4E' : status === 'MISSED' ? '#D93A3A'
      : this.currentKey === run.key ? 'var(--yc-primary)' : 'var(--yc-active-bg)';
  }

  /** An exercise made only of warm-up sets (its sets are shown and logged like the others). */
  isWarmup(run: RunExercise): boolean {
    return run.sets.length > 0 && run.sets.every(set => this.normalizedType(set.type) === 'WARM_UP');
  }
  /** Bloc « Échauffement » : les exercices d'échauffement (seuls, pas dans un groupe) placés tout en haut de la séance. */
  get warmupGroups(): number {
    let n = 0;
    while (n < this.groups.length && !this.groups[n].isSuperset && this.groups[n].exercises.length > 0
      && this.groups[n].exercises.every(run => this.isWarmup(run))) n += 1;
    return n;
  }

  isCardio(run: RunExercise): boolean { return run.exercise?.type === 'CARDIO' && !this.isTime(run); }

  /** Exercice au temps (circuit « 30 s ») : la valeur est en secondes. */
  isTime(run: RunExercise): boolean { return String(run.exercise?.measure || '').toUpperCase() === 'TIME'; }

  amountValue(run: RunExercise, set: RunSet): number | null {
    return (this.isTime(run) ? set.durationSec : this.isCardio(run) ? set.duration : set.reps) ?? null;
  }

  amountHeader(run: RunExercise): string {
    return this.isTime(run) ? this.t('SEC', 'SEC') : this.isCardio(run) ? this.t('MIN', 'MIN') : this.t('REPS', 'RÉP.');
  }

  amountUnit(run: RunExercise): string {
    return this.isTime(run) ? 's' : this.isCardio(run) ? 'min' : '';
  }

  /** « 3 séries », ou « 3 tours » pour un exercice de circuit. */
  setsWord(exercise: any, n: number): string {
    const circuit = !!exercise?.supersetGroupId && String(exercise?.groupType || '').toUpperCase() === 'CIRCUIT';
    const s = n > 1 ? 's' : '';
    return circuit ? this.t(`${n} round${s}`, `${n} tour${s}`) : this.t(`${n} set${s}`, `${n} série${s}`);
  }

  /** « Circuit · 3 tours · 1 → 2 → 3, repos 60 s entre les tours », « Superset · alternez 2A → 2B, repos 90 s après la paire ». */
  groupHint(group: ExerciseGroup): string {
    const rest = group.rest != null ? `${group.rest} s` : '';
    if (group.isCircuit) {
      // Mêmes repères que les cartes (3A, 3B, 3C) et que l'appli mobile.
      const order = group.letters.join(' → ');
      return this.t(
        `Circuit · ${group.rounds} round${group.rounds === 1 ? '' : 's'} · ${order}${rest ? `, rest ${rest} between rounds` : ''}`,
        `Circuit · ${group.rounds} tour${group.rounds === 1 ? '' : 's'} · ${order}${rest ? `, repos ${rest} entre les tours` : ''}`,
      );
    }
    const order = group.letters.join(' → ');
    return this.t(
      `Superset · alternate ${order}, rest ${rest ? rest + ' ' : ''}after the pair`,
      `Superset · alternez ${order}, repos ${rest ? rest + ' ' : ''}après la paire`,
    );
  }
  hasVideo(run: RunExercise): boolean { return !!this.videoLink(run); }
  coachNote(run: RunExercise): string | null { return this.clean(run.exercise?.coachNote ?? run.exercise?.notes) ?? this.clean(run.exercise?.exerciseRef?.coachNote); }

  private clean(value: any): string | null {
    const text = String(value ?? '').trim();
    return !text || text.toLowerCase() === 'null' ? null : text;
  }

  formatRest(min: number | null | undefined, sec: number | null | undefined): string | null {
    const m = Number(min || 0); const s = Number(sec || 0);
    if (!m && !s) return null;
    if (m > 0 && !s) return `${m} min`;
    if (!m) return `${s} s`;
    return `${m} min ${s} s`;
  }

  exerciseSummary(run: RunExercise): string {
    const sets: any[] = run.exercise?.sets || [];
    if (!sets.length) return run.exercise?.muscle || '';
    const rest = this.formatRest(this.toInt(sets[0]?.restMin), this.toInt(sets[0]?.restSec));
    const volume = this.exerciseVolume(run.exercise);
    return rest ? `${volume} · ${this.t('Rest', 'Repos')} ${rest}` : volume;
  }

  setTypeChip(set: RunSet): { text: string; color: string } | null {
    switch (this.normalizedType(set.type)) {
      case 'WARM_UP': return { text: this.t('Warm-up', 'Échauf.'), color: '#D97706' };
      case 'DROP_SET': return { text: this.t('Drop set', 'Dégressive'), color: '#7455D9' };
      case 'FAILURE': return { text: this.t('Failure', 'Échec'), color: '#D93A3A' };
      default: return null;
    }
  }

  /** Number shown for regular sets: warm-up / drop / failure sets are not counted. */
  regularNumber(run: RunExercise, index: number): number {
    return run.sets.slice(0, index + 1).filter(set => this.normalizedType(set.type) === 'REGULAR').length;
  }

  get weightUnit(): string { return this.coachSettings.getWeightUnit(); }

  displayWeight(kg: number | null): string {
    if (kg == null) return '';
    const value = this.coachSettings.convertWeightFromKg(kg);
    if (value == null) return '';
    const rounded = Math.round(value * 10) / 10;
    const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
    return this.fr ? text.replace('.', ',') : text;
  }

  onWeightInput(set: RunSet, value: string): void {
    const entered = parseFloat(String(value).replace(',', '.'));
    set.weight = Number.isFinite(entered) && entered > 0 ? this.coachSettings.convertWeightToKg(entered) : null;
    this.scheduleDraftSave();
  }

  onAmountInput(run: RunExercise, set: RunSet, value: string): void {
    const n = parseInt(String(value), 10);
    if (this.isTime(run)) set.durationSec = Number.isFinite(n) ? n : null;
    else if (this.isCardio(run)) set.duration = Number.isFinite(n) ? n : null;
    else set.reps = Number.isFinite(n) ? n : null;
    this.scheduleDraftSave();
  }

  setSetStatus(run: RunExercise, set: RunSet, status: SetStatus): void {
    if (!this.canEditWorkout || this.saving) return;
    set.status = set.status === status ? 'PENDING' : status;
    this.recalculate(run);
    // Rapid taps are grouped into one request.
    this.scheduleDraftSave();
  }

  toggleNote(run: RunExercise): void { run.showNote = !(run.showNote || !!run.note); }
  onNoteInput(): void { this.scheduleDraftSave(); }

  // Run status
  private setRunStatus(status: RunStatus): void {
    this.runStatus = status;
    if (status === 'IN_PROGRESS') { this.startTimer(); this.saveProgress(); }
    else { this.stopTimer(); if (status === 'PAUSED') this.saveProgress(); }
  }

  startWorkout(): void { this.setRunStatus('IN_PROGRESS'); }

  // -------------------------------------------------------------------------
  // Mode guidé : une série à la fois (mobile WorkoutPlayerScreen), sur les mêmes séries que la page.
  // -------------------------------------------------------------------------
  player: { groups: PlayerRunGroup[]; startGroup: number | null; getReady: boolean } | null = null;

  /** Le mode guidé démarre (ou reprend) la séance : jamais un autre jour, ni dans l'aperçu du coach. */
  get canOpenPlayer(): boolean {
    return !this.previewMode && !this.isFutureDay && !this.nothingToDo && ['NOT_STARTED', 'IN_PROGRESS', 'PAUSED'].includes(this.runStatus);
  }

  openPlayer(startGroup: number | null = null): void {
    if (!this.canOpenPlayer || this.saving) return;
    // Premier démarrage : compte à rebours « Préparez-vous ! » avant la première série.
    const getReady = this.runStatus === 'NOT_STARTED';
    if (this.runStatus !== 'IN_PROGRESS') this.setRunStatus('IN_PROGRESS');
    const warmups = this.warmupGroups;
    this.player = {
      startGroup,
      getReady,
      groups: this.groups.map((group, index) => ({
        warmup: index < warmups,
        grouped: group.isSuperset, circuit: !!group.isCircuit, restSec: group.rest ?? null,
        exercises: group.exercises.map(run => ({
          key: run.key, displayLabel: run.displayLabel, exercise: run.exercise, sets: run.sets,
          planned: run.sets.map((_, index) => this.planned(run, index)),
          cardio: this.isCardio(run), timed: this.isTime(run), hasVideo: this.hasVideo(run),
        })),
      })),
    };
  }

  playerSetStatus(event: { run: PlayerRun; index: number; status: SetStatus }): void {
    const run = this.runExercises.find(item => item.key === event.run.key);
    if (!run) return;
    run.sets[event.index].status = event.status;
    this.recalculate(run);
    this.scheduleDraftSave();
  }

  playerPaused(paused: boolean): void { this.setRunStatus(paused ? 'PAUSED' : 'IN_PROGRESS'); }

  // -------------------------------------------------------------------------
  // Difficulté ressentie : une question par exercice, une fois ses séries passées.
  // -------------------------------------------------------------------------
  readonly difficulties: { value: ExerciseDifficulty; en: string; fr: string }[] = [
    { value: 'EASY', en: 'Easy', fr: 'Facile' },
    { value: 'GOOD', en: 'Just right', fr: 'Bien' },
    { value: 'HARD', en: 'Hard', fr: 'Dur' },
  ];

  /** La question vient quand l'exercice est fini (plus de série en attente, au moins une faite). */
  canRate(run: RunExercise): boolean {
    return this.count(run, 'PENDING') === 0 && this.count(run, 'COMPLETED') > 0;
  }

  setDifficulty(run: RunExercise, value: ExerciseDifficulty): void {
    run.difficulty = run.difficulty === value ? '' : value;
    this.scheduleDraftSave();
  }

  difficultyLabel(run: RunExercise): string {
    const found = this.difficulties.find(item => item.value === run.difficulty);
    return found ? this.t(found.en, found.fr) : '';
  }

  playerOpenExercise(playerRun: PlayerRun): void {
    const run = this.runExercises.find(item => item.key === playerRun.key);
    if (run) this.openExercise(run, this.hasVideo(run), true);
  }

  closePlayer(finish: boolean): void {
    this.player = null;
    if (finish) this.finishWorkout();
  }

  /** Nom de l'exercice où le client s'est arrêté (bandeau « Continuer série par série »). */
  get currentExerciseName(): string {
    const run = this.runExercises.find(item => item.key === this.currentKey);
    return run ? this.exerciseName(run) : '';
  }
  togglePause(): void { this.setRunStatus(this.runStatus === 'IN_PROGRESS' ? 'PAUSED' : 'IN_PROGRESS'); }

  enterLogCompletedMode(): void {
    this.setRunStatus('LOG_WORKOUT');
    this.showLogCompletedInfo();
  }

  /** Leave « Log completed » without saving: the workout opens again as it was saved. */
  cancelLog(): void {
    if (this.item) this.openDay(this.item);
  }

  private showLogCompletedInfo(): void {
    this.showLogCompletedNotice = true;
    if (this.noticeTimer) clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => (this.showLogCompletedNotice = false), 5000);
  }

  confirm(): void {
    const run = this.confirmation?.run;
    this.confirmation = null;
    run?.();
  }

  cancelWorkout(): void {
    this.showMenu = false;
    this.confirmation = {
      title: this.t('Cancel this workout?', 'Annuler cet entraînement ?'),
      text: this.t('Every set goes back to pending and the timer restarts from zero. What you entered is lost.',
        'Toutes les séries repassent en attente et le chrono repart de zéro. Ce que vous avez saisi sera perdu.'),
      label: this.t('Cancel workout', 'Annuler l’entraînement'),
      run: () => this.resetWorkout(),
    };
  }

  private resetWorkout(): void {
    this.stopTimer();
    this.elapsedSeconds = 0;
    this.runStatus = 'NOT_STARTED';
    // Back to the coach's plan: statuses pending and the values entered replaced by the planned ones.
    this.runExercises.forEach(run => {
      run.sets.forEach((set, index) => {
        const planned = this.planned(run, index);
        Object.assign(set, { status: 'PENDING', reps: planned.reps, duration: planned.duration, weight: planned.weight });
      });
      if (!run.sets.length) { run.completed = false; run.skipped = false; } else this.recalculate(run);
    });
    this.updateStatus('PENDING');
  }

  markAsMissed(): void {
    this.confirmation = {
      title: this.t('Mark as missed?', 'Marquer comme manqué ?'),
      text: this.t('The workout will be saved as not done and your coach will be notified.',
        'L’entraînement sera enregistré comme non fait et votre coach sera prévenu.'),
      label: this.t('Mark as missed', 'Marquer comme manqué'),
      run: () => this.updateStatus('MISSED'),
    };
  }

  private confirmMissedEmpty(): void {
    this.confirmation = {
      title: this.t('No set done', 'Aucune série faite'),
      text: this.t('No set was done: the workout will be saved as missed and your coach will be notified.',
        'Aucune série faite : la séance sera enregistrée comme manquée et votre coach sera prévenu.'),
      label: this.t('Save as missed', 'Enregistrer comme manquée'),
      run: () => { this.stopTimer(); this.updateStatus('MISSED'); },
    };
  }

  // -------------------------------------------------------------------------
  // Edit a finished workout (client corrections, CLIENT_EDIT_DAYS on the server)
  // -------------------------------------------------------------------------
  private editStartedFrom: RunStatus | null = null;

  /** Last day a finished workout can still be corrected: the workout's date + 7 days. */
  get editDeadline(): Date | null {
    return this.item ? new Date(this.item.date.getFullYear(), this.item.date.getMonth(), this.item.date.getDate() + CLIENT_EDIT_DAYS) : null;
  }

  get canModify(): boolean {
    const deadline = this.editDeadline;
    return !this.previewMode && !this.nothingToDo && (this.isFinished || this.runStatus === 'MISSED') && !!deadline
      && this.today.getTime() <= deadline.getTime();
  }

  get editDeadlineLabel(): string {
    const deadline = this.editDeadline;
    return deadline ? new Intl.DateTimeFormat(this.locale, { day: 'numeric', month: 'long' }).format(deadline) : '';
  }

  startEdit(): void {
    if (!this.canModify) return;
    this.editStartedFrom = this.runStatus;
    this.runStatus = 'EDIT';
  }

  /** Back to the saved workout: the sets and notes are read again from the day. */
  cancelEdit(): void {
    if (!this.item) return;
    this.overallNote = this.item.day.overallWorkoutNote || '';
    this.buildRunData();
    // New run objects: « Dernière fois » is matched to them again (the answer read at opening is kept).
    this.buildLastTimeViews();
    this.runStatus = this.editStartedFrom || 'COMPLETED';
    this.editStartedFrom = null;
  }

  /** Same rules as "Log completed": every set done or missed; nothing done → missed (confirmed). */
  saveEdit(): void {
    if (this.pendingSets > 0) { this.showLogCompletedInfo(); return; }
    if (this.nothingDone) { this.confirmMissedEmpty(); return; }
    const day = this.item?.day;
    // A missed workout corrected later is « logged afterwards », unless it had been timed (its duration is kept).
    const alreadyCompleted = day?.clientCompletionMode === 'ALREADY_COMPLETED'
      || (this.editStartedFrom === 'MISSED' && !this.elapsedSeconds);
    this.updateStatus('COMPLETED', alreadyCompleted);
  }

  /** Rest day or workout without exercise: nothing to start, log, complete or miss. */
  get nothingToDo(): boolean { return !!this.item && nothingToLog(this.item.day); }

  /** Day not reached yet: no start, log, completion or miss in advance. */
  get isFutureDay(): boolean { return !!this.item && this.item.date.getTime() > this.today.getTime(); }

  /** Nothing done (no completed set, no completed exercise without sets): the workout is saved as missed. */
  private get nothingDone(): boolean {
    return this.runExercises.length > 0 && this.runExercises.every(run => run.sets.length
      ? run.sets.every(set => set.status !== 'COMPLETED') : !run.completed);
  }

  finishWorkout(): void {
    const alreadyCompleted = this.runStatus === 'LOG_WORKOUT';
    if (alreadyCompleted && this.pendingSets > 0) { this.showLogCompletedInfo(); return; }
    if (!alreadyCompleted && this.pendingSets > 0) { this.showFinishSheet = true; return; }
    // Every set already marked missed by hand: no finish sheet, so the "missed" result is confirmed here.
    if (this.nothingDone) { this.confirmMissedEmpty(); return; }
    this.stopTimer();
    this.updateStatus('COMPLETED', alreadyCompleted, true);
  }

  confirmFinish(): void {
    this.showFinishSheet = false;
    this.runExercises.forEach(run => {
      run.sets.forEach(set => { if (set.status === 'PENDING') set.status = 'MISSED'; });
      if (run.sets.length) this.recalculate(run);
    });
    this.stopTimer();
    this.updateStatus(this.nothingDone ? 'MISSED' : 'COMPLETED', false, true);
  }

  get finishPending(): number { return this.pendingSets; }
  get finishPendingText(): string {
    const n = this.pendingSets;
    const pending = this.fr
      ? `${n} série${n > 1 ? 's sont encore en attente et seront marquées' : ' est encore en attente et sera marquée'} comme manquée${n > 1 ? 's' : ''}.`
      : enOrAr(`${n} set${n > 1 ? 's are' : ' is'} still pending and will be marked as missed.`);
    if (!this.nothingDone) return pending;
    return `${pending} ${this.t('No set was done: the workout will be saved as missed.', 'Aucune série faite : la séance sera enregistrée comme manquée.')}`;
  }

  completeRemaining(run: RunExercise): void {
    run.sets.forEach(set => { if (set.status === 'PENDING') set.status = 'COMPLETED'; });
    this.recalculate(run);
    this.scheduleDraftSave();
  }

  askSkip(run: RunExercise): void { this.skipTarget = run; }
  confirmSkip(): void {
    const run = this.skipTarget;
    this.skipTarget = null;
    if (!run) return;
    run.sets.forEach(set => (set.status = 'MISSED'));
    if (!run.sets.length) { run.completed = false; run.skipped = true; } else this.recalculate(run);
    this.scheduleDraftSave();
  }

  // Saving (mobile _saveProgress / _scheduleDraftSave / _updateStatus)
  private payload(status: string, alreadyCompleted: boolean): any {
    const day = this.item!.day;
    this.tick(); // the time at this very moment (M14)
    return {
      id: day.id,
      status,
      workoutElapsedSeconds: alreadyCompleted ? 0 : this.elapsedSeconds,
      clientCompletionMode: alreadyCompleted ? 'ALREADY_COMPLETED' : 'TRACKED',
      overallWorkoutNote: this.overallNote.trim(),
      clientExerciseLogs: this.runExercises.map(run => ({
        exerciseId: run.exercise?.id,
        displayNumber: run.key,
        completed: run.completed,
        skipped: run.skipped,
        exerciseStatus: this.exerciseStatus(run),
        note: run.note.trim(),
        ...(run.difficulty ? { difficulty: run.difficulty } : {}),
        // The plan of each set is kept with the result (as the mobile app does): the coach compares planned and done
        // even after changing the program.
        sets: run.sets.map((set, index) => {
          const planned = this.planned(run, index);
          return { ...set, plannedReps: planned.reps, plannedDuration: planned.duration, plannedDurationSec: planned.durationSec ?? null, plannedWeight: planned.weight };
        }),
      })),
      ...(day.dayNumber != null ? { dayNumber: day.dayNumber } : {}),
      // One workout of a day that has several: the server logs only this one (2026-12-15).
      ...(day.sessionIndex != null ? { sessionIndex: day.sessionIndex } : {}),
    };
  }

  private applyToDay(payload: any): void {
    const day = this.item?.day;
    if (!day) return;
    // The whole day kept on the workouts page follows (its status is worked out from all its workouts).
    if (payload.sessionIndex != null && this.sessionsItem) applyWorkoutSessionUpdate(this.sessionsItem.day, payload);
    Object.assign(day, {
      status: payload.status, workoutElapsedSeconds: payload.workoutElapsedSeconds,
      clientCompletionMode: payload.clientCompletionMode, overallWorkoutNote: payload.overallWorkoutNote,
      clientExerciseLogs: payload.clientExerciseLogs,
    });
  }

  private saveProgress(): void {
    if (!this.item) return;
    this.hasPendingDraft = false;
    if (this.draftTimer) clearTimeout(this.draftTimer);
    const payload = this.payload('IN_PROGRESS', false);
    this.applyToDay(payload);
    this.sendDraft(this.item.plan.id, workoutDayKey(this.item.day), payload);
  }

  /**
   * A draft: kept on this device first (M16), then sent in the queue (M15). Not tied to the page: a save sent while
   * leaving it must still reach the server. A refusal is said; no network: the copy waits (note « Enregistré sur cet
   * appareil »), sent again when the network is back or when the page opens again.
   */
  private sendDraft(planId: string, dayKey: string, payload: any): void {
    const draft: LocalWorkoutDraft = { planId, dayKey, savedAt: Date.now(), payload };
    writeLocalDraft(this.storage, draft);
    this.enqueue({
      kind: 'draft', planId, dayKey, payload,
      ok: () => {
        clearLocalDraft(this.storage, planId, dayKey, draft.savedAt);
        if (!this.destroyed) this.offlineSaved = false;
      },
      failed: (error) => {
        if (isNetworkError(error) || error?.status >= 500) {
          if (!this.destroyed) this.offlineSaved = isNetworkError(error);
          return;
        }
        // Refused for good (7 days over, day not reached…): the copy would be refused again.
        clearLocalDraft(this.storage, planId, dayKey, draft.savedAt);
        if (!this.destroyed && error?.status >= 400 && error?.status < 500) this.showToast(this.serverMessage(error), 'error');
      },
    });
  }

  private enqueue(job: Omit<DaySave, 'seq'>): void {
    const seq = ++this.saveSeq;
    (job.kind === 'draft' ? this.latestDraft : this.latestFinal).set(job.dayKey, seq);
    this.saveQueue.next({ ...job, seq });
  }

  private send(job: DaySave): Observable<unknown> {
    // A newer draft, or the end of this workout, follows in the queue: this one is old already (not sent).
    if (job.kind === 'draft'
      && ((this.latestDraft.get(job.dayKey) ?? 0) > job.seq || (this.latestFinal.get(job.dayKey) ?? 0) > job.seq)) {
      job.skipped?.();
      return EMPTY;
    }
    return this.workoutDayService.updateWorkoutDay(job.payload, job.planId).pipe(
      tap({ next: response => job.ok?.(response), error: error => job.failed?.(error) }),
      catchError(() => EMPTY),
    );
  }

  /** localStorage, or null when the browser refuses it (every read and write is in a try/catch). */
  private get storage(): Storage | null {
    try {
      return typeof localStorage === 'undefined' ? null : localStorage;
    } catch {
      return null;
    }
  }

  /**
   * M16: the drafts this device kept that the server does not have: shown at once in the days, then sent again. A
   * day finished on the server (or done further on another device) keeps the server's version: the copy is dropped.
   */
  private resendLocalDrafts(): void {
    if (this.previewMode) return;
    const store = this.storage;
    if (!store) return;
    for (const plan of this.plans) {
      if (!plan?.id) continue;
      for (const day of plan.workoutDays || []) {
        this.resendLocalDraft(store, plan, workoutDayKey(day), day, sent => Object.assign(day, {
          status: sent.status, workoutElapsedSeconds: sent.workoutElapsedSeconds,
          clientCompletionMode: sent.clientCompletionMode, overallWorkoutNote: sent.overallWorkoutNote,
          clientExerciseLogs: sent.clientExerciseLogs,
        }));
        // Each workout of a day that has several keeps its own copy (2026-12-15).
        if (playableSessions(day).length > 1) {
          for (const index of playableSessions(day)) {
            const view = sessionView(day, index);
            this.resendLocalDraft(store, plan, workoutDayKey(view), view, sent => applyWorkoutSessionUpdate(day, sent));
          }
        }
      }
    }
  }

  private resendLocalDraft(store: Storage, plan: any, dayKey: string, current: any, show: (sent: any) => void): void {
    const kept = readLocalDraft(store, plan.id, dayKey);
    if (!kept) return;
    const id = `${plan.id}.${dayKey}`;
    if (!localDraftNeeded(kept, current)) {
      if (!this.resending.has(id)) clearLocalDraft(store, plan.id, dayKey, kept.savedAt);
      return;
    }
    const sent = kept.payload;
    show(sent);
    if (this.resending.has(id)) return;
    this.resending.add(id);
    this.enqueue({
      kind: 'draft', planId: plan.id, dayKey, payload: sent,
      ok: () => {
        this.resending.delete(id);
        clearLocalDraft(store, plan.id, dayKey, kept.savedAt);
        if (!this.destroyed) this.offlineSaved = false;
      },
      failed: (error) => {
        this.resending.delete(id);
        if (isNetworkError(error) || error?.status >= 500) {
          if (!this.destroyed && isNetworkError(error)) this.offlineSaved = true;
          return;
        }
        clearLocalDraft(store, plan.id, dayKey, kept.savedAt);
      },
      skipped: () => this.resending.delete(id),
    });
  }

  /** Back online: what waits on this device goes now. */
  @HostListener('window:online')
  onBackOnline(): void {
    if (this.destroyed) return;
    if (this.item && this.hasPendingDraft && this.canEditWorkout) this.saveProgress();
    this.resendLocalDrafts();
  }

  scheduleDraftSave(): void {
    // While editing a finished workout or logging one afterwards nothing is saved until « Save »: a draft is sent as
    // in progress and would reopen the day as a live workout with its timer running.
    if (!this.canEditWorkout || this.runStatus === 'EDIT' || this.runStatus === 'LOG_WORKOUT') return;
    this.hasPendingDraft = true;
    if (this.draftTimer) clearTimeout(this.draftTimer);
    this.draftTimer = setTimeout(() => this.saveProgress(), 400);
  }

  /** [celebrate]: « Finish workout » and « Log completed », the only two celebrated (never a correction). */
  private updateStatus(status: 'PENDING' | 'MISSED' | 'COMPLETED', alreadyCompleted = false, celebrate = false): void {
    if (this.saving || !this.item) return;
    if (this.draftTimer) clearTimeout(this.draftTimer);
    this.hasPendingDraft = false;
    this.saving = true;
    const item = this.item;
    const planId = item.plan.id;
    const dayKey = workoutDayKey(item.day);
    const live = this.runStatus === 'IN_PROGRESS' || this.runStatus === 'PAUSED';
    const payload = this.payload(status, alreadyCompleted);
    if (status === 'PENDING') {
      // « Annuler l'entraînement »: what this device kept is dropped too.
      clearLocalDraft(this.storage, planId, dayKey);
    } else if (live) {
      // A live workout ended without network: its sets stay on this device (as a draft) until the end is sent.
      writeLocalDraft(this.storage, { planId, dayKey, savedAt: Date.now(), payload: { ...payload, status: 'IN_PROGRESS' } });
    }
    // In the queue (M15): after the drafts already asked, never before; one end only (`saving`).
    this.enqueue({
      kind: 'final', planId, dayKey, payload,
      ok: () => {
        clearLocalDraft(this.storage, planId, dayKey);
        if (this.destroyed) return;
        this.saving = false;
        this.offlineSaved = false;
        if (this.item !== item) return;
        this.applyToDay(payload);
        this.runStatus = status === 'COMPLETED' ? (alreadyCompleted ? 'ALREADY_COMPLETED' : 'COMPLETED')
          : status === 'PENDING' ? 'NOT_STARTED' : status;
        // Celebrated once the server has it; a refusal or an error never is (no « Workout saved » under it).
        if (celebrate && status === 'COMPLETED') { this.celebration = this.celebrationView(alreadyCompleted); return; }
        this.showToast(status === 'PENDING' ? this.t('Workout cancelled', 'Séance annulée')
          : status === 'MISSED' ? this.t('Workout saved as missed', 'Séance enregistrée comme manquée')
          : this.t('Workout saved', 'Séance enregistrée'), 'success');
      },
      failed: (error) => {
        if (this.destroyed) return;
        this.saving = false;
        if (isNetworkError(error)) {
          this.offlineSaved = live;
          this.showToast(this.t('No connection: the workout is not saved yet. Try again when you are back online.',
            'Pas de connexion : la séance n’est pas encore enregistrée. Réessayez dès le retour du réseau.'), 'error');
          return;
        }
        // A refusal of the server says why (e.g. the 7 days to correct a workout are over), in the client's language.
        this.showToast(this.serverMessage(error), 'error');
      },
    });
  }

  // -------------------------------------------------------------------------
  // « Workout complete! » (mobile WorkoutCelebrationScreen)
  // -------------------------------------------------------------------------
  celebration: CelebrationView | null = null;

  private celebrationView(alreadyCompleted: boolean): CelebrationView {
    const day = this.item!.day;
    return workoutCelebration({
      title: this.dayHeaderTitle,
      // Logged afterwards: nothing was timed, so no duration.
      durationSeconds: alreadyCompleted ? null : this.elapsedSeconds,
      doneSets: this.doneSets,
      totalSets: this.totalSets,
      doneExercises: this.runExercises.filter(run => run.sets.length ? this.count(run, 'COMPLETED') > 0 : run.completed).length,
      totalExercises: this.runExercises.length,
      seed: String(day.id || `${this.item!.plan.id}-${day.dayNumber}`),
    }, this.fr);
  }

  /** « Done »: back to the program, as on mobile. */
  closeCelebration(): void {
    this.celebration = null;
    this.backToList();
  }

  /** M14: counts from the real clock, like the guided player: right after a locked screen or a tab in the background. */
  private startTimer(): void {
    this.stopTimer();
    this.runningSince = Date.now();
    this.runningFrom = this.elapsedSeconds;
    this.timer = setInterval(() => this.tick(), 1000);
  }

  /** The time now; a pause that came without stopping the timer is not counted. */
  private tick(): void {
    if (this.runningSince === null) return;
    if (this.runStatus !== 'IN_PROGRESS') {
      this.runningFrom = this.elapsedSeconds;
      this.runningSince = Date.now();
      return;
    }
    this.elapsedSeconds = elapsedSince(this.runningFrom, this.runningSince, Date.now());
  }

  private stopTimer(): void {
    this.tick();
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.runningSince = null;
  }

  /** Back to the tab: the timer shows the right time at once (the interval slept). */
  @HostListener('document:visibilitychange')
  onVisible(): void {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') this.tick();
  }

  // -------------------------------------------------------------------------
  // Exercise page (mobile ExerciseDetailScreen)
  // -------------------------------------------------------------------------
  /** Fiche ouverte depuis la séance guidée : seulement la vidéo, le nom et les textes (pas les séries). */
  exerciseSimple = false;

  openExercise(run: RunExercise, autoplay = false, simple = false): void {
    if (this.saving) return;
    this.exercisePage = run;
    this.exerciseSimple = simple;
    this.startedFromExercise = false;
    this.stopVideo();
    if (autoplay && this.hasVideo(run)) this.playVideo();
    window.scrollTo({ top: 0 });
  }

  closeExercise(): void { this.stopVideo(); this.exercisePage = null; this.exerciseSimple = false; }

  private videoLink(run: RunExercise): string | null { return this.clean(run.exercise?.exerciseRef?.videoLink) ?? this.clean(run.exercise?.videoLink ?? run.exercise?.youtubeUrl ?? run.exercise?.videoUrl); }
  youtubeId(run: RunExercise): string | null { const link = this.videoLink(run); return link ? youtubeVideoId(link) : null; }
  // Files sent to our server are links valid 2 hours: renewed for display (DocumentService.freshUrl).
  uploadedVideo(run: RunExercise): string | null { const link = this.youtubeId(run) ? null : this.videoLink(run); return link ? this.documents.freshUrl(link) : null; }

  thumbnail(run: RunExercise): string | null {
    const image = this.clean(run.exercise?.imageUrl ?? run.exercise?.image ?? run.exercise?.thumbnailUrl) ?? this.clean(run.exercise?.exerciseRef?.imageUrl);
    const id = this.youtubeId(run);
    return image ? this.documents.freshUrl(image) : id ? `https://img.youtube.com/vi/${id}/mqdefault.jpg` : null;
  }

  playVideo(): void {
    const run = this.exercisePage;
    if (!run) return;
    const id = this.youtubeId(run);
    this.playerUrl = id ? this.sanitizer.bypassSecurityTrustResourceUrl(
      `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&playsinline=1&rel=0&modestbranding=1`) : null;
    this.playing = true;
  }

  stopVideo(): void { this.playing = false; this.playerUrl = null; }
  youtubeUrl(run: RunExercise): string { return `https://www.youtube.com/watch?v=${this.youtubeId(run)}`; }

  exerciseName(run: RunExercise): string {
    return capitalizeFirst(run.exercise?.name || run.exercise?.exerciseRef?.name || this.t('Exercise', 'Exercice'));
  }

  description(run: RunExercise): string | null {
    const ref = run.exercise?.exerciseRef;
    if (this.clean(ref?.description)) return this.clean(ref?.description);
    if ((this.clean(run.exercise?.coachNote) || this.clean(ref?.coachNote)) && this.clean(run.exercise?.description)) {
      return this.clean(run.exercise?.description);
    }
    return null;
  }

  instructions(run: RunExercise): string[] {
    const parse = (value: any): string[] => Array.isArray(value) ? value.map(String).filter(item => item.trim())
      : String(value ?? '').split(/\r?\n/).map(item => item.trim()).filter(Boolean);
    const own = parse(run.exercise?.instructions);
    return own.length ? own : parse(run.exercise?.exerciseRef?.instructions);
  }

  tags(run: RunExercise): { label: string; background: string; color: string }[] {
    const label = (value: any) => String(value ?? '').trim().split(/[_\s]+/).filter(Boolean)
      .map(part => part[0].toUpperCase() + part.slice(1).toLowerCase()).join(' ');
    return [
      { label: label(run.exercise?.type ?? run.exercise?.exerciseRef?.type), background: 'light-dark(#F1F5F9, #2a3036)', color: 'light-dark(#475569, #b9c0c8)' },
      { label: label(this.clean(run.exercise?.muscle) ?? this.clean(run.exercise?.exerciseRef?.muscle)), background: 'light-dark(#E8F4FB, #1d3446)', color: 'light-dark(#1F78AD, #7cc3f5)' },
      { label: label(this.clean(run.exercise?.equipment) ?? this.clean(run.exercise?.exerciseRef?.equipment)), background: 'light-dark(#FDF2E2, #3a2a17)', color: 'light-dark(#B4661C, #f0a866)' },
    ].filter(tag => tag.label);
  }

  plannedFact(run: RunExercise): string {
    if (run.exercise?.sets?.length) return this.exerciseVolume(run.exercise);
    const duration = this.toInt(run.exercise?.duration);
    return this.isCardio(run) && duration != null ? `${duration} min` : '—';
  }

  restFact(run: RunExercise): string {
    const first = (run.exercise?.sets || [])[0];
    return first ? (this.formatRest(this.toInt(first.restMin), this.toInt(first.restSec)) ?? '—') : '—';
  }

  get exerciseCanEdit(): boolean { return this.canEditWorkout || this.startedFromExercise; }
  /** Only a workout that can really start: today, with exercises, not the coach's preview. */
  get showStartFromExercise(): boolean {
    return this.runStatus === 'NOT_STARTED' && !this.startedFromExercise && !this.isFutureDay && !this.nothingToDo && !this.previewMode;
  }

  /** Why the sets cannot be marked on the exercise page, if they cannot. */
  get exerciseLockedHint(): string | null {
    if (this.exerciseCanEdit || this.previewMode) return null;
    if (this.isFinished || this.runStatus === 'MISSED') {
      return this.canModify ? this.t('Use « Edit workout » on the workout page to correct your sets.', 'Utilisez « Modifier la séance » sur la page de la séance pour corriger vos séries.')
        : this.t('This workout can no longer be corrected (7 days after its date).', 'Cette séance ne peut plus être corrigée (7 jours après sa date).');
    }
    if (this.isFutureDay) return this.t('You can log this workout on its day.', 'Vous pourrez enregistrer cette séance le jour prévu.');
    if (this.runStatus === 'OVERDUE') return this.t('Log this workout as completed on the workout page to enter your sets.', 'Enregistrez cette séance comme terminée sur la page de la séance pour saisir vos séries.');
    return this.t('Start the workout to mark your sets.', 'Démarrez la séance pour cocher vos séries.');
  }

  startFromExercise(): void {
    this.startWorkout();
    this.startedFromExercise = true;
  }

  /** Rest planned after this set, if any. */
  setRest(run: RunExercise, index: number): string | null {
    const source = (run.exercise?.sets || [])[index] || {};
    return this.formatRest(this.toInt(source.restMin), this.toInt(source.restSec));
  }

  /** The client has something to show for this set (a status, or values changed from the plan). */
  hasResult(run: RunExercise, index: number): boolean {
    return run.sets[index].status !== 'PENDING' || this.changed(run, index, 'amount') || this.changed(run, index, 'weight');
  }

  exerciseSetTypeLabel(set: RunSet): string | null {
    switch (this.normalizedType(set.type)) {
      case 'WARM_UP': return this.t('Warm up', 'Échauffement');
      case 'DROP_SET': return this.t('Drop set', 'Série dégressive');
      case 'FAILURE': return this.t('To failure', 'Jusqu’à l’échec');
      default: return null;
    }
  }

  // -------------------------------------------------------------------------
  // PDF of the program (web print preview, mobile "Export PDF")
  // -------------------------------------------------------------------------
  /** The days of the PDF, worked out when the preview opens (audit PDF/Excel 2026-11-23, lot 4). */
  pdfPlanDays: PdfDay[] = [];

  openPdfPreview(): void {
    if (!this.item) return;
    const plan = this.item.plan;
    this.pdfPlanDays = workoutPdfDays(plan, {
      fr: this.fr,
      dateOf: day => this.scheduledDate(plan, day),
      weight: kg => this.displayWeight(kg),
      showWeight: this.showExerciseWeight,
    });
    this.showPdfPreview = true;
  }
  formatLongDate(date: Date | null): string {
    return date ? new Intl.DateTimeFormat(this.locale, { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' }).format(date) : '—';
  }
  planStart(): Date | null { return planDate(this.item?.plan?.startDate); }
  planEnd(): Date | null { return planDate(this.item?.plan?.endDate); }
  get pdfCoachName(): string {
    const coach = this.item?.plan?.coach || {};
    return `${coach.firstName || ''} ${coach.lastName || ''}`.trim() || 'Coach';
  }
  get pdfClientName(): string {
    const client = this.item?.plan?.client || {};
    return displayFullName(client.firstName || client.firstname, client.lastName || client.lastname) || this.t('Client', 'Client');
  }

  downloadPdf(): void {
    const preview = document.querySelector('.cw-pdf-document');
    if (!preview) return;
    const win = window.open('', '_blank', 'width=960,height=800');
    if (!win) { this.showToast(this.translate.instant('PROGRAM_FILES.POPUP_BLOCKED')); return; }
    const title = (this.item?.plan?.name || 'workout-program').replace(/[<>&"']/g, '');
    win.document.write(`<!doctype html><html lang="${document.documentElement.lang || 'fr'}" dir="${document.documentElement.dir || 'ltr'}"><head><title>${title}</title><style>${PDF_PRINT_STYLES}</style></head><body>${preview.outerHTML}</body></html>`);
    win.document.close();
    win.focus();
    // Printed once the page is drawn (it was printed after 250 ms, sometimes before).
    let printed = false;
    const print = () => { if (!printed) { printed = true; win.print(); } };
    win.addEventListener('load', () => setTimeout(print, 50));
    setTimeout(print, 1500);
  }

  // -------------------------------------------------------------------------
  private get somethingWentWrong(): string { return this.t('Something went wrong', 'Une erreur est survenue'); }

  /**
   * M19: why the server refused, in the client's language. Known codes (ProgramScheduleException) and known texts are
   * translated; anything else gives a general message, never the server's raw English (« Forbidden »…).
   */
  private serverMessage(error: any): string {
    const body = error?.error;
    let parsed = body;
    if (typeof body === 'string') {
      try { parsed = JSON.parse(body); } catch { parsed = null; }
    }
    switch (String(parsed?.code || '')) {
      case 'DAY_DONE':
        return this.t('This workout is already done: it can no longer change.', 'Cette séance est déjà faite : elle ne peut plus changer.');
      case 'DAY_PAST':
        return this.t('This day is past: it can no longer change.', 'Ce jour est passé : il ne peut plus changer.');
      case 'PLAN_CHANGED':
        return this.t('Your program changed in the meantime. Open the workout again to see the latest version.',
          'Votre programme a changé entre-temps. Rouvrez la séance pour voir la dernière version.');
      case 'PROGRAM_LOCKED':
        return this.t('This program is finished or was replaced: it can no longer change.',
          'Ce programme est terminé ou a été remplacé : il ne peut plus changer.');
      case 'DAY_OUTSIDE_PROGRAM':
        return this.t('This day is outside your program.', 'Ce jour est en dehors de votre programme.');
    }
    const text = String((typeof body === 'string' ? body : body?.message || body?.detail || body?.error) ?? '').trim();
    if (/7 days|7 jours|no longer be changed|corrections are possible|plus être/i.test(text)) {
      return this.t('This workout can no longer be corrected (7 days after its date).', 'Cette séance ne peut plus être corrigée (7 jours après sa date).');
    }
    if (/not started yet/i.test(text)) return this.t('This workout is planned for a later day.', 'Cette séance est prévue pour un autre jour.');
    if (/no exercise/i.test(text)) return this.t('This workout has no exercise: there is nothing to save.', 'Cette séance n’a pas d’exercice : il n’y a rien à enregistrer.');
    if (error?.status === 404) return this.t('This workout no longer exists. Reload the page.', 'Cette séance n’existe plus. Rechargez la page.');
    if (error?.status === 401 || error?.status === 403) {
      return this.t('You cannot change this workout.', 'Vous ne pouvez pas modifier cette séance.');
    }
    return this.t('Unable to save workout. Please try again.', 'Impossible d’enregistrer l’entraînement. Veuillez réessayer.');
  }

  showToast(message: string, tone: 'success' | 'error' | 'info' = 'info'): void {
    this.toast = { message, tone };
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => (this.toast = null), 3500);
  }

  trackByDay = (_: number, item: DayItem) => `${item.plan?.id}-${item.day?.id}-${dateKey(item.date)}`;
  trackByRun = (_: number, run: RunExercise) => run.key;
}

/** Print styles of the program PDF (opened in a new window, then printed / saved as PDF). */
const PDF_PRINT_STYLES = `
  @page{size:A4;margin:10mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}
  body{margin:0;color:#0f1b2d;font-family:Arial,Helvetica,sans-serif}
  .cw-pdf-cover{padding:10mm 4mm}.cw-pdf-brand{color:#0c86c8;font-size:11px;font-weight:800;letter-spacing:3px;text-transform:uppercase}
  .cw-pdf-cover h1{margin:24px 0 8px;font-size:28px}.cw-pdf-cover p{color:#546175;line-height:1.5}
  .cw-pdf-meta{margin-top:20px;display:grid;grid-template-columns:1fr 1fr;gap:10px}.cw-pdf-meta div{padding:12px;border:1px solid #e5e7eb;border-radius:8px}
  .cw-pdf-meta small{display:block;color:#7d889b;font-size:9px;text-transform:uppercase}.cw-pdf-meta strong{display:block;margin-top:6px;font-size:12px}
  .cw-pdf-day{margin-top:14px;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;break-inside:avoid}
  .cw-pdf-day h2{margin:0;padding:9px 12px;background:#0c86c8;color:#fff;font-size:12px}.cw-pdf-day.rest h2{background:#f4f6f9;color:#0f1b2d}
  .cw-pdf-rest{padding:14px;text-align:center;color:#7d889b;font-size:11px;font-style:italic}
  table{width:100%;border-collapse:collapse;font-size:10px}th,td{padding:6px 10px;border-top:1px solid #eef1f4;text-align:start}th{color:#7d889b;font-size:9px;text-transform:uppercase}
  .cw-pdf-note{margin:0;padding:8px 12px 0;color:#546175;font-size:10.5px;line-height:1.45;white-space:pre-line}
  .cw-pdf-block{padding-bottom:6px}.cw-pdf-block--group{margin:8px 10px;border-inline-start:3px solid #0c86c8;border-radius:4px;background:#f7fbfe}
  .cw-pdf-block--warmup{margin:8px 10px;border-inline-start:3px solid #d97706;border-radius:4px;background:#fffbeb}
  .cw-pdf-block__title{margin:0;padding:7px 12px 0;color:#0c86c8;font-size:9.5px;font-weight:800;letter-spacing:1px;text-transform:uppercase}
  .cw-pdf-block--warmup .cw-pdf-block__title{color:#b45309}
  .cw-pdf-ex-note{margin:2px 12px 0;color:#546175;font-size:10px;font-style:italic}
  tr.cw-pdf-warm td{color:#b45309}
  .cw-pdf-ex{padding:8px 12px 0;font-size:11px;font-weight:700}.cw-pdf-ex b{display:inline-block;min-width:20px;margin-inline-end:6px;padding:1px 5px;border-radius:4px;background:#e8f3fa;color:#0c86c8;font-size:9px;text-align:center}
`;
