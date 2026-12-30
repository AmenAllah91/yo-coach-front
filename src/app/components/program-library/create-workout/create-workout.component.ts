import { FenkoAskButtonComponent } from 'app/components/yomate/fenko-ask-button.component';
import type { YoMatePlaceInput } from 'app/service/yomate.service';
import { TeamSpaceService } from 'app/service/team-space.service';
import { programErrorKey } from '@shared/models/http-error-message';
import { sessionDisplayName } from '@shared/models/session-name';
import { workoutSessionName } from '../../clients/shared/client-plan-utils';
import { ActiveDayRail } from '@shared/program-calendar/active-day-rail';
import { YoFallbackDirective } from 'app/shared/yo-fallback.directive';
import { ProgramStructureRailComponent, RailWeek } from '@shared/program-structure-rail/program-structure-rail.component';
import { CopyDaysModalComponent } from '@shared/program-copy/copy-days-modal.component';
import { ClientProgramDatesComponent } from '@shared/components/client-program-dates/client-program-dates.component';
import { workoutDayActive } from '@shared/models/client-day-activity';
import { CopiedDayBannerComponent } from '@shared/program-copy/copied-day-banner.component';
import { ProgramCopyController } from '@shared/program-copy/program-copy-controller';
import { ProgramDayClipboardService } from '@shared/program-copy/program-day-clipboard.service';
import { copyWorkoutDayContent } from '@shared/program-copy/program-day-copy';
import {Component, OnInit, AfterViewInit, AfterViewChecked, OnDestroy, HostListener, ViewChild, ElementRef, ChangeDetectorRef, inject, NgZone} from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FeatherModule } from 'angular-feather';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { DragDropModule, CdkDrag, CdkDragDrop, moveItemInArray } from '@angular/cdk/drag-drop';
import { canMoveExercise, groupMembers, groupTypeOf, isGroupStart, measureOf, warmupCount } from '@shared/models/exercise-groups';
import { WorkoutPlanFacade } from '../workout-plan.facade';
import { workoutDayState } from '@shared/models/workout-publication';
import { MAX_REPS, MAX_SETS, MAX_WEIGHT, ProgramDayState, ProgramSummary, SetField, firstWorkoutIssue, minimumWeeksKept, programDaysError, refusedDaysMessage, setKind, setValueTooHigh, workoutDayStatus, workoutSetProblems, workoutSummary } from '@shared/models/program-days';
import {
  WorkoutDay,
  WorkoutPlan,
  WorkoutSession,
} from '@shared/models/workout.models';
import { Exercise, ExerciseSet } from '@shared/models/exercice.models';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { SectionLoaderComponent } from '@shared/components/section-loader/section-loader.component';
import { EmptyDaysModalComponent } from '@shared/components/empty-days-modal/empty-days-modal.component';
import { OverlapChoice, ProgramOverflowComponent } from '@shared/components/program-overflow/program-overflow.component';
import { ProgramScheduleService } from 'app/service/program-schedule.service';
import { ToastService } from 'app/service/toast.service';
import { Client, ClientService } from 'app/service/client.service';
import { WorkoutService } from 'app/service/workout.service';
import { OverviewItem, isEmptyWorkoutProgram, isHasActivityError, isLockedError, isPlanLocked, isWeekStartedError, todayIso } from '@shared/models/program-schedule';
import { DeleteDialogComponent } from '@shared/components/delete-dialog/delete-dialog.component';
import { RemoveProgramConfirmComponent } from '@shared/components/remove-program-confirm/remove-program-confirm.component';
import { DocumentService } from 'app/service/document.service';
import { isoOf } from '@shared/program-calendar/program-calendar.model';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';
import { LeavesUnsavedChanges, SavedContent, warnBeforeUnload } from '@config/guard/unsaved-changes.guard';
import { deleteProgramDraft, programDraftBase, programDraftKey, readProgramDraft, writeProgramDraft } from './program-editor-draft';
import { MAX_PROGRAM_WEEKS, WorkoutAiDraft } from 'app/service/workout-ai.service';
import { renumberDayTitle, weeksOfDays } from '@shared/models/workout-day-title';
import { ExerciseHistoryService } from 'app/service/exercise-history.service';
import { CoachSettingsService } from 'app/service/coach-settings.service';
import { ExerciseProgressDetailComponent } from '@shared/components/exercise-progress-detail/exercise-progress-detail.component';
import { ExerciseDifficulty, ExerciseMetric, ExerciseSummary, HistorySession, exerciseHistoryKey, sessionBelowPlan, sessionDoneLine, sessionFromDayLog, sessionPlannedLine, sessionForOccurrence } from '@shared/models/exercise-history';
import { findExerciseLog } from 'app/components/clients/profil-client/client-activity/client-activity';
import { exerciseLines } from '@shared/models/calendar-day';
import { CalendarLine, CalendarWeek, buildCalendarWeeks, calendarColumns, todayColumn } from '@shared/program-calendar/program-calendar.model';
import { CalendarDayWindow } from '@shared/program-calendar/day-window';
import { closeDayOutlet, inDayOutlet, openFullEditor, requestedDayNumber, startingEditorView } from '@shared/program-calendar/day-outlet';
import { dayWindowPlan, forgetDayWindowPlan } from '@shared/program-calendar/day-window-prefetch';
import { CALENDAR_PREFS, DayWindowFootComponent, DayWindowHeadComponent, ViewSwitchComponent } from '@shared/program-calendar/day-window-bars.component';
import { CalendarDayAction, ProgramCalendarComponent } from '@shared/program-calendar/program-calendar.component';
import { arLocaleOr, intlLocale, normalizeLang, pickText } from '@shared/i18n/app-lang';

import { displayFullName } from '@shared/models/display-name';
import { markAssignedInEditor } from '@shared/assigned-in-editor';
import { ModalAssignToclientComponent } from '../../clients/modal-assign-toclient/modal-assign-toclient.component';
import { libraryCopiesInProgress } from './library-copies';
import { ExerciseQuickCreateComponent } from '../exercise-quick-create/exercise-quick-create.component';
import { ExerciseInfoModalComponent } from '../exercise-info-modal/exercise-info-modal.component';
import { findSameExercise, quickExerciseName } from '../../exercise-library/exercise-library-rules';
import { TeamLibraryService } from 'app/service/team-library.service';
import { ExerciseFilterBarComponent } from '@shared/components/body-map/exercise-filter-bar.component';
import { PaginationComponent } from '@shared/components/pagination/pagination.component';
/**
 * Sous un exercice d'une séance de client, prêt à afficher :
 * - DAY : ce jour est déjà fait, c'est ce que le client a fait CE jour-là ;
 * - LAST : ce jour n'est pas encore fait, c'est la dernière fois AVANT ce jour.
 */
interface LastTime {
  kind: 'DAY' | 'LAST';
  date: string;
  /** « 12, 12, 12 rép. » ; vide si le client n'a rien noté. */
  done: string;
  /** Montré seulement si le client a fait moins que prévu. */
  planned: string | null;
  below: boolean;
  /** DAY : exercice passé par le client, ou pas noté du tout. */
  state: 'DONE' | 'SKIPPED' | 'NOT_LOGGED';
  difficulty: ExerciseDifficulty | null;
}

/** Filled in by the display (photos, videos of the library exercise): not a change of the coach. */
const EXERCISE_DISPLAY_FIELDS = new Set(['image', 'imageUrl', 'thumbnailUrl', 'photoUrl', 'videoUrl', 'videoLink']);

/**
 * The one workout editor (backlog-programmes.md ED-01): a library program, or a client's program when the route has
 * the client (`clients/create-workout/:idClient`): then each day has its date, a finished or stopped program opens
 * read-only, and a longer program asks before it reaches the next one.
 */
/** A field to fix in the open day (« À corriger »): the badge's count and hover text, a click puts the cursor in it. */
export interface DayFix {
  exerciseId: string | null;
  /** The exercise's name ('' for the workout name). */
  exercise: string;
  /** The field, with the set when not all of them: « série 2 · Reps ». */
  where: string;
  message: string;
  field: SetField | 'name' | null;
  /** The workout of the day it is in (a day can have several). */
  session?: WorkoutSession | null;
}

@Component({
  selector: 'app-create-workout',
  standalone: true,
  imports: [PaginationComponent, CommonModule, FormsModule, FeatherModule, DragDropModule, TranslateModule, SectionLoaderComponent, EmptyDaysModalComponent, ProgramOverflowComponent, CopyDaysModalComponent, CopiedDayBannerComponent, ClientProgramDatesComponent, ExerciseProgressDetailComponent, ProgramCalendarComponent, DayWindowHeadComponent, DayWindowFootComponent, ViewSwitchComponent, ProgramStructureRailComponent, YoFallbackDirective, ModalAssignToclientComponent, RouterLink, ExerciseQuickCreateComponent, ExerciseInfoModalComponent, ExerciseFilterBarComponent, FenkoAskButtonComponent, DeleteDialogComponent, RemoveProgramConfirmComponent],
  templateUrl: './create-workout.component.html',
  styleUrls: ['./create-workout.component.scss', '../../../shared/program-calendar/_program-calendar-editor.scss', '../_builder-rail-active.scss', '../_workout-exercise-video.scss'],
})
export class CreateWorkoutComponent implements OnInit, AfterViewInit, AfterViewChecked, OnDestroy, LeavesUnsavedChanges {
  /** Bottom of the app header, measured: the toolbar sticks right under it (no strip where the content shows). */
  isEditMode = false;
  isVisibleToOthers = false;
  durationWeeks = 4;
  /** Le plafond commun (MAX_PROGRAM_WEEKS) : création, IA, « Ajouter une semaine » et la façade. */
  readonly maxWeeks = MAX_PROGRAM_WEEKS;
  private durationOptionsCache: number[] = [];
  /**
   * Toutes les durées de 1 à 12 semaines (« Ajouter une semaine » passe de 6 à 7, de 8 à 9…) ; un programme déjà plus
   * long garde sa durée dans la liste (elle ne descend que si le coach confirme).
   */
  get durationOptions(): number[] {
    const top = Math.max(this.maxWeeks, this.durationWeeks || 1);
    if (this.durationOptionsCache.length !== top) this.durationOptionsCache = Array.from({ length: top }, (_, i) => i + 1);
    return this.durationOptionsCache;
  }
  pendingDurationWeeks: number | null = null;
  pendingDurationRemovedDays = 0;
  collapsedWeeks = new Set<number>(Array.from({length: 11}, (_, index) => index + 2));
  planSettingsCollapsed = true;
  mobileStructureOpen = false;
  savedAt: Date | null = null;
  savingDraft = false;
  saveError = '';
  /** Short "saved" confirmation on the toolbar button, right after a successful save. */
  private headerObserver: ResizeObserver | null = null;
  private destroyed = false;
  /** Edit mode: the plan is loading (the page shows its own loader), or could not be loaded. */
  planLoading = false;
  planLoadError = false;
  /** What the load error says: « Ce programme n'existe plus » for a removed program. */
  planLoadErrorKey = 'WORKOUT_LOAD_ERROR';
  private readonly embedUrls = new Map<string, SafeResourceUrl>();
  private returnUrl: string | null = null;
  private assignOnly = false;
  /** The exercise whose video plays in its card (one at a time). */
  activeVideoExerciseId: string | null = null;
  /** The video it plays (an exercise replaced meanwhile shows its own video, stopped). */
  private activeVideoLink = '';
  /** Its file link, asked when ▶ is clicked ('' while it arrives, and for YouTube). */
  activeVideoSrc = '';
  /** The video could not be read here: a link opens it in a new tab. */
  activeVideoFailed = false;
  /** An exercise video fills the screen (its button then says "Exit full screen"). */
  videoFullscreen = false;

  @HostListener('document:fullscreenchange')
  @HostListener('document:webkitfullscreenchange')
  onFullscreenChange(): void {
    const doc = document as any;
    this.videoFullscreen = !!(doc.fullscreenElement || doc.webkitFullscreenElement)?.classList?.contains('wkex-video');
  }
  @ViewChild('mobileDaysScroller')
  mobileDaysScroller?: ElementRef<HTMLElement>;

  /** The client of a client program (route `clients/...`), null for a library program. */
  readonly clientId: string | null;
  client: Client | null = null;
  startDate = todayIso();
  endDate = '';
  /**
   * Team of coaches (audit 2026-12-24): an assistant whose « Entraînement » is « Lecture » opens the program without
   * changing it (the banner above the page says why).
   */
  readonly teamReadOnly = !inject(TeamSpaceService).canEdit('TRAINING');
  /** A stopped or finished client program: it opens, it is not changed (backlog-programmes.md A9). */
  readOnly = this.teamReadOnly;
  /** Read only because the model is the team's and this assistant may not change the library (2026-12-24). */
  libraryLocked = false;
  stoppedAt: string | null = null;
  /** The end saved on the server: a longer program is checked against the next one (backlog-programmes.md P9). */
  savedEnd: string | null = null;
  duplicating = false;
  /**
   * Library program: how many active clients follow it now, each with his own copy (changes here never reach them).
   * Not shown when the editor opens (2026-12-16): said once, after « Enregistrer ».
   */
  libraryCopies = 0;
  @ViewChild(ProgramOverflowComponent) overflow?: ProgramOverflowComponent;
  /** The program as last loaded or saved: leaving with something else asks first. */
  private readonly savedContent = new SavedContent();

  constructor(
    public facade: WorkoutPlanFacade,
    public programSchedule: ProgramScheduleService,
    private route: ActivatedRoute,
    private router: Router,
    private sanitizer: DomSanitizer,
    private translate: TranslateService,
    private host: ElementRef<HTMLElement>,
    private location: Location,
    private clientService: ClientService,
    private workoutService: WorkoutService,
    private toast: ToastService,
    private dayClipboard: ProgramDayClipboardService,
    private confirmDialog: ConfirmDialogService,
    private exerciseHistories: ExerciseHistoryService,
    private historySettings: CoachSettingsService,
    private zone: NgZone,
  ) {
    this.returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
    this.assignOnly = this.route.snapshot.queryParamMap.get('assignOnly') === '1';
    this.clientId = this.route.snapshot.paramMap.get('idClient');
    this.loadLastTimes();
  }

  // ---------------------------------------------------------------------------
  // « La dernière fois » : ce que ce client a fait la dernière fois sur chaque exercice (séance d'un client seulement).
  // ---------------------------------------------------------------------------
  private lastSummaries = new Map<string, ExerciseSummary>();
  /** Par exercice de la séance (le même exercice deux fois a deux lignes) ; recalculé si le jour change. */
  private lastTimes = new WeakMap<object, { day: WorkoutDay | null; value: LastTime | null }>();
  /** L'exercice dont le coach regarde tout l'historique. */
  historyExercise: string | null = null;
  /** L'exercice dont la fiche est ouverte (clic sur son nom) : vidéo, muscle, matériel, description. */
  infoExercise: Exercise | null = null;

  private loadLastTimes(): void {
    if (!this.clientId) return;
    // Sans historique, l'éditeur marche comme avant : une erreur ici ne se montre pas.
    this.exerciseHistories.summary(this.clientId).subscribe({
      next: data => {
        this.lastSummaries = new Map(data.exercises.map(item => [item.key, item]));
        this.lastTimes = new WeakMap();
      },
      error: () => {},
    });
  }

  /**
   * L'unité de l'exercice tel que l'éditeur l'affiche (cardio en minutes, exercice au temps en secondes) :
   * le serveur range parfois le cardio en secondes, d'où « —, —, — s » avant.
   */
  private displayMetric(exercise: any, history: ExerciseSummary | undefined, session: HistorySession): ExerciseMetric {
    if (exercise?.type === 'CARDIO') return 'MIN';
    if (measureOf(exercise) === 'TIME') return 'SEC';
    const weighted = history?.metric === 'WEIGHT'
      || session.sets.some(set => (set.weight ?? 0) > 0 || (set.plannedWeight ?? 0) > 0)
      || (exercise?.sets || []).some((set: any) => Number(set?.weight) > 0);
    return weighted ? 'WEIGHT' : 'REPS';
  }

  private describe(kind: 'DAY' | 'LAST', session: HistorySession, metric: ExerciseMetric): LastTime {
    const fr = normalizeLang(this.translate.currentLang) === 'fr';
    const words = {
      fr,
      weight: (kg: number) => {
        const value = Math.round((this.historySettings.convertWeightFromKg(kg) ?? 0) * 10) / 10;
        const text = Number.isInteger(value) ? String(value) : value.toFixed(1);
        return `${fr ? text.replace('.', ',') : text} ${this.historySettings.getWeightUnit()}`;
      },
    };
    const below = sessionBelowPlan(session, metric);
    return {
      kind,
      date: new Date(`${session.date}T00:00:00`).toLocaleDateString(fr ? 'fr-FR' : arLocaleOr('en-US'), { day: 'numeric', month: 'short' }),
      done: sessionDoneLine(session, metric, words),
      // Le prévu n'est utile que si le client a fait moins : sinon « Comme prévu ».
      planned: below ? sessionPlannedLine(session, metric, words) : null,
      below,
      state: 'DONE',
      difficulty: session.difficulty,
    };
  }

  /** Le jour ouvert est déjà commencé ou fait par le client : on montre CE jour, pas « la dernière fois ». */
  private get selectedDayDone(): boolean {
    return this.isClientMode && workoutDayActive(this.selectedDay);
  }

  /**
   * Audit workouts 2026-11-23 (G4) : la séance ouverte est déjà faite ou commencée par le client. Le serveur garde
   * ce jour tel quel (ClientDayActivity.keepWorkoutDays) : avant, le coach pouvait la modifier, voyait « Enregistré »,
   * et retrouvait l'ancienne version au rechargement. Elle est donc en lecture seule, avec un bandeau.
   */
  get dayLocked(): boolean {
    return !this.readOnly && (this.selectedDayDone || this.dayPast);
  }

  /**
   * Un jour passé que le client n'a pas fait : lecture seule aussi, comme dans le calendrier, la fiche du client et la
   * page Calendrier (même todayIso). Un programme de la bibliothèque n'a pas de dates : jamais concerné.
   */
  get dayPast(): boolean {
    if (this.readOnly || !this.isClientMode || this.selectedDayDone || !this.selectedDay) return false;
    const iso = isoOf(this.selectedDay.date);
    return !!iso && iso < todayIso();
  }

  /** Programme verrouillé, ou seulement la séance ouverte (faite, commencée ou passée). */
  get dayReadOnly(): boolean {
    return this.readOnly || this.selectedDayDone || this.dayPast;
  }

  /** Ce que le client a noté ce jour-là pour cet exercice. */
  private dayResult(exercise: any): LastTime | null {
    const day: any = this.selectedDay;
    const list: any[] = (day?.workoutSessions || []).flatMap((session: any) => session?.exercises || []);
    const index = Math.max(list.indexOf(exercise), 0);
    const log = findExerciseLog(day?.clientExerciseLogs || [], exercise, index);
    const date = String(day?.date || todayIso()).slice(0, 10);
    const empty = (state: LastTime['state']): LastTime => ({
      kind: 'DAY', state, done: '', planned: null, below: false, difficulty: null,
      date: new Date(`${date}T00:00:00`).toLocaleDateString(intlLocale(this.translate.currentLang, 'en-US'), { day: 'numeric', month: 'short' }),
    });
    if (log?.skipped) return empty('SKIPPED');
    const session = log ? sessionFromDayLog(log, exercise?.sets || [], date) : null;
    if (!session || !session.sets.some(set => set.status !== 'PENDING')) {
      // « J'ai déjà fait la séance » sans détail : tout est fait comme prévu.
      return String(day?.status || '').toUpperCase() === 'COMPLETED' ? { ...empty('DONE'), done: this.ht('Done', 'Fait') } : empty('NOT_LOGGED');
    }
    const result = this.describe('DAY', session, this.displayMetric(exercise, this.lastSummaries.get(exerciseHistoryKey(exercise?.name)), session));
    return { ...result, difficulty: session.difficulty };
  }

  lastTime(exercise: { name?: string } | null | undefined): LastTime | null {
    if (!this.clientId || !exercise) return null;
    const cached = this.lastTimes.get(exercise);
    if (cached !== undefined && cached.day === this.selectedDay) return cached.value;
    let value: LastTime | null;
    if (this.selectedDayDone) {
      value = this.dayResult(exercise);
    } else {
      const key = exerciseHistoryKey(exercise?.name);
      const history = this.lastSummaries.get(key);
      const session = history ? sessionForOccurrence(history.last, this.occurrenceInSession(exercise, key)) : null;
      // « Dernière fois » = avant ce jour : jamais ce jour-là ni un jour d'après.
      const dayDate = String(this.selectedDay?.date || '').slice(0, 10);
      const before = !!session && (!dayDate || session.date < dayDate);
      value = before ? this.describe('LAST', session!, this.displayMetric(exercise, history, session!)) : null;
    }
    this.lastTimes.set(exercise, { day: this.selectedDay, value });
    return value;
  }

  /** Le rang de cet exercice parmi les exercices du même nom dans la séance (1 = le premier). */
  private occurrenceInSession(exercise: unknown, key: string): number {
    const list: { name?: string }[] = this.selectedWorkoutSession?.exercises ?? [];
    let rank = 0;
    for (const item of list) {
      if (exerciseHistoryKey(item?.name) === key) rank++;
      if (item === exercise) return Math.max(rank, 1);
    }
    return 1;
  }

  /** Petit texte de l'éditeur dans la langue du coach (sans passer par les fichiers de traduction). */
  ht(en: string, fr: string): string { return pickText(this.translate.currentLang, en, fr); }

  difficultyText(value: ExerciseDifficulty | null): string {
    return value === 'EASY' ? this.ht('Easy', 'Facile') : value === 'HARD' ? this.ht('Hard', 'Dur') : value === 'GOOD' ? this.ht('Just right', 'Bien') : '';
  }

  /** « Copier vers… », « Dupliquer la semaine », « Copier le jour » / « Coller sur… » of the day rail. */
  readonly copy = new ProgramCopyController<WorkoutDay>(this.dayClipboard, 'workout', {
    days: () => this.days,
    selectedDay: () => this.selectedDay,
    isFilled: (day) => !['EMPTY', 'GAP'].includes(this.dayRailState(day)),
    // A client's past days, and the days they already did, keep what the client saw and logged.
    isLocked: (day) => this.isClientMode && ((!!day.date && String(day.date).slice(0, 10) < todayIso()) || workoutDayActive(day)),
    apply: (source, target) => copyWorkoutDayContent(source, target),
    // The JSON copy kept for « Annuler » splits the session from its list: relink them.
    restored: (day) => (day.session = day.workoutSessions?.[0] ?? null),
    planName: () => this.workoutPlan?.name || '',
    translate: (key, params) => this.translate.instant(key, params),
    notify: (title, message, undo) =>
      this.toast.show({
        type: 'success',
        title,
        message,
        duration: undo ? 8000 : 5000,
        actions: undo ? [{ label: this.translate.instant('COPY_DAYS.UNDO'), run: undo, icon: 'fa-undo' }] : undefined,
      }),
    readOnly: () => this.readOnly,
  });

  get isClientMode(): boolean {
    return !!this.clientId;
  }

  /** « Assigner » dans l'éditeur (2026-12-09) : un programme de la bibliothèque déjà enregistré (pas un modèle public). */
  get canAssign(): boolean {
    return !!this.workoutPlan?.id && this.isEditMode && !this.isClientMode && !this.embedded && (!this.readOnly || this.libraryLocked)
      && !this.planLoading && !this.planLoadError && !this.isVisibleToOthers && !this.workoutPlan.isWorkoutPlanTemplate;
  }

  /** La fenêtre « Assigner à des clients » ouverte depuis l'éditeur. */
  assignOpen = false;

  /** 2026-12-29 (Fenko lot 2): the program Fenko is asked about (saved, the coach's own, not a YoCoach model). */
  private fenkoPlaceCache: YoMatePlaceInput | null = null;
  get fenkoPlace(): YoMatePlaceInput | null {
    const id = this.workoutPlan?.id;
    if (!id || !this.isEditMode || this.readOnly || this.embedded || this.planLoading || this.planLoadError
      || this.workoutPlan.isWorkoutPlanTemplate) {
      return null;
    }
    const label = this.workoutPlan.name?.trim() || null;
    if (this.fenkoPlaceCache?.id !== id || this.fenkoPlaceCache.label !== label) {
      this.fenkoPlaceCache = { kind: 'PROGRAM', id, label };
    }
    return this.fenkoPlaceCache;
  }

  /** Assigné : la liste ne le proposera pas une 2e fois au retour. */
  onAssignedFromEditor(): void {
    this.assignOpen = false;
    markAssignedInEditor(this.workoutPlan?.id);
  }

  get clientName(): string {
    return this.client ? displayFullName(this.client.firstName, this.client.lastName) : '';
  }

  /** Days the client sees once saved (the filled and rest days up to the last filled one). */
  get visibleDaysCount(): number {
    return this.programSummary.lastNonEmpty;
  }

  get workoutPlan(): WorkoutPlan {
    return this.facade.plan;
  }

  set workoutPlan(value: WorkoutPlan) {
    this.facade.setPlan(value);
  }

  get days(): WorkoutDay[] {
    return this.facade.days;
  }

  get selectedDay(): WorkoutDay | null {
    return this.facade.selectedDay;
  }

  set selectedDay(v: WorkoutDay | null) {
    this.facade.selectedDay = v;
  }

  toggleMobileStructure(): void {
    this.mobileStructureOpen = !this.mobileStructureOpen;
  }

  closeMobileStructure(): void {
    this.mobileStructureOpen = false;
  }

  /** Back to the list the program belongs to: the public templates for a template, else « Programmes ». */
  private get libraryUrl(): string {
    return this.isVisibleToOthers || this.facade.plan?.isWorkoutPlanTemplate ? '/workout/public-templates' : '/workout/program-library';
  }

  goBack(): void {
    // Ouvert par-dessus la fiche du client : on la retrouve telle quelle, relue si quelque chose a été enregistré.
    if (this.embedded) {
      if (this.savedAt) this.programSchedule.changed$.next();
      closeDayOutlet(this.router);
      return;
    }
    if (this.returnUrl?.startsWith('/')) {
      void this.router.navigateByUrl(this.returnUrl);
      return;
    }
    if (this.clientId) {
      void this.router.navigate(['/clients/profil-client', this.clientId], { queryParams: { tab: 'workouts' } });
      return;
    }
    void this.router.navigate([this.libraryUrl]);
  }

  get selectedWorkoutSession(): WorkoutSession | null {
    if (!this.selectedDay || this.selectedDay.isRestDay || this.selectedDay.restDay) {
      return null;
    }

    if (!this.selectedDay.workoutSessions?.length) {
      const session: WorkoutSession = {
        name: '',
        exercises: [],
        totalSets: 0,
        totalReps: 0,
        totalDurationMin: 0,
      };

      this.selectedDay.workoutSessions = [session];
      this.selectedDay.session = session;
    }

    return this.facade.activeSessionOf(this.selectedDay);
  }

  // ---------- Plusieurs séances dans un jour (ex. « Cardio » le matin, « Musculation » le soir) ----------

  /** Les séances du jour ouvert, dans l'ordre (aucune pour un jour de repos). */
  get daySessions(): WorkoutSession[] {
    return this.selectedWorkoutSession ? this.selectedDay?.workoutSessions || [] : [];
  }

  /** Le nom d'un onglet : le nom de la séance, sinon « Séance 2 ». */
  sessionTabLabel(session: WorkoutSession, index: number): string {
    return sessionDisplayName(session.name, index, (number) => this.translate.instant('SESSION_NUMBER', { number }));
  }

  /** The open session's place in its day (« Séance 2 »: the name shown when the coach types none). */
  sessionPlaceholder(session: WorkoutSession): string {
    const list = this.selectedDay?.workoutSessions || [];
    return this.translate.instant('SESSION_NUMBER', { number: Math.max(0, list.indexOf(session)) + 1 });
  }

  /** Une séance à corriger : son onglet le dit aussi (le bouton « À corriger » ne parle que du jour). */
  sessionTabInvalid(session: WorkoutSession): boolean {
    if (this.dayReadOnly || !session.exercises?.length) return false;
    return workoutDayStatus({ workoutSessions: [session] } as WorkoutDay) === 'INVALID';
  }

  selectSession(session: WorkoutSession): void {
    const day = this.selectedDay;
    if (!day || this.facade.activeSessionOf(day) === session) return;
    this.stopExerciseVideo();
    this.facade.closeExerciseSelector();
    this.undoOrder = null;
    this.moveToast = null;
    day.session = session;
  }

  /** « + Ajouter une séance » : une séance vide s'ouvre, le curseur dans son nom. */
  addSession(): void {
    const day = this.selectedDay;
    if (!day || this.dayReadOnly || day.isRestDay || day.restDay) return;
    const session: WorkoutSession = { name: '', exercises: [], totalSets: 0, totalReps: 0, totalDurationMin: 0 };
    day.workoutSessions = [...(day.workoutSessions || []), session];
    this.selectSession(session);
    setTimeout(() => this.host.nativeElement.querySelector<HTMLInputElement>('.wk-day-editor__nameinput')?.focus());
  }

  /** Retire une séance du jour (demandé d'abord si elle a des exercices) ; la dernière ne se retire pas, elle se vide. */
  async removeSession(session: WorkoutSession): Promise<void> {
    const day = this.selectedDay;
    const list = day?.workoutSessions || [];
    if (!day || this.dayReadOnly || list.length < 2 || !list.includes(session)) return;
    const label = this.sessionTabLabel(session, list.indexOf(session));
    if (session.exercises?.length) {
      const confirmed = await this.confirmDialog.ask({
        title: 'DAY_SESSIONS.REMOVE_TITLE',
        text: 'DAY_SESSIONS.REMOVE_TEXT',
        params: { name: label, count: session.exercises.length },
        confirm: 'DAY_SESSIONS.REMOVE_CONFIRM',
      });
      if (!confirmed || this.selectedDay !== day) return;
    }
    const at = list.indexOf(session);
    if (at < 0) return;
    const wasOpen = this.facade.activeSessionOf(day) === session;
    day.workoutSessions = list.filter((item) => item !== session);
    if (wasOpen) {
      this.stopExerciseVideo();
      this.facade.closeExerciseSelector();
      this.undoOrder = null;
      this.moveToast = null;
      day.session = day.workoutSessions[Math.max(0, at - 1)];
    }
    this.toast.show({
      type: 'success',
      title: this.translate.instant('DAY_SESSIONS.REMOVED', { name: label }),
      duration: 8000,
      actions: [{
        label: this.translate.instant('COPY_DAYS.UNDO'),
        icon: 'fa-undo',
        run: () => {
          if (day.workoutSessions?.includes(session)) return;
          const next = [...(day.workoutSessions || [])];
          next.splice(Math.min(at, next.length), 0, session);
          day.workoutSessions = next;
          if (this.selectedDay === day) this.selectSession(session);
        },
      }],
    });
  }

  /** Change l'ordre des séances du jour (la première est faite en premier). */
  moveSession(session: WorkoutSession, step: -1 | 1): void {
    const day = this.selectedDay;
    const list = [...(day?.workoutSessions || [])];
    const at = list.indexOf(session);
    const to = at + step;
    if (!day || this.dayReadOnly || at < 0 || to < 0 || to >= list.length) return;
    [list[at], list[to]] = [list[to], list[at]];
    day.workoutSessions = list;
  }

  get showPlanDescription(): boolean {
    return this.facade.showPlanDescription;
  }

  get showRestNotes(): boolean {
    return this.facade.showRestNotes;
  }

  get isExerciseModalOpen(): boolean {
    return this.facade.isExerciseModalOpen ?? false;
  }

  get showExerciseSelector(): boolean {
    return this.facade.showExerciseSelector;
  }

  get loading(): boolean {
    return this.facade.loading;
  }

  get exerciseDatabase(): Exercise[] {
    return this.facade.exerciseDatabase;
  }

  get page(): number {
    return this.facade.page;
  }

  get totalPages(): number {
    return this.facade.totalPages;
  }

  get searchQuery(): string {
    return this.facade.searchQuery;
  }

  set searchQuery(v: string) {
    this.facade.searchQuery = v;
  }

  /**
   * « Créer « … » » du panneau reprend les filtres (2026-12-19) : le type choisi, le muscle et le matériel quand un
   * seul est coché.
   */
  get quickExerciseType(): string {
    return this.facade.bodyFilter.type;
  }

  get quickExerciseMuscle(): string {
    return this.facade.bodyFilter.muscles.length === 1 ? this.facade.bodyFilter.muscles[0] : '';
  }

  get quickExerciseEquipment(): string {
    return this.facade.bodyFilter.equipment.length === 1 ? this.facade.bodyFilter.equipment[0] : '';
  }

  get editingExerciseDescription(): string | null {
    return this.facade.editingExerciseDescription;
  }

  get exerciseStep(): 'list' | 'detail' {
    return this.facade.exerciseStep;
  }

  set exerciseStep(value: 'list' | 'detail') {
    this.facade.exerciseStep = value;
  }

  get exerciseSearch(): string {
    return this.facade.exerciseSearch;
  }

  set exerciseSearch(value: string) {
    this.facade.exerciseSearch = value;
  }

  get filteredExercises(): Exercise[] {
    return this.facade.filteredExercises;
  }

  get selectedExercise(): any {
    return this.facade.selectedExercise;
  }

  set selectedExercise(value: any) {
    this.facade.selectedExercise = value;
  }

  get hoveringExerciseId(): string | null {
    return this.facade.hoveringExerciseId;
  }

  set hoveringExerciseId(value: string | null) {
    this.facade.hoveringExerciseId = value;
  }


  private canCreateTemplateValue?: boolean;

  // Read by the template at every change detection: the roles (token decoding) are computed once per page.
  get canCreateTemplate(): boolean {
    this.canCreateTemplateValue ??= this.computeCanCreateTemplate();
    return this.canCreateTemplateValue;
  }

  private computeCanCreateTemplate(): boolean {
    const roles = this.getCurrentRoles();

    return roles.some((role) =>
      role === 'ROLE_ADMIN' ||
      role === 'ADMIN' ||
      role === 'ROLE_SUPER_ADMIN' ||
      role === 'SUPER_ADMIN'
    );
  }

  private getCurrentRoles(): string[] {
    const roles = new Set<string>();

    const cleanRole = (value: any): string => {
      return String(value)
        .replace(/\\/g, '')
        .replace(/"/g, '')
        .replace(/'/g, '')
        .trim()
        .toUpperCase();
    };

    const addRole = (value: any) => {
      if (!value) return;

      if (Array.isArray(value)) {
        value.forEach(addRole);
        return;
      }

      if (typeof value === 'object') {
        ['authority', 'name', 'role', 'value'].forEach((key) => {
          if (value[key]) addRole(value[key]);
        });
        return;
      }

      String(value)
        .replace('[', '')
        .replace(']', '')
        .replace(/"/g, '')
        .replace(/'/g, '')
        .replace(/,/g, ' ')
        .split(/\s+/)
        .map(cleanRole)
        .filter(Boolean)
        .forEach((role) => roles.add(role));
    };

    const currentToken =
      sessionStorage.getItem('access_token') ||
      sessionStorage.getItem('accessToken') ||
      sessionStorage.getItem('token') ||
      sessionStorage.getItem('id_token') ||
      sessionStorage.getItem('idToken');

    const payload = this.decodeJwtPayload(currentToken);

    if (payload) {
      addRole(payload.authorities);
      addRole(payload.roles);
      addRole(payload.scope);
      addRole(payload.scp);
      addRole(payload.auth);
      addRole(payload.realm_access?.roles);

      const resourceAccess = payload.resource_access;
      if (resourceAccess && typeof resourceAccess === 'object') {
        Object.values(resourceAccess).forEach((entry: any) =>
          addRole(entry?.roles)
        );
      }
    }

    if (roles.size === 0) {
      try {
        addRole(JSON.parse(sessionStorage.getItem('roles') || '[]'));
      } catch {
        addRole(sessionStorage.getItem('roles'));
      }

      try {
        addRole(JSON.parse(sessionStorage.getItem('authorities') || '[]'));
      } catch {
        addRole(sessionStorage.getItem('authorities'));
      }
    }

    return Array.from(roles);
  }

  private decodeJwtPayload(token: string | null): any {
    if (!token || !token.includes('.')) return null;

    try {
      const payload = token.split('.')[1];
      const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
      const padded = normalized.padEnd(
        normalized.length + ((4 - (normalized.length % 4)) % 4),
        '=',
      );

      return JSON.parse(atob(padded));
    } catch {
      return null;
    }
  }

  ngOnInit() {
    const planId = this.route.snapshot.paramMap.get('id');
    const requestedName = (this.route.snapshot.queryParamMap.get('name') || '').trim();
    const requestedDuration = Number(this.route.snapshot.queryParamMap.get('durationWeeks'));
    const requestedTemplate = this.route.snapshot.queryParamMap.get('template') === '1';
    // A new program opened without a length (« Nouveau » menu...): the coach's « Durée d'un nouveau programme ».
    this.durationWeeks = this.normalizeDurationWeeks(requestedDuration || (planId ? this.durationWeeks : this.historySettings.getProgramWeeks()));

    if (planId) {
      this.isEditMode = true;
      this.facade.initEdit();
      // Opened from the library (or just created): the program is already here, shown at once.
      const handedOver = history.state?.workoutPlan as WorkoutPlan | undefined;
      // Used once: a reload (F5) reads the program from the server, never this old copy (it would end in a 409).
      if (handedOver) history.replaceState({ ...history.state, workoutPlan: null }, '');
      if (handedOver?.id === planId && Array.isArray(handedOver.workoutDays)) {
        this.applyLoadedPlan(handedOver);
      } else {
        this.loadPlan(planId);
      }
    } else {
      this.isEditMode = false;
      this.facade.initCreate();
      this.facade.setDurationWeeks(this.durationWeeks);
      this.isVisibleToOthers = !this.clientId && requestedTemplate && this.canCreateTemplate;
      this.facade.setPlan({
        ...this.facade.plan,
        name: requestedName || this.facade.plan.name,
        isWorkoutPlanTemplate: this.isVisibleToOthers,
      });
      const aiDraft = history.state?.aiDraft as WorkoutAiDraft | undefined;
      if (aiDraft?.plan) {
        this.applyAiDraft(aiDraft);
      }
      if (this.clientId) {
        // The start chosen in the creation window (A2).
        this.startDate = this.route.snapshot.queryParamMap.get('startDate') || this.startDate;
        this.refreshDates();
      } else if (history.state?.autoCreate && requestedName) {
        this.createInBackground();
      }
      if (aiDraft?.plan) {
        // IA-54: an AI draft is not saved yet: leaving the page asks first, like any unsaved change.
        this.savedContent.remember('');
      } else {
        this.savedContent.rememberAfterDisplay(() => this.content());
      }
    }

    if (this.clientId) {
      this.clientService.getClientById(this.clientId).subscribe({
        next: (client) => (this.client = client),
        error: () => (this.client = null),
      });
    }

    // The exercises are only needed when the panel opens: fetch them once the page is shown, in the background.
    this.scheduleExercisePrefetch();
  }

  /** IA-33 / IA-53: the program comes from the AI, not saved yet (banner and health warnings above it). */
  aiDraftShown = false;
  aiWarnings: string[] = [];

  /** IA-33: puts the AI draft in the editor, as a new program (the first « Enregistrer » creates it). */
  private applyAiDraft(draft: WorkoutAiDraft): void {
    // Not handed over again on a reload of this page (the draft was never saved).
    history.replaceState({ ...history.state, aiDraft: null }, '');
    this.facade.applyPlanForEdit({
      ...draft.plan,
      id: undefined,
      client: this.facade.plan.client,
      coach: this.facade.plan.coach,
      isWorkoutPlanTemplate: this.isVisibleToOthers,
    });
    this.durationWeeks = weeksOfDays(this.days.length || 7);
    this.aiDraftShown = true;
    this.aiWarnings = draft.warnings || [];
  }

  /**
   * "New program" from the library: the program is created as soon as the editor opens, without waiting for the
   * server to show the page. Saving stays disabled until it exists (no second program); on failure, "Save draft"
   * creates it.
   */
  private createInBackground(): void {
    // A reload of this page must not create it a second time (the first request may already have done it).
    history.replaceState({...history.state, autoCreate: false}, '');
    this.isEditMode = true;
    this.savingDraft = true;
    this.creatingInBackground = true;
    this.facade.createPlan().subscribe({
      next: (created) => {
        this.creatingInBackground = false;
        // Page left meanwhile: the shared facade and the address now belong to another page. Left with nothing in
        // it, the new program goes (no empty program left in the library).
        if (this.destroyed) {
          if (this.leftEmpty && created?.id) this.discardEmptyProgram(created.id);
          return;
        }
        this.autoCreatedId = created.id ?? null;
        this.savingDraft = false;
        this.facade.setPlan({...this.facade.plan, id: created.id});
        this.startDraft(created.id, (created as WorkoutPlan).revision, false);
        // The program's own address, without reloading the editor: a reload or a shared link opens this program.
        this.location.replaceState(`/workout/edit-workout/${created.id}`, '', history.state);
      },
      error: () => {
        this.creatingInBackground = false;
        if (this.destroyed) return;
        this.savingDraft = false;
        this.saveError = this.translate.instant('WORKOUT_SAVE_ERROR');
      },
    });
  }

  /** The program « Créer un programme » created when this editor opened (createInBackground); null otherwise. */
  private autoCreatedId: string | null = null;
  /** The editor was left with no exercise in it and never saved by the coach (set when leaving). */
  private leftEmpty = false;
  private creatingInBackground = false;

  /**
   * Leaving the editor of a program created by this visit, never saved by the coach and still without any exercise:
   * it is removed (else an empty « 0/28 jours remplis » program stays in the library, ready to be assigned). A program
   * opened from elsewhere, saved, or with an exercise is never touched.
   */
  private emptyOnLeave(): boolean {
    if (this.savedAt || this.clientId || this.readOnly) return false;
    if (this.autoCreatedId && this.facade.plan?.id !== this.autoCreatedId) return false;
    // Never saved here: what this tab sent is the empty program created on opening, even when exercises were added
    // then left with « Quitter sans enregistrer ». Another tab may have filled and saved it: checked on the server.
    return true;
  }

  /**
   * Silent: no message, a failure leaves the program as it was. Read again from the server first (2026-12-22): removed
   * only if it still has no exercise on any day and is not a PDF / Excel program, so a program filled and saved in
   * another tab is never lost. The library list leaves it out meanwhile, then reloads.
   */
  private discardEmptyProgram(id: string): void {
    this.workoutService.discardIfStillEmpty(id, (plan) => isEmptyWorkoutProgram({ ...plan, workoutDays: plan?.workoutDays || [] }));
  }

  retryLoadPlan(): void {
    const planId = this.route.snapshot.paramMap.get('id');
    if (planId) this.loadPlan(planId);
  }

  private loadPlan(planId: string): void {
    this.planLoading = true;
    this.planLoadError = false;
    this.planLoadErrorKey = 'WORKOUT_LOAD_ERROR';
    // Over the client's profile: the program its week card already read (day-window-prefetch.ts), shown at once.
    const plan$ = this.embedded ? dayWindowPlan(planId, () => this.facade.loadPlanForEdit(planId)) : this.facade.loadPlanForEdit(planId);
    plan$.subscribe({
        next: (plan: WorkoutPlan) => this.applyLoadedPlan(plan),
        error: (err) => {
          console.error('Erreur lors du chargement du plan :', err);
          this.planLoading = false;
          this.planLoadError = true;
          // « Ce programme n'existe plus » rather than a load error to try again (2026-12-23).
          this.planLoadErrorKey = programErrorKey(err) || 'WORKOUT_LOAD_ERROR';
        },
      });
  }

  private applyLoadedPlan(plan: WorkoutPlan): void {
    this.planLoading = false;
    this.facade.applyPlanForEdit(plan);
    this.isVisibleToOthers = this.canCreateTemplate && !this.clientId
      ? Boolean(plan.isWorkoutPlanTemplate)
      : false;
    this.facade.setPlan({
      ...this.facade.plan,
      isWorkoutPlanTemplate: this.isVisibleToOthers,
    });
    // Its real length, even above the cap: a longer program never loses weeks without a confirmation.
    this.durationWeeks = weeksOfDays(this.days.length || 28);
    if (this.clientId) {
      this.readOnly = this.teamReadOnly || isPlanLocked(plan as any, todayIso());
      this.stoppedAt = (plan as any)?.stoppedAt || null;
      if (plan.startDate) this.startDate = String(plan.startDate).slice(0, 10);
      this.refreshDates();
      this.facade.syncPlanDays();
      this.savedEnd = this.endDate || null;
    }
    this.libraryLocked = !this.clientId && !(plan as any)?.client && this.teamLibrary.locked(plan);
    if (this.libraryLocked) {
      this.readOnly = true;
      this.teamLibrary.load();
    }
    this.openRequestedDay();
    this.savedContent.rememberAfterDisplay(() => this.content());
    this.forgetUnsaved();
    this.openRequestedWindow();
    this.loadLibraryCopies(plan);
    this.startDraft(plan.id, plan.revision, true);
  }

  /** Library program only: how many clients follow it now (an older server: every client with a copy). */
  private loadLibraryCopies(plan: WorkoutPlan): void {
    this.libraryCopies = 0;
    if (this.clientId || (plan as any)?.client || !plan?.id) return;
    const id = plan.id;
    this.workoutService.listClientCopies(id).subscribe({
      next: (clients) => {
        if (!this.destroyed) this.libraryCopies = libraryCopiesInProgress(Array.isArray(clients) ? clients : []);
      },
      error: () => (this.libraryCopies = 0),
    });
  }

  /** After « Enregistrer » on a library program that clients follow: they keep their version (2026-12-16). */
  private sayCopiesKept(): void {
    if (this.clientId || this.libraryCopies <= 0) return;
    this.toast.show({
      type: 'success',
      title: this.translate.instant('LIBRARY_SAVED_TITLE'),
      message: this.translate.instant(this.libraryCopies === 1 ? 'LIBRARY_SAVED_COPIES_ONE' : 'LIBRARY_SAVED_COPIES_MANY',
        { count: this.libraryCopies }),
      duration: 6000,
    });
  }

  /**
   * Ouvert depuis la fiche du client sur un jour (`?day=N&open=1`) : la fenêtre de ce jour s'ouvre tout de suite, le
   * calendrier derrière, comme un clic dans le calendrier ; « Fermer » ramène à la fiche.
   */
  private openRequestedWindow(): void {
    if (!this.embedded && this.route.snapshot.queryParamMap.get('open') !== '1') return;
    const day = this.selectedDay;
    if (!day) return;
    if (this.readOnly && !this.embedded) return;
    // Après le point de départ « rien de changé » pris par rememberAfterDisplay.
    setTimeout(() => {
      this.viewMode = 'calendar'; // pour cette visite seulement : le choix gardé du coach ne change pas
      this.win.returnOnClose = true;
      this.win.openDay(day);
    });
  }

  /** What the coach edits (name, settings, days, sessions, exercises and their sets), to compare with the saved one. */
  private content(): string {
    return JSON.stringify({
      name: this.workoutPlan.name || '',
      details: this.workoutPlan.details || '',
      template: Boolean(this.isVisibleToOthers),
      days: this.days.map((day) => ({
        rest: Boolean(day.isRestDay || day.restDay),
        description: day.description || '',
        // The empty session the display adds to a day without one is not content.
        sessions: (day.workoutSessions || [])
          .filter((session) => session.exercises?.length || session.name?.trim())
          .map((session) => ({ name: session.name || '', exercises: session.exercises || [] })),
      })),
    }, (key, value) => (EXERCISE_DISPLAY_FIELDS.has(key) ? undefined : value));
  }

  hasUnsavedChanges(): boolean {
    return !this.programGone && !this.readOnly && this.savedContent.changed(this.content());
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    this.writeDraftNow();
    warnBeforeUnload(event, this);
  }

  // ---------- Brouillon dans ce navigateur (2026-12-18, comme l'app mobile ; program-editor-draft.ts) ----------
  private draftKey: string | null = null;
  private draftBase = '';
  /** Pas d'écriture avant d'avoir proposé l'ancien brouillon (sinon on l'écraserait). */
  private draftReady = false;
  private draftTimer: ReturnType<typeof setInterval> | null = null;
  private draftWritten = '';

  /** Le programme existe sur le serveur : ses changements non enregistrés sont gardés ici toutes les 2 secondes. */
  private startDraft(planId: string | null | undefined, revision: number | null | undefined, offer: boolean): void {
    const key = programDraftKey(planId);
    if (!key || this.readOnly || this.destroyed) return;
    this.draftKey = key;
    this.draftReady = false;
    // Après le point de départ « rien de changé » pris par rememberAfterDisplay.
    setTimeout(() => {
      if (this.destroyed || this.draftKey !== key) return;
      this.draftBase = programDraftBase(revision, this.content());
      this.draftWritten = this.content();
      if (this.draftTimer) clearInterval(this.draftTimer);
      this.draftTimer = setInterval(() => this.writeDraftNow(), 2000);
      if (offer) void this.offerDraft(key);
      else this.draftReady = true;
    });
  }

  private async offerDraft(key: string): Promise<void> {
    const draft = readProgramDraft(key, this.draftBase);
    if (!draft) {
      this.draftReady = true;
      return;
    }
    const savedAt = new Date(draft.savedAt);
    const time = savedAt.toLocaleString(this.translate.currentLang === 'en' ? 'en-GB' : this.translate.currentLang || 'fr',
      { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    const resume = await this.confirmDialog.ask({
      title: 'WORKOUT_DRAFT.TITLE',
      text: 'WORKOUT_DRAFT.TEXT',
      params: { time },
      confirm: 'WORKOUT_DRAFT.RESUME',
      cancel: 'WORKOUT_DRAFT.DISCARD',
      icon: 'rotate-ccw',
      tone: 'primary',
    });
    if (this.destroyed || this.draftKey !== key) return;
    if (resume && !this.readOnly) {
      const revision = this.facade.plan.revision;
      this.facade.applyPlanForEdit({ ...draft.plan, id: this.facade.plan.id, revision });
      this.isVisibleToOthers = this.canCreateTemplate && !this.clientId ? Boolean(draft.template) : false;
      this.facade.setPlan({ ...this.facade.plan, isWorkoutPlanTemplate: this.isVisibleToOthers });
      if (this.clientId) {
        this.refreshDates();
        this.facade.syncPlanDays();
      }
      // Le point de départ reste le programme du serveur : la barre dit « Modifications non enregistrées ».
      this.forgetUnsaved();
    } else {
      deleteProgramDraft(key);
    }
    this.draftReady = true;
  }

  /** Garde ce qui n'est pas enregistré ; efface le brouillon quand tout l'est. */
  private writeDraftNow(): void {
    const key = this.draftKey;
    if (!key || !this.draftReady || this.readOnly) return;
    const content = this.content();
    if (content === this.draftWritten) return;
    this.draftWritten = content;
    if (!this.savedContent.changed(content)) {
      deleteProgramDraft(key);
      return;
    }
    writeProgramDraft(key, {
      base: this.draftBase,
      savedAt: new Date().toISOString(),
      plan: { ...this.facade.plan, workoutDays: this.days },
      template: Boolean(this.isVisibleToOthers),
    });
  }

  /** Enregistré, ou l'éditeur quitté (le coach a répondu à « quitter sans enregistrer ») : plus de brouillon. */
  private stopDraft(): void {
    if (this.draftTimer) clearInterval(this.draftTimer);
    this.draftTimer = null;
    deleteProgramDraft(this.draftKey);
    this.draftKey = null;
  }

  @HostListener('window:pagehide')
  onPageHide(): void {
    this.writeDraftNow();
  }

  /** « Semaine 2 · Jour 3 »: the days are numbered 1 to 7 in each week. */
  private weekDayLabel(day: WorkoutDay): string {
    const index = this.days.indexOf(day);
    return this.translate.instant('WEEK_DAY_LABEL', { week: Math.floor(index / 7) + 1, day: (index % 7) + 1 });
  }

  /** The client did something in the program: its dates no longer move (« Modifier les dates », rule D1). */
  get clientStarted(): boolean {
    return this.isClientMode && this.days.some((day) => workoutDayActive(day));
  }

  /** New dates from « Modifier les dates » (or its « Annuler »): the days follow, the server already has them. */
  onClientDatesMoved(dates: { start: string; end: string }): void {
    this.startDate = dates.start;
    this.refreshDates();
    this.facade.syncPlanDays();
    this.savedEnd = this.endDate || null;
  }

  /**
   * Opened on a day (the client's « Programmes » tab, « Remplir »): that day, its week open. Otherwise a client's
   * program opens on its first day that can still change (the past days are read-only), not on a past day 1.
   */
  private openRequestedDay(): void {
    const dayNumber = requestedDayNumber(this.route);
    const today = todayIso();
    const day = dayNumber > 0
      ? this.days[dayNumber - 1]
      : this.isClientMode && !this.readOnly && this.selectedDay && this.isDayLocked(this.selectedDay, today)
        ? this.days.find((d) => !this.isDayLocked(d, today))
        : null;
    if (day) this.selectDay(day);
  }

  /** A client program: each day gets its date from the start, in the order of the days (library programs have none). */
  private refreshDates(): void {
    if (!this.clientId || !this.startDate) return;
    const [year, month, date] = this.startDate.split('-').map(Number);
    const locale = this.dateLocale();
    this.days.forEach((day, index) => {
      const current = new Date(year, month - 1, date + index);
      day.date = this.toIsoDate(current);
      day.dayOfWeek = current.toLocaleDateString(locale, { weekday: 'long' });
      day.dayNumber = index + 1;
      renumberDayTitle(day, index);
    });
    this.endDate = this.days.length ? this.days[this.days.length - 1].date || this.startDate : this.startDate;
  }

  private toIsoDate(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  private dateLocale(): string {
    return intlLocale(this.translate.currentLang, 'en-US');
  }

  /** Short date of a day in the structure rail (client programs). */
  getRailDateLabel(day: WorkoutDay): string {
    if (!day.date) return '';
    const date = new Date(`${String(day.date).slice(0, 10)}T00:00:00`);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString(this.dateLocale(), { weekday: 'short', day: 'numeric', month: 'short' });
  }

  /** The toolbar sticks right under the app header, whatever its real height (it changes with the screen and the
   *  header content), so the page never shows through between them. */
  ngAfterViewInit(): void {
    const header = document.querySelector<HTMLElement>('app-header .navbar, app-header nav');
    if (!header) return;
    const measure = () => {
      const height = Math.round(header.getBoundingClientRect().height);
      if (height > 0) this.host.nativeElement.style.setProperty('--wb-app-header', `${height}px`);
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      this.headerObserver = new ResizeObserver(measure);
      this.headerObserver.observe(header);
    }
  }

  /** Le jour ouvert reste visible dans la liste de gauche (défile jusqu'à lui quand il change). */
  private readonly activeDayRail = new ActiveDayRail(() => this.host.nativeElement);

  ngAfterViewChecked(): void {
    this.activeDayRail.follow(this.selectedDay?.id ?? null, this.mobileStructureOpen);
  }

  /** La semaine qui contient le jour ouvert (son titre est mis en couleur). */
  weekHasSelectedDay(week: { days: WorkoutDay[] }): boolean {
    const id = this.selectedDay?.id;
    return id != null && week.days.some(day => day.id === id);
  }

  private scheduleExercisePrefetch(): void {
    const run = () => this.facade.prefetchExercises();
    const win = window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number };
    if (win.requestIdleCallback) win.requestIdleCallback(run, { timeout: 1500 });
    else setTimeout(run, 300);
  }

  get totalExercises(): number {
    return this.facade.totalExercises;
  }

  get workoutWeeks(): { label: string; days: WorkoutDay[] }[] {
    const weeks: { label: string; days: WorkoutDay[] }[] = [];

    for (let index = 0; index < this.days.length; index += 7) {
      weeks.push({
        label: `WEEK ${Math.floor(index / 7) + 1}`,
        days: this.days.slice(index, index + 7),
      });
    }

    return weeks;
  }

  getWeekDisplayLabel(label: string): string {
    const number = label.match(/\d+/)?.[0] || label;
    return this.translate.instant('WEEK_NUMBER', { number });
  }

  /**
   * One name per day (2026-12-16): the name of its workout, as the client reads it (« Cardio + Musculation »);
   * « Jour 3 » when it has none. The day's own name (« Full Body A » in the examples) is not shown any more.
   */
  getDayDisplayTitle(day: WorkoutDay): string {
    return workoutSessionName(day, normalizeLang(this.translate.currentLang) === 'fr') || this.dayNumberTitle(day);
  }

  /**
   * A day in « Structure du programme » (2026-12-16): the names of its workouts (« Cardio + Séance 2 »), the day's
   * number below (« Jour 2 · 2 séances »). A workout without a name: its first exercises in grey, a hint for the coach.
   */
  railDayName(day: WorkoutDay): { title: string; meta?: string; hint?: boolean } {
    const number = this.dayNumberTitle(day);
    if (day.isRestDay) return { title: number };
    const sessions = (day.workoutSessions || []).filter((s) => s.exercises?.length || this.isOwnSessionName(s.name));
    if (!sessions.length) return { title: number };
    const meta = sessions.length > 1 ? `${number} · ${sessions.length} ${this.ht('workouts', 'séances')}` : number;
    if (sessions.some((s) => this.isOwnSessionName(s.name))) {
      const title = sessions
        .map((s, i) => (this.isOwnSessionName(s.name) ? s.name!.trim() : this.translate.instant('SESSION_NUMBER', { number: i + 1 })))
        .join(' + ');
      return { title, meta };
    }
    const exercises = sessions.flatMap((s) => s.exercises || []).map((e: any) => String(e?.name ?? '').trim()).filter(Boolean);
    return exercises.length ? { title: exercises.slice(0, 2).join(', '), meta, hint: true } : { title: number };
  }

  /** A name the coach typed (not « Main Session », « Day 3 »…). */
  private isOwnSessionName(name: string | null | undefined): boolean {
    const n = (name || '').trim().toLowerCase();
    return !!n && !['main session', 'séance principale', 'session', 'séance', 'workout', 'rest day', 'jour de repos'].includes(n)
      && !/^(day|jour)\s+\d+$/.test(n);
  }

  /** « Jour 3 »: the title of the day in the editor, the workout's name is typed beside it. */
  dayNumberTitle(day: WorkoutDay): string {
    const index = this.days.indexOf(day);
    return this.translate.instant('DAY_NUMBER', { number: index >= 0 ? index + 1 : day.dayNumber || 1 });
  }

  getWeekWorkoutCount(days: WorkoutDay[]): number {
    return days.filter((day) =>
      this.getDayExerciseCount(day) > 0
    ).length;
  }

  getDayBuilderStatus(day: WorkoutDay): 'EMPTY' | 'READY' | 'REST_DAY' {
    return workoutDayState(day);
  }

  /** Days summary (last filled day, gaps), computed once per change detection: the rail asks it for every day. */
  private summaryCache: ProgramSummary | null = null;

  ngDoCheck(): void {
    this.summaryCache = null;
    this.calendarCache = null;
    this.checkCycle++;
    this.win.check(this.saveError);
  }

  /**
   * « Modifications non enregistrées » in the toolbar (audit workouts M13). Comparing the whole program as text at each
   * change detection was slow on a big program: the answer is kept, computed again at most every UNSAVED_CHECK_MS. Asked
   * again before that, a timer brings one more check once the delay is over, so the toolbar always ends up right. The
   * guard « quitter sans enregistrer » and the browser's question (closing the tab) still compare at once
   * (hasUnsavedChanges).
   */
  private static readonly UNSAVED_CHECK_MS = 400;
  private unsavedCache: boolean | null = null;
  private unsavedCheckedAt = 0;
  private unsavedCheckedCycle = -1;
  private unsavedTimer: ReturnType<typeof setTimeout> | null = null;
  private checkCycle = 0;

  get unsaved(): boolean {
    const now = Date.now();
    const age = now - this.unsavedCheckedAt;
    if (this.unsavedCache === null || age >= CreateWorkoutComponent.UNSAVED_CHECK_MS) {
      this.unsavedCache = this.hasUnsavedChanges();
      this.unsavedCheckedAt = now;
      this.unsavedCheckedCycle = this.checkCycle;
    } else if (this.unsavedCheckedCycle !== this.checkCycle && !this.unsavedTimer && !this.destroyed) {
      // A later change detection (a key typed…) inside the delay: one more check once it is over.
      this.unsavedTimer = setTimeout(() => (this.unsavedTimer = null), CreateWorkoutComponent.UNSAVED_CHECK_MS - age + 20);
    }
    return this.unsavedCache;
  }

  /** Saved, loaded, read-only…: the toolbar asks again at once. */
  private forgetUnsaved(): void {
    this.unsavedCache = null;
  }

  get programSummary(): ProgramSummary {
    return this.summaryCache ??= workoutSummary(this.days);
  }

  /**
   * State shown on a day of the rail (backlog-programmes.md R3/R4): filled, rest, to fix (an error), empty, or empty
   * in the middle of the program (to fill or to mark as rest before saving).
   */
  dayRailState(day: WorkoutDay): ProgramDayState | 'GAP' {
    const state = workoutDayStatus(day);
    if (state !== 'EMPTY') return state;
    return this.days.indexOf(day) + 1 < this.programSummary.lastNonEmpty ? 'GAP' : 'EMPTY';
  }

  /** Filled and rest days of a week. */
  getWeekReadyCount(days: WorkoutDay[]): number {
    return days.filter((day) => this.getDayBuilderStatus(day) !== 'EMPTY').length;
  }

  getSelectedWeekNumber(): number {
    const index = Math.max(0, this.days.indexOf(this.selectedDay!));
    return Math.floor(index / 7) + 1;
  }

  getDayExerciseCount(day: WorkoutDay): number {
    const sessions = day.workoutSessions?.length
      ? day.workoutSessions
      : (day.session ? [day.session] : []);
    return sessions.reduce(
      (total, session) => total + (session.exercises?.length || 0),
      0
    );
  }

  getDayDateLabel(day: WorkoutDay): string {
    if (!day.date) return '';
    const date = new Date(`${day.date}T00:00:00`);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString(intlLocale(this.translate.currentLang, 'en-US'), {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
    });
  }

  isWeekCollapsed(weekLabel: string): boolean {
    return this.collapsedWeeks.has(Number(weekLabel.replace(/\D/g, '')));
  }

  toggleWeek(weekLabel: string): void {
    const weekNumber = Number(weekLabel.replace(/\D/g, ''));
    if (this.collapsedWeeks.has(weekNumber)) {
      this.collapsedWeeks.delete(weekNumber);
    } else {
      this.collapsedWeeks.add(weekNumber);
    }
  }

  allWeeksExpanded(): boolean {
    return this.workoutWeeks.every((_, index) => !this.collapsedWeeks.has(index + 1));
  }

  toggleAllWeeks(): void {
    if (this.allWeeksExpanded()) {
      for (let i = 1; i <= this.workoutWeeks.length; i++) {
        this.collapsedWeeks.add(i);
      }
    } else {
      this.collapsedWeeks.clear();
    }
  }

  getWeekDateRange(week: { days: WorkoutDay[] }): string {
    const dates = week.days
      .filter(d => d.date)
      .map(d => new Date(`${d.date}T00:00:00`))
      .filter(d => !Number.isNaN(d.getTime()))
      .sort((a, b) => a.getTime() - b.getTime());
    if (!dates.length) return '';
    const fmt = (d: Date) =>
      d.toLocaleDateString(intlLocale(this.translate.currentLang, 'en-US'), { month: 'short', day: 'numeric' });
    return `${fmt(dates[0])} – ${fmt(dates[dates.length - 1])}`;
  }

  /** Semaines et jours de « Structure du programme » (composant commun avec les éditeurs nutrition). */
  get railWeeks(): RailWeek<{ label: string; days: WorkoutDay[] }, WorkoutDay>[] {
    const today = todayIso();
    return this.workoutWeeks.map((week) => {
      const days = week.days.map((d) => ({
        day: d,
        id: d.id,
        ...this.railDayName(d),
        date: this.isClientMode ? this.getRailDateLabel(d) : '',
        state: this.dayRailState(d),
        locked: this.isDayLocked(d, today),
      }));
      return {
        week,
        key: week.label,
        label: this.getWeekDisplayLabel(week.label),
        range: this.isClientMode ? this.getWeekDateRange(week) : '',
        ready: this.getWeekReadyCount(week.days),
        collapsed: this.isWeekCollapsed(week.label),
        days,
        // Une semaine déjà commencée ne se supprime pas (cadenas sur sa 🗑, comme dans le calendrier).
        locked: days.some((d) => d.locked),
      };
    });
  }

  /**
   * Programme d'un client : un jour passé ou déjà commencé reste à sa place, dans la liste comme dans le calendrier
   * (même règle que `locked` de program-calendar.model.ts ; le serveur refuse aussi de déplacer un jour fait).
   */
  isDayLocked(day: WorkoutDay, today = todayIso()): boolean {
    if (!this.isClientMode) return false;
    const iso = isoOf(day.date);
    return (!!iso && iso < today) || workoutDayActive(day);
  }

  getSelectedDayDateLabel(): string {
    // A library program has no dates (its days are « Jour 1, Jour 2… »), as in the structure column.
    if (!this.isClientMode || !this.selectedDay?.date) return '';

    const date = new Date(`${this.selectedDay.date}T00:00:00`);
    if (Number.isNaN(date.getTime())) return '';

    return date.toLocaleDateString(intlLocale(this.translate.currentLang, 'en-US'), {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }

  /** A duration asked (address, choice of the coach): 1 to the cap, or the current length of a longer program. */
  private normalizeDurationWeeks(value: number): number {
    return Math.max(1, Math.min(Number(value) || 4, Math.max(this.maxWeeks, this.days.length ? weeksOfDays(this.days.length) : 0)));
  }

  /**
   * Programme d'un client : le moins de semaines possible. Une semaine déjà commencée (jour passé ou fait par le
   * client) ne se supprime pas, ni par sa 🗑 ni en raccourcissant la durée.
   */
  get minimumWeeks(): number {
    const today = todayIso();
    return minimumWeeksKept(this.days, (d) => this.isDayLocked(d, today));
  }

  onDurationWeeksChange(value: number) {
    const nextWeeks = this.normalizeDurationWeeks(value);
    // The real length (not capped): fewer weeks than now always asks first.
    const currentWeeks = weeksOfDays(this.days.length || 1);

    // A week already started stays: said at once (the server would refuse the save), the list keeps its value.
    const minimum = this.minimumWeeks;
    if (nextWeeks < currentWeeks && nextWeeks < minimum) {
      this.toast.show({
        type: 'warning',
        title: this.translate.instant('PLAN_SHORTEN_LOCKED_TITLE'),
        message: this.translate.instant('PLAN_EDIT_WEEK_STARTED', { week: minimum }),
      });
      this.durationWeeks = nextWeeks;
      setTimeout(() => (this.durationWeeks = currentWeeks));
      return;
    }

    if (nextWeeks < currentWeeks) {
      this.pendingDurationWeeks = nextWeeks;
      this.pendingDurationRemovedDays = this.days.length - nextWeeks * 7;
      this.durationWeeks = currentWeeks;
      return;
    }

    this.applyDurationWeeks(nextWeeks);
  }

  confirmDurationReduction() {
    if (!this.pendingDurationWeeks) return;
    const nextWeeks = this.pendingDurationWeeks;
    this.pendingDurationWeeks = null;
    this.pendingDurationRemovedDays = 0;
    this.applyDurationWeeks(nextWeeks);
    if (this.saveAfterDuration) {
      this.saveAfterDuration = false;
      this.savePlan();
    }
  }

  cancelDurationReduction() {
    this.pendingDurationWeeks = null;
    this.pendingDurationRemovedDays = 0;
    // « Modifier le programme » : le reste est déjà appliqué, on l'enregistre avec l'ancienne durée.
    if (this.saveAfterDuration) {
      this.saveAfterDuration = false;
      this.savePlan();
    }
  }

  // ---------- « Modifier le programme » (programme déjà créé) ----------

  planEditOpen = false;
  planEdit = { name: '', details: '', weeks: 4, visible: false };
  planEditError = '';
  /** La durée réduite attend la confirmation (jours retirés) avant l'enregistrement. */
  private saveAfterDuration = false;
  /**
   * 2026-12-23: the days go only when a saved program is saved right after (« Modifier le programme »): « irréversible »
   * then; otherwise nothing is saved yet and the window says so.
   */
  get durationSavesNow(): boolean {
    return this.saveAfterDuration && !!this.workoutPlan?.id;
  }

  /** Ouvre la fenêtre avec les valeurs actuelles : rien ne change tant que le coach n'enregistre pas. */
  openPlanEdit() {
    this.planEdit = {
      name: this.workoutPlan.name || '',
      details: this.workoutPlan.details || '',
      weeks: this.durationWeeks,
      visible: this.isVisibleToOthers,
    };
    this.planEditError = '';
    this.planEditOpen = true;
    setTimeout(() => document.getElementById('npPlanEditName')?.focus());
  }

  closePlanEdit() {
    this.planEditOpen = false;
  }

  // ---------- « Supprimer ce programme » / « Retirer ce programme » dans « Modifier » (2026-12-30) ----------
  // L'utilisateur ne trouvait pas comment supprimer un programme depuis son écran (liste ou calendrier) : le bouton est
  // en bas de « Modifier », la barre du haut reste légère. Bibliothèque : la fenêtre de suppression de la liste.
  // Programme d'un client : la fenêtre « Retirer ce programme » de sa fiche (« Arrêter aujourd'hui » s'il l'a suivi).

  /** Supprimé, retiré ou arrêté d'ici : on quitte l'éditeur sans « Modifications non enregistrées ». */
  private programGone = false;
  /** Bibliothèque : la fenêtre « Supprimer le programme » ouverte. */
  deleteOpen = false;
  deleting = false;
  /** Programme d'un client : la fenêtre « Retirer ce programme ». */
  removeTarget: OverviewItem | null = null;
  removing = false;

  /** Un programme enregistré que le coach peut changer ; dans une équipe, seulement le sien (comme la liste). */
  get canDeleteHere(): boolean {
    if (!this.workoutPlan?.id || !this.isEditMode || this.readOnly || this.embedded || this.planLoading || this.planLoadError) return false;
    return this.isClientMode || this.teamLibrary.removable(this.workoutPlan as any);
  }

  /** Les clients qui l'ont reçu gardent leur copie : dit pour un programme de la bibliothèque, pas un modèle YoCoach. */
  get deleteKeepsCopies(): boolean {
    return !this.isVisibleToOthers && !this.workoutPlan?.isWorkoutPlanTemplate;
  }

  askDeleteProgram(): void {
    if (!this.canDeleteHere) return;
    this.planEditOpen = false;
    if (this.isClientMode) {
      this.removeTarget = this.clientProgramItem();
      return;
    }
    this.deleteOpen = true;
  }

  /** Ce que la fenêtre « Retirer » doit savoir, lu dans l'éditeur (le programme vient d'être lu avec les séances du client). */
  private clientProgramItem(): OverviewItem {
    const today = todayIso();
    const start = this.startDate || '';
    const end = this.endDate || null;
    const doneDays = this.days.filter((day) => workoutDayActive(day)).length;
    return {
      id: this.workoutPlan.id as string,
      name: this.workoutPlan.name || '',
      startDate: start,
      endDate: end,
      stoppedAt: this.stoppedAt,
      file: false,
      fileKind: null,
      totalDays: this.days.length,
      readyDays: this.days.length,
      doneDays,
      weeks: weeksOfDays(this.days.length),
      status: end && end < today ? 'FINISHED' : start > today ? 'UPCOMING' : 'CURRENT',
    };
  }

  closeDeleteProgram(): void {
    if (!this.deleting) this.deleteOpen = false;
  }

  confirmDeleteProgram(): void {
    const id = this.workoutPlan?.id;
    if (!id || this.deleting) return;
    this.deleting = true;
    this.workoutService.deleteWorkout(id, true).subscribe({
      next: () => {
        this.deleting = false;
        this.deleteOpen = false;
        this.toast.success(this.translate.instant('PROGRAM_DELETED'));
        this.workoutService.libraryChanged.next();
        this.leaveGoneProgram();
      },
      // Refusé : le message du serveur s'affiche, la fenêtre reste ouverte (réessayer ou annuler).
      error: () => (this.deleting = false),
    });
  }

  confirmRemoveProgram(): void {
    const target = this.removeTarget;
    if (!target || this.removing) return;
    this.removing = true;
    this.workoutService.deleteWorkout(target.id, true).subscribe({
      next: () => {
        this.removing = false;
        this.removeTarget = null;
        this.toast.show({ type: 'success', title: this.translate.instant('CLIENT_PROGRAMS.REMOVED') });
        this.programSchedule.changed$.next();
        this.leaveGoneProgram();
      },
      error: (error) => {
        this.removing = false;
        // Le client s'y est entraîné entre-temps : le serveur le garde (son historique) et la fiche le dit.
        if (isHasActivityError(error)) {
          this.removeTarget = null;
          this.toast.show({ type: 'warning', title: this.translate.instant('CLIENT_PROGRAMS.REMOVE_HAS_ACTIVITY'), duration: 10000 });
          return;
        }
        this.toast.show({ type: 'error', title: this.translate.instant('CLIENT_PROGRAMS.REMOVE_FAILED') });
      },
    });
  }

  /** « Arrêter aujourd'hui » fait : les jours à venir sont partis, on revient à la fiche du client qui le montre arrêté. */
  onClientProgramStopped(): void {
    this.removeTarget = null;
    this.programSchedule.changed$.next();
    this.leaveGoneProgram();
  }

  private leaveGoneProgram(): void {
    this.programGone = true;
    // Plus rien à garder : ni brouillon, ni programme vide créé ici à retirer en partant (il n'existe plus).
    this.autoCreatedId = null;
    this.stopDraft();
    this.goBack();
  }

  savePlanEdit() {
    const name = this.planEdit.name.trim();
    if (!name) {
      this.planEditError = 'PLAN_EDIT_NAME_REQUIRED';
      document.getElementById('npPlanEditName')?.focus();
      return;
    }
    // Moins de semaines que la dernière semaine commencée : la fenêtre reste ouverte, le message est sous la durée.
    if (this.normalizeDurationWeeks(this.planEdit.weeks) < this.minimumWeeks) {
      document.getElementById('npPlanEditWeeks')?.focus();
      return;
    }
    this.workoutPlan.name = name;
    this.workoutPlan.details = this.planEdit.details.trim();
    this.facade.showPlanDescription = !!this.workoutPlan.details;
    if (this.canCreateTemplate && !this.isClientMode) this.isVisibleToOthers = this.planEdit.visible;
    this.planEditOpen = false;

    const weeks = this.normalizeDurationWeeks(this.planEdit.weeks);
    if (weeks !== this.durationWeeks) {
      this.onDurationWeeksChange(weeks);
      // Moins de semaines : la confirmation des jours retirés s'affiche, l'enregistrement suit sa réponse.
      if (this.pendingDurationWeeks) {
        this.saveAfterDuration = true;
        return;
      }
    }
    this.savePlan();
  }

  private applyDurationWeeks(weeks: number) {
    this.durationWeeks = this.normalizeDurationWeeks(weeks);
    this.facade.setDurationWeeks(this.durationWeeks);
    this.refreshDates();
  }

  trackByDay = (index: number, d: WorkoutDay) => d.id;
  trackByWeek = (index: number, week: {label: string}) => week.label;
  trackByExercise = (_: number, ex: Exercise) => ex.id;

  selectDay(d: WorkoutDay) {
    if (d !== this.selectedDay) this.stopExerciseVideo();
    this.facade.selectDay(d);
    const weekIndex = this.workoutWeeks.findIndex(week => week.days.some(day => day.id === d.id));
    if (weekIndex >= 0) this.collapsedWeeks.delete(weekIndex + 1);
  }

  addDay() {
    this.facade.addDay();
    this.refreshDates();
  }

  duplicateSelectedDay() {
    this.facade.duplicateSelectedDay();
    this.refreshDates();
  }

  togglePlanDescription() {
    this.facade.showPlanDescription = !this.facade.showPlanDescription;
  }

  toggleDayDescription() {
    if (this.facade.selectedDay) {
      this.facade.selectedDay.showDescription =
        !this.facade.selectedDay.showDescription;
    }
  }

  toggleRestNotes() {
    this.facade.showRestNotes = !this.facade.showRestNotes;
  }

  async toggleRestDay() {
    const day = this.selectedDay;
    if (!day || this.dayReadOnly) return;
    // A rest day has no session: the exercises of the day are removed, so it is asked first.
    if (!day.isRestDay && workoutDayStatus(day) !== 'EMPTY') {
      const confirmed = await this.confirmDialog.ask({
        title: 'CONFIRM_ACTION.REST_DAY_TITLE',
        text: 'CONFIRM_ACTION.REST_DAY_TEXT',
        params: { label: this.weekDayLabel(day) },
        confirm: 'CONFIRM_ACTION.REST_DAY_CONFIRM',
      });
      if (!confirmed || this.selectedDay !== day) return;
    }

    this.selectedDay.isRestDay = !this.selectedDay.isRestDay;
    this.selectedDay.restDay = this.selectedDay.isRestDay;

    if (this.selectedDay.isRestDay) {
      this.stopExerciseVideo();
      this.facade.closeExerciseSelector();
      this.selectedDay.workoutSessions = [];
      this.selectedDay.session = null;
    } else {
      if (
        !this.selectedDay.workoutSessions ||
        this.selectedDay.workoutSessions.length === 0
      ) {
        const newSession: WorkoutSession = {
          name: '',
          exercises: [],
          totalSets: 0,
          totalReps: 0,
          totalDurationMin: 0,
        };

        this.selectedDay.workoutSessions = [newSession];
        this.selectedDay.session = newSession;
      } else {
        this.selectedDay.session = this.selectedDay.workoutSessions[0];
      }
    }
  }

  openExerciseSelector() {
    if (this.dayReadOnly) return;
    // Already fetched in the background: the panel opens with its list.
    this.facade.openExerciseSelector();
  }

  closeExerciseSelector() {
    this.facade.closeExerciseSelector();
  }

  closeExerciseModal() {
    this.facade.closeExerciseModal();
  }

  filterExercises() {
    this.facade.filterExercises();
  }

  showExerciseDetail(ex: Exercise) {
    this.facade.showExerciseDetail(ex);
  }

  addExerciseToSession() {
    this.facade.addExerciseToSession();
  }

  onFilterChange() {
    this.facade.onFilterChange();
  }

  nextPage() {
    this.facade.nextPage();
  }

  prevPage() {
    this.facade.prevPage();
  }

  goToExercisePage(targetPage: number) {
    this.facade.goToPage(targetPage);
  }

  /** The name typed in the exercise panel's search, when no exercise of the list has it: « Créer « … » ». */
  get quickExerciseName(): string {
    // 2026-12-23: compared with the whole library, not only the 10 exercises shown after the filters.
    return quickExerciseName(this.searchQuery, this.facade.libraryExercises);
  }

  /** « Squat existe déjà » when the exercise of this name is not in the page shown (filters, other page). */
  get existingExerciseForSearch(): Exercise | null {
    const name = String(this.searchQuery ?? '').trim();
    if (Array.from(name).length < 2) return null;
    const existing = findSameExercise(name, this.facade.libraryExercises);
    return existing && !this.exerciseDatabase.includes(existing) ? existing : null;
  }

  /** « Musculation », « Cardio »…: the exercise's type in the coach's language (never « STRENGTH »), else « Exercice ». */
  drawerTypeLabel(type: string | null | undefined): string {
    const code = String(type ?? '').trim().toUpperCase();
    if (!code) return this.translate.instant('EXERCISE');
    const key = `EXERCISE_TYPE_${code}`;
    const label = this.translate.instant(key);
    return label && label !== key ? label : code.charAt(0) + code.slice(1).toLowerCase().replace(/_/g, ' ');
  }

  /** « Utiliser cet exercice »: added (or put in place of the exercise replaced) as a click on « + » would. */
  useExistingExercise(exercise: Exercise): void {
    this.facade.quickExerciseOpen = false;
    this.handleSelectExercise(exercise);
  }

  /** Created from the panel: added (or put in place of the exercise replaced) as a click on « + » would. */
  onQuickExerciseCreated(created: Exercise): void {
    const exercise = this.facade.addCreatedExercise(created);
    this.facade.quickExerciseOpen = false;
    this.toast.success(this.translate.instant('EXERCISE_CREATED'));
    this.handleSelectExercise(exercise);
  }

  handleSelectExercise(ex: Exercise) {
    if (this.facade.replaceTarget) {
      void this.replaceWith(ex);
      return;
    }
    this.facade.handleSelectExercise(ex);
  }

  // ---------- « Remplacer » : un autre exercice à la même place, avec les mêmes chiffres ----------

  /**
   * L'exercice choisi dans la bibliothèque prend la place de l'ancien (facade.replaceExerciseIn).
   * Si l'ancien revient ailleurs dans les jours encore modifiables, le coach choisit : ce jour seulement, ou partout.
   * Un toast « Annuler » remet tout comme avant.
   */
  private async replaceWith(libraryEx: Exercise): Promise<void> {
    const targetId = this.facade.replaceTarget?.id;
    const list = this.dayExercises;
    const old = list.find((e) => e.id === targetId);
    this.facade.closeExerciseSelector();
    if (!old || this.dayReadOnly || this.facade.isSameExercise(libraryEx, old)) return;

    const session = this.selectedWorkoutSession;
    const here = this.facade.replaceExerciseIn(list, old, libraryEx);
    if (!here || !session) return;
    const swaps: { list: Exercise[]; session: any; before: Exercise; after: Exercise }[] = [{ list, session, before: old, after: here }];
    if (old.id && here.id && this.collapsedIds.has(old.id)) this.collapsedIds.add(here.id);
    this.facade.recomputeSession(session);
    this.flashAdded(here);

    const others = this.otherPlaces(old);
    if (others.length) {
      const everywhere = await this.confirmDialog.ask({
        title: 'REPLACE_EXERCISE.EVERYWHERE_TITLE',
        text: others.length > 1 ? 'REPLACE_EXERCISE.EVERYWHERE_TEXT' : 'REPLACE_EXERCISE.EVERYWHERE_TEXT_ONE',
        params: { old: old.name, name: here.name, count: others.length },
        confirm: 'REPLACE_EXERCISE.EVERYWHERE',
        cancel: 'REPLACE_EXERCISE.ONLY_HERE',
        icon: 'refresh-cw',
        tone: 'primary',
      });
      if (everywhere) {
        for (const place of others) {
          const after = this.facade.replaceExerciseIn(place.list, place.ex, libraryEx);
          if (!after) continue;
          if (place.ex.id && after.id && this.collapsedIds.has(place.ex.id)) this.collapsedIds.add(after.id);
          this.facade.recomputeSession(place.session);
          swaps.push({ list: place.list, session: place.session, before: place.ex, after });
        }
      }
    }

    const undo = () => {
      for (const swap of swaps) {
        const at = swap.list.indexOf(swap.after);
        if (at < 0) continue;
        swap.list.splice(at, 1, swap.before);
        this.facade.recomputeSession(swap.session);
      }
    };
    this.toast.show({
      type: 'success',
      title: this.translate.instant('REPLACE_EXERCISE.DONE', { name: here.name }),
      message: this.translate.instant(
        swaps.length > 1 ? 'REPLACE_EXERCISE.DONE_MANY' : (old.type === 'CARDIO') !== (here.type === 'CARDIO') ? 'REPLACE_EXERCISE.DONE_CHANGED' : 'REPLACE_EXERCISE.DONE_ONE',
        { count: swaps.length },
      ),
      duration: 8000,
      actions: [{ label: this.translate.instant('COPY_DAYS.UNDO'), run: undo, icon: 'fa-undo' }],
    });
  }

  /** Les autres places de cet exercice dans le programme, sauf les jours déjà faits ou passés (isDayLocked). */
  private otherPlaces(old: Exercise): { list: Exercise[]; session: any; ex: Exercise }[] {
    const places: { list: Exercise[]; session: any; ex: Exercise }[] = [];
    const today = todayIso();
    for (const day of this.days) {
      if (day.restDay || (day as any).isRestDay || this.isDayLocked(day, today)) continue;
      for (const session of day.workoutSessions ?? []) {
        const list: Exercise[] = session?.exercises ?? [];
        for (const ex of list) {
          if (ex !== old && this.facade.isSameExercise(ex, old)) places.push({ list, session, ex });
        }
      }
    }
    return places;
  }

  // ---------- Entrée : la case suivante, comme dans un tableur ----------

  /**
   * Entrée dans une case de série : le curseur va à la case suivante (Maj+Entrée : la précédente), d'un exercice
   * au suivant. Sur la dernière case d'un exercice réglé série par série : une série de plus (copie de la dernière)
   * et le curseur dans sa première case. Après la toute dernière case, Entrée laisse la case.
   */
  onFieldEnter(event: Event, step: 1 | -1): void {
    const field = event.target;
    if (!(field instanceof HTMLInputElement) || !field.classList.contains('wkex-input') || (event as KeyboardEvent).isComposing) return;
    event.preventDefault();
    const stack = event.currentTarget as HTMLElement;
    const visible = (root: ParentNode) =>
      Array.from(root.querySelectorAll<HTMLInputElement>('input.wkex-input')).filter((f) => !f.disabled && f.getClientRects().length > 0);
    const fields = visible(stack);
    const at = fields.indexOf(field);
    if (at < 0) return;

    const card = field.closest<HTMLElement>('.wkex-card');
    if (step === 1 && card && field.closest('.wkex-sets')) {
      const inCard = fields.filter((f) => card.contains(f));
      const ex = this.dayExercises.find((e) => e.id === card.dataset['exid']);
      if (inCard[inCard.length - 1] === field && ex && this.facade.repeatLastSet(ex)) {
        this.cdr.detectChanges();
        const rows = card.querySelectorAll<HTMLElement>('.wkex-sets__row');
        const first = rows.length ? visible(rows[rows.length - 1])[0] : null;
        this.focusField(first ?? field);
        return;
      }
    }

    const next = fields[at + step];
    if (next) this.focusField(next);
    else field.blur();
  }

  /** Le curseur dans la case, son contenu choisi : ce qu'on tape le remplace (comme Tab). */
  private focusField(field: HTMLInputElement): void {
    const select = () => {
      try {
        field.select();
      } catch {
        /* some inputs cannot select their text */
      }
    };
    field.focus();
    select();
    // Une série toute neuve reçoit sa valeur juste après (ngModel) : écrire la valeur retire le choix, on le refait.
    setTimeout(() => {
      if (document.activeElement === field) select();
    });
  }

  isExerciseAdded(ex: Exercise): boolean {
    return this.facade.isExerciseAdded(ex);
  }

  isExerciseInSession(ex: Exercise): boolean {
    return this.facade.isExerciseInSession(ex);
  }

  isInSuperset(i: number) {
    return this.facade.isInSuperset?.(i) ?? false;
  }

  isSecondOfSuperset(i: number) {
    return this.facade.isSecondOfSuperset?.(i) ?? false;
  }

  isSupersetPair(i: number) {
    return this.facade.isSupersetPair?.(i) ?? false;
  }

  canShowSupersetButton(i: number) {
    return this.facade.canShowSupersetButton?.(i) ?? false;
  }

  toggleSuperset(i: number) {
    this.facade.toggleSuperset?.(i);
  }

  handleRemoveExercise(exId: string) {
    if (this.activeVideoExerciseId === exId) this.stopExerciseVideo();

    this.facade.handleRemoveExercise?.(exId);
  }

  /** Lâché dans la liste sur un autre jour : les deux jours échangent leur place, avec « Annuler » (comme le calendrier). */
  onDropDay(event: CdkDragDrop<WorkoutDay[]>) {
    if (this.readOnly) return;
    const from = this.days[event.previousIndex];
    const to = this.days[event.currentIndex];
    if (!from || !to || from === to) return;
    // Comme dans le calendrier : un jour passé ou déjà commencé ne bouge pas, et on ne lâche rien dessus.
    const today = todayIso();
    if (this.isDayLocked(from, today) || this.isDayLocked(to, today)) {
      this.toast.show({
        type: 'warning',
        title: this.ht('This day cannot be moved here', 'Ce jour ne peut pas aller là'),
        message: this.ht('Past days and days the client already started stay in place.', 'Les jours passés ou déjà commencés par le client restent à leur place.'),
      });
      return;
    }
    this.onCalendarSwap({ from, to });
  }

  /** Après un déplacement : les dates (programme d'un client) ou les titres « Jour N » suivent la place du jour. */
  private renumberDays(): void {
    if (this.isClientMode) {
      this.refreshDates();
      return;
    }
    this.days.forEach((day, index) => {
      day.dayNumber = index + 1;
      renumberDayTitle(day, index);
    });
  }

  // ---------- Glisser-déposer : un exercice seul, un exercice dans son groupe, ou tout un groupe ----------
  // Dès qu'on appuie sur une poignée ☰, la liste se replie en lignes (un superset / circuit = une seule ligne) :
  // on voit toute la séance, un trait bleu montre où l'élément va tomber, les places interdites n'en ont pas.

  /** 'units' : on déplace un exercice seul ou un groupe entier ; 'members' : un exercice à l'intérieur de son groupe. */
  sortMode: 'units' | 'members' | null = null;
  private sortGroupId: string | null = null;
  private dragActive = false;
  /** Les lignes que l'on peut glisser, dans l'ordre de la page : en-tête de groupe ('head') ou exercice ('ex'). */
  private sortRows: { kind: 'head' | 'ex'; i: number }[] = [];
  /** Téléphone / tablette : on garde le doigt un instant avant d'attraper (sinon on déplace en voulant défiler). */
  readonly dragDelay = { touch: 300, mouse: 0 };
  /** Espaces vides ajoutés pendant le glisser quand la page ne peut pas défiler assez
   *  pour garder l'élément attrapé sous le pointeur (la liste repliée est bien plus courte). */
  sortSpacerTop = 0;
  sortSpacerBottom = 0;
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly documents = inject(DocumentService);
  readonly teamLibrary = inject(TeamLibraryService);

  private get dayExercises(): Exercise[] {
    return this.selectedWorkoutSession?.exercises ?? [];
  }

  /** Appui sur une poignée ☰ : la liste passe en lignes avant que le geste commence. */
  beginSort(mode: 'units' | 'members', i: number, ev?: Event) {
    if (this.dayReadOnly || this.dragActive) return;
    if (ev instanceof MouseEvent && ev.button !== 0) return;
    const list = this.dayExercises;
    if (!list[i]) return;
    const item = (ev?.target as HTMLElement | null)?.closest('.cdk-drag') as HTMLElement | null;
    const before = item?.getBoundingClientRect().top;
    this.groupMenuAt = null;
    this.sortMode = mode;
    this.sortGroupId = mode === 'members' ? list[i].supersetGroupId ?? null : null;
    this.sortRows = [];
    list.forEach((ex, index) => {
      if (isGroupStart(list, index)) this.sortRows.push({ kind: 'head', i: index });
      if (mode === 'members' || !ex.supersetGroupId) this.sortRows.push({ kind: 'ex', i: index });
    });
    // La liste se replie tout de suite (avant que le geste commence) ; on garde l'élément sous le pointeur.
    if (item && before != null) {
      this.cdr.detectChanges();
      this.keepUnderPointer(item, before);
    }
  }

  /** Défile la page pour que l'élément attrapé reste sous le pointeur ; sinon un espace vide en haut ou en bas. */
  private keepUnderPointer(item: HTMLElement, before: number) {
    const scroller = this.scrollParent(item);
    for (let attempt = 0; attempt < 3; attempt++) {
      const error = item.getBoundingClientRect().top - before;
      if (Math.abs(error) < 1) return;
      const max = scroller.scrollHeight - scroller.clientHeight;
      const target = scroller.scrollTop + error;
      const clamped = Math.max(0, Math.min(max, target));
      scroller.scrollTop = clamped;
      const rest = target - clamped;
      if (Math.abs(rest) < 1) continue;
      if (rest < 0) this.sortSpacerTop += -rest; // page tout en haut : l'espace vide pousse l'élément vers le bas
      else this.sortSpacerBottom += rest; // page tout en bas : on lui donne de la place pour défiler
      this.cdr.detectChanges();
    }
  }

  private scrollParent(el: HTMLElement): HTMLElement {
    for (let node = el.parentElement; node; node = node.parentElement) {
      const overflow = getComputedStyle(node).overflowY;
      if ((overflow === 'auto' || overflow === 'scroll') && node.scrollHeight > node.clientHeight) return node;
    }
    return (document.scrollingElement as HTMLElement) || document.documentElement;
  }

  onDragStarted() {
    this.dragActive = true;
  }

  /** Filet de sécurité : la liste se déplie toujours à la fin du geste. */
  onDragEnded() {
    setTimeout(() => {
      if (this.dragActive) this.endSort();
    });
  }

  /** Appui relâché sans avoir glissé : la liste se déplie. */
  @HostListener('document:mouseup')
  @HostListener('document:touchend')
  @HostListener('document:touchcancel')
  onPointerReleased() {
    if (this.sortMode && !this.dragActive) this.endSort();
  }

  private endSort() {
    this.sortMode = null;
    this.sortGroupId = null;
    this.dragActive = false;
    this.sortRows = [];
    this.sortSpacerTop = 0;
    this.sortSpacerBottom = 0;
  }

  private rowOf(data: { kind: 'head' | 'ex'; i: number } | null | undefined): number {
    return data ? this.sortRows.findIndex((r) => r.kind === data.kind && r.i === data.i) : -1;
  }

  /** Les places permises pour la ligne `from` (bornes comprises). */
  private allowedRows(from: number): { min: number; max: number } {
    const rows = this.sortRows;
    const list = this.dayExercises;
    if (this.sortMode === 'members') {
      const own = rows
        .map((r, k) => (r.kind === 'ex' && list[r.i]?.supersetGroupId === this.sortGroupId ? k : -1))
        .filter((k) => k >= 0);
      return own.length ? { min: Math.min(...own), max: Math.max(...own) } : { min: from, max: from };
    }
    // Un exercice seul ou un groupe : partout, sauf que l'échauffement reste en haut (ses lignes sont les premières).
    const warm = warmupCount(list);
    return from < warm ? { min: 0, max: warm - 1 } : { min: warm, max: rows.length - 1 };
  }

  /** Le trait bleu ne s'affiche qu'aux places permises. */
  sortPredicate = (index: number, drag: CdkDrag): boolean => {
    const from = this.rowOf(drag.data);
    if (from < 0) return false;
    const { min, max } = this.allowedRows(from);
    return index >= min && index <= max;
  };

  onDropExercise(event: CdkDragDrop<Exercise[]>) {
    const list = this.dayExercises;
    const rows = this.sortRows;
    const mode = this.sortMode;
    const from = event.previousIndex;
    const to = event.currentIndex;
    if (this.dayReadOnly || !mode || !list.length || !rows[from] || !rows[to]) {
      this.endSort();
      return;
    }

    const before = [...list];
    const refused = this.refusedText(event, from);
    const { min, max } = this.allowedRows(from);
    let moved = false;
    if (from !== to && to >= min && to <= max) {
      let next: Exercise[];
      if (mode === 'units') {
        const units = rows.map((r) => (r.kind === 'head' ? groupMembers(list, r.i) : [list[r.i]]));
        moveItemInArray(units, from, to);
        next = units.flat();
      } else {
        next = [...list];
        moveItemInArray(next, rows[from].i, rows[to].i);
      }
      // Dernière vérification : même liste, aucun groupe coupé.
      const ok = next.length === list.length && next.every((ex) => list.includes(ex))
        && (mode === 'units' || canMoveExercise(list, rows[from].i, rows[to].i));
      if (ok) {
        list.splice(0, list.length, ...next);
        moved = true;
      }
    }

    const movedEx = before[rows[from].i];
    const movedGroup = rows[from].kind === 'head';
    this.endSort();
    if (refused) this.showMoveToast(refused, moved ? before : null);
    else if (moved) this.showMoveToast(this.translate.instant('DRAG_MOVED'), before);
    if (moved) {
      this.dismissDragTip();
      this.scrollToExercise(movedEx, movedGroup);
    }
  }

  /** Lâché hors des places permises : on dit pourquoi au lieu de ne rien faire en silence. */
  private refusedText(event: CdkDragDrop<Exercise[]>, from: number): string | null {
    const host = event.container.element.nativeElement as HTMLElement;
    const items = Array.from(host.querySelectorAll(':scope > .cdk-drag')) as HTMLElement[];
    const { min, max } = this.allowedRows(from);
    if (items.length !== this.sortRows.length || !items[min] || !items[max]) return null;
    const top = items[min].getBoundingClientRect().top;
    const bottom = items[max].getBoundingClientRect().bottom;
    const y = event.dropPoint?.y;
    if (y == null || (y >= top - 12 && y <= bottom + 12)) return null;
    const list = this.dayExercises;
    if (this.sortMode === 'members') {
      const circuit = groupTypeOf(list[this.sortRows[from].i]) === 'CIRCUIT';
      return this.translate.instant(circuit ? 'DRAG_REFUSED_CIRCUIT' : 'DRAG_REFUSED_SUPERSET');
    }
    return this.translate.instant(from < warmupCount(list) ? 'DRAG_REFUSED_WARMUP_STAY' : 'DRAG_REFUSED_WARMUP');
  }

  /** Après le déplacement, la liste se déplie : on garde l'élément déplacé à l'écran. */
  private scrollToExercise(ex: Exercise | undefined, group: boolean) {
    if (!ex?.id) return;
    setTimeout(() => {
      const selector = group && ex.supersetGroupId ? `[data-grp-head="${ex.supersetGroupId}"]` : `[data-exid="${ex.id}"]`;
      (document.querySelector(selector) as HTMLElement | null)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, 50);
  }

  /** Une ligne d'un groupe replié : « Circuit · 4 exercices ». */
  groupSummary(i: number): string {
    const list = this.dayExercises;
    const type = this.translate.instant(groupTypeOf(list[i]) === 'CIRCUIT' ? 'WKGRP_CIRCUIT' : 'WKGRP_SUPERSET');
    return this.translate.instant('WKGRP_SUMMARY', { type, n: groupMembers(list, i).length });
  }

  // ---------- « Déplacé · Annuler » (5 s) ----------

  moveToast: { text: string; undo: boolean } | null = null;
  private undoOrder: { list: Exercise[]; order: Exercise[] } | null = null;
  private moveToastTimer: ReturnType<typeof setTimeout> | null = null;

  private showMoveToast(text: string, before: Exercise[] | null) {
    this.undoOrder = before ? { list: this.dayExercises, order: before } : null;
    this.moveToast = { text, undo: !!before };
    if (this.moveToastTimer) clearTimeout(this.moveToastTimer);
    this.moveToastTimer = setTimeout(() => {
      this.moveToast = null;
      this.undoOrder = null;
    }, 5000);
  }

  undoMove() {
    const undo = this.undoOrder;
    if (undo && undo.list === this.dayExercises) {
      undo.list.splice(0, undo.list.length, ...undo.order);
      // « Annuler » retire aussi un exercice glissé depuis la bibliothèque : les totaux suivent.
      const session = this.selectedWorkoutSession;
      if (session) this.facade.recomputeSession(session);
    }
    this.undoOrder = null;
    this.moveToast = null;
    if (this.moveToastTimer) clearTimeout(this.moveToastTimer);
  }

  // ---------- Menu « ⋮ » du groupe : Monter / Descendre (pour qui préfère ne pas glisser) ----------

  groupMenuAt: number | null = null;

  toggleGroupMenu(i: number, ev: Event) {
    ev.stopPropagation();
    this.dayMenuOpen = false;
    this.groupMenuAt = this.groupMenuAt === i ? null : i;
  }

  moveGroupBy(i: number, direction: -1 | 1) {
    this.groupMenuAt = null;
    if (this.dayReadOnly || !this.facade.canMoveGroupAt(i, direction)) return;
    const list = this.dayExercises;
    const before = [...list];
    const ex = list[i];
    this.facade.moveGroupAt(i, direction);
    this.showMoveToast(this.translate.instant('DRAG_MOVED'), before);
    this.scrollToExercise(ex, true);
  }

  // ---------- Astuce affichée une seule fois ----------

  private dragTipDismissed = (() => {
    try {
      return localStorage.getItem('yc.tip.dragGroups') === '1';
    } catch {
      return false;
    }
  })();

  get showDragTip(): boolean {
    return !this.dayReadOnly && !this.dragTipDismissed && this.dayExercises.length >= 2;
  }

  dismissDragTip() {
    if (this.dragTipDismissed) return;
    this.dragTipDismissed = true;
    try {
      localStorage.setItem('yc.tip.dragGroups', '1');
    } catch {
      /* navigation privée : l'astuce reviendra, ce n'est pas grave */
    }
  }

  // ---------- Glisser un exercice de la bibliothèque dans la séance ----------
  // Glisser fait maison (souris seulement), à part du tri ☰ (CDK) : une carte nette suit la souris,
  // une place en pointillés s'ouvre dans la séance, la carte s'y pose en douceur.
  // Actif quand la bibliothèque est une colonne à côté de la séance (≥ 768 px). Sur téléphone, le « + » reste le seul moyen.
  // Les mouvements de souris tournent hors d'Angular : on ne relance l'affichage que quand la place change.

  private readonly libDragMedia = (() => {
    try {
      return window.matchMedia('(min-width: 768px) and (hover: hover) and (pointer: fine)');
    } catch {
      return null;
    }
  })();

  private readonly reducedMotion = (() => {
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      return false;
    }
  })();

  /** Exercice de la bibliothèque en cours de glisser. */
  libDrag: Exercise | null = null;
  /** Place où il tomberait (la place en pointillés), null quand la souris est hors de la séance. */
  libDropIndex: number | null = null;
  /** La carte qui suit la souris. */
  libGhost: { name: string; sub: string; thumb: string | null } | null = null;
  /** L'exercice qui vient d'arriver : il clignote une fois. */
  justAddedId: string | null = null;

  @ViewChild('libGhostEl') private libGhostEl?: ElementRef<HTMLElement>;

  private libPress: { ex: Exercise; x: number; y: number; source: HTMLElement; offX: number; offY: number } | null = null;
  private libPointer = { x: 0, y: 0 };
  private libFrame = 0;
  private libLanding = false;
  private libScroller: HTMLElement | null = null;
  private justAddedTimer: ReturnType<typeof setTimeout> | null = null;

  /** Pour un ajout simple seulement : en mode « ajouter au groupe / à l'échauffement », le « + » suffit. */
  get canDragFromLibrary(): boolean {
    return !this.dayReadOnly && !this.facade.addTargetGroup && !this.facade.addTargetWarmup && !this.facade.replaceTarget && !!this.libDragMedia?.matches;
  }

  /** Appui sur une ligne de la bibliothèque : le glisser commence après 5 px de mouvement (un clic reste un clic). */
  onLibPointerDown(ex: Exercise, ev: PointerEvent) {
    if (!this.canDragFromLibrary || ev.pointerType !== 'mouse' || ev.button !== 0 || this.libLanding) return;
    if ((ev.target as HTMLElement).closest('button, a, input, select, textarea')) return;
    ev.preventDefault(); // pas de sélection de texte pendant le geste
    const source = ev.currentTarget as HTMLElement;
    const r = source.getBoundingClientRect();
    this.libPress = {
      ex, x: ev.clientX, y: ev.clientY, source,
      offX: Math.min(ev.clientX - r.left, 260), offY: Math.min(ev.clientY - r.top, 40),
    };
    this.zone.runOutsideAngular(() => {
      document.addEventListener('pointermove', this.onLibPointerMove);
      document.addEventListener('pointerup', this.onLibPointerUp);
      document.addEventListener('pointercancel', this.onLibCancel);
      document.addEventListener('keydown', this.onLibKey);
    });
  }

  private onLibPointerMove = (ev: PointerEvent) => {
    const press = this.libPress;
    if (!press) return;
    this.libPointer = { x: ev.clientX, y: ev.clientY };
    if (!this.libDrag) {
      if (Math.hypot(ev.clientX - press.x, ev.clientY - press.y) < 5) return;
      this.startLibDrag(press);
    }
    if (!this.libFrame) this.libFrame = requestAnimationFrame(this.libTick);
  };

  private startLibDrag(press: NonNullable<CreateWorkoutComponent['libPress']>) {
    const ex = press.ex;
    this.zone.run(() => {
      this.libDrag = ex;
      this.libDropIndex = null;
      this.libGhost = {
        name: ex.name || '',
        sub: ex.type || 'Exercise',
        thumb: this.getExerciseThumbnail(ex) || null,
      };
    });
    this.libScroller = this.findScroller(this.host.nativeElement.querySelector('.wkex') as HTMLElement | null);
    document.body.classList.add('yc-lib-dragging');
    this.placeGhost();
  }

  /** Une image par écran : la carte suit, la page défile près des bords, la place se met à jour. */
  private libTick = () => {
    this.libFrame = 0;
    if (!this.libDrag || this.libLanding) return;
    this.placeGhost();
    const scrolled = this.autoScroll();
    const zone = this.host.nativeElement.querySelector('.wkex') as HTMLElement | null;
    let index: number | null = null;
    if (zone) {
      const r = zone.getBoundingClientRect();
      const { x, y } = this.libPointer;
      if (x >= r.left - 24 && x <= r.right + 24 && y >= r.top - 24 && y <= r.bottom + 24) {
        index = this.libDropSpot(zone, y);
      }
    }
    if (index !== this.libDropIndex) this.zone.run(() => (this.libDropIndex = index));
    if (scrolled) this.libFrame = requestAnimationFrame(this.libTick);
  };

  private placeGhost() {
    const el = this.libGhostEl?.nativeElement;
    const press = this.libPress;
    if (!el || !press) return;
    el.style.transform = `translate3d(${this.libPointer.x - press.offX}px, ${this.libPointer.y - press.offY}px, 0)`;
  }

  /** Près du haut ou du bas de la zone qui défile, la page défile toute seule. */
  private autoScroll(): boolean {
    const box = this.libScroller;
    const top = box ? box.getBoundingClientRect().top : 0;
    const bottom = box ? box.getBoundingClientRect().bottom : window.innerHeight;
    const y = this.libPointer.y;
    const edge = 70;
    let speed = 0;
    if (y < top + edge) speed = -Math.ceil(((top + edge - y) / edge) * 14);
    else if (y > bottom - edge) speed = Math.ceil(((y - (bottom - edge)) / edge) * 14);
    if (!speed) return false;
    if (box) {
      const before = box.scrollTop;
      box.scrollTop += speed;
      return box.scrollTop !== before;
    }
    const before = window.scrollY;
    window.scrollBy(0, speed);
    return window.scrollY !== before;
  }

  private findScroller(from: HTMLElement | null): HTMLElement | null {
    for (let el = from?.parentElement; el && el !== document.body; el = el.parentElement) {
      const oy = getComputedStyle(el).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 1) return el;
    }
    return null;
  }

  private onLibPointerUp = () => {
    if (!this.libDrag) {
      this.clearLibDrag(); // simple clic : rien ne bouge
      return;
    }
    if (this.libDropIndex === null) this.flyBack();
    else this.land();
  };

  private onLibCancel = () => (this.libDrag ? this.flyBack() : this.clearLibDrag());

  private onLibKey = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape' && this.libDrag) this.flyBack();
  };

  /** Lâché dans la séance : la carte se pose dans la place en pointillés, puis l'exercice y est ajouté. */
  private land() {
    const ex = this.libDrag;
    const index = this.libDropIndex;
    if (!ex || index === null) return;
    this.libLanding = true;
    const slot = this.host.nativeElement.querySelector('.wklib-slot') as HTMLElement | null;
    const el = this.libGhostEl?.nativeElement;
    const finish = () => this.zone.run(() => {
      const before = [...this.dayExercises];
      this.clearLibDrag();
      const added = this.facade.insertExerciseAt(ex, index);
      if (!added) return;
      this.showMoveToast(this.translate.instant('LIB_DROP_ADDED', { name: added.name }), before);
      this.flashAdded(added);
    });
    if (!slot || !el || this.reducedMotion) {
      finish();
      return;
    }
    const r = slot.getBoundingClientRect();
    el.classList.add('is-landing');
    el.style.transform = `translate3d(${r.left + 12}px, ${r.top + 8}px, 0)`;
    setTimeout(finish, 200);
  }

  /** Lâché ailleurs (ou Échap) : la carte revient à sa ligne et disparaît. */
  private flyBack() {
    const press = this.libPress;
    const el = this.libGhostEl?.nativeElement;
    this.libLanding = true;
    if (this.libDropIndex !== null) this.zone.run(() => (this.libDropIndex = null));
    if (!press || !el || this.reducedMotion || !press.source.isConnected) {
      this.zone.run(() => this.clearLibDrag());
      return;
    }
    const r = press.source.getBoundingClientRect();
    el.classList.add('is-returning');
    el.style.transform = `translate3d(${r.left}px, ${r.top}px, 0)`;
    setTimeout(() => this.zone.run(() => this.clearLibDrag()), 220);
  }

  private clearLibDrag() {
    document.removeEventListener('pointermove', this.onLibPointerMove);
    document.removeEventListener('pointerup', this.onLibPointerUp);
    document.removeEventListener('pointercancel', this.onLibCancel);
    document.removeEventListener('keydown', this.onLibKey);
    if (this.libFrame) cancelAnimationFrame(this.libFrame);
    this.libFrame = 0;
    document.body.classList.remove('yc-lib-dragging');
    this.libPress = null;
    this.libDrag = null;
    this.libDropIndex = null;
    this.libGhost = null;
    this.libLanding = false;
    this.libScroller = null;
  }

  /** Le nouvel exercice s'éclaire une seconde, à l'écran. */
  private flashAdded(ex: Exercise) {
    this.justAddedId = ex.id ?? null;
    if (this.justAddedTimer) clearTimeout(this.justAddedTimer);
    this.justAddedTimer = setTimeout(() => (this.justAddedId = null), 1400);
    this.scrollToExercise(ex, false);
  }

  /**
   * La place la plus proche du pointeur : entre deux exercices seuls ou groupes entiers,
   * jamais dans un superset / circuit, jamais au-dessus de l'échauffement.
   * La place en pointillés déjà ouverte pousse la suite vers le bas : on mesure comme si elle n'était pas là,
   * sinon la place sauterait d'un cran à chaque image.
   */
  private libDropSpot(host: HTMLElement, y: number): number {
    const list = this.dayExercises;
    const slot = host.querySelector('.wklib-slot') as HTMLElement | null;
    const open = slot ? this.libDropIndex : null;
    const slotSpace = slot ? slot.offsetHeight + (parseFloat(getComputedStyle(slot).marginTop) || 0) : 0;
    const shift = (start: number, v: number) => (open !== null && start >= open ? v - slotSpace : v);
    const find = (selector: string) => host.querySelector(selector) as HTMLElement | null;
    const cardOf = (ex: Exercise) => find(`[data-exid="${CSS.escape(String(ex.id))}"]`);
    const headOf = (ex: Exercise) => (ex.supersetGroupId ? find(`[data-grp-head="${CSS.escape(String(ex.supersetGroupId))}"]`) : null);

    // Chaque bloc (exercice seul ou groupe entier, avec son pied « Ajouter au circuit ») : son haut et son bas à l'écran.
    const units: { start: number; top: number; bottom: number }[] = [];
    for (let i = 0; i < list.length; ) {
      const end = list[i].supersetGroupId ? groupMembers(list, i).length + i - 1 : i;
      const top = (headOf(list[i]) ?? cardOf(list[i]))?.getBoundingClientRect().top;
      let lastEl = cardOf(list[end]);
      const foot = lastEl?.nextElementSibling as HTMLElement | null;
      if (foot?.classList.contains('wkgrp-foot')) lastEl = foot;
      const bottom = lastEl?.getBoundingClientRect().bottom;
      if (top != null && bottom != null) units.push({ start: i, top: shift(i, top), bottom: shift(i, bottom) });
      i = end + 1;
    }

    const warm = warmupCount(list);
    const spots: { index: number; y: number }[] = [];
    units.forEach((u, k) => {
      if (u.start < warm) return;
      const prev = units[k - 1];
      spots.push({ index: u.start, y: prev ? (prev.bottom + u.top) / 2 : u.top });
    });
    const last = units[units.length - 1];
    spots.push({ index: list.length, y: last ? last.bottom + 24 : y });

    let best = spots[0];
    for (const s of spots) if (Math.abs(s.y - y) < Math.abs(best.y - y)) best = s;
    return best.index;
  }

  handleAddSet(exId: string) {
    this.facade.handleAddSet?.(exId);
  }

  handleRemoveSet(exId: string, si: number) {
    this.facade.handleRemoveSet?.(exId, si);
  }

  handleExerciseDescriptionChange(exId: string, v: string) {
    this.facade.handleExerciseDescriptionChange?.(exId, v);
  }

  setEditingExerciseDescription(exId: string | null) {
    this.facade.editingExerciseDescription = exId;
  }

  handleSetChange(exId: string, si: number, field: string, value: string) {
    this.facade.handleSetChange?.(exId, si, field, value);
  }

  preventInvalidNumericKey(event: KeyboardEvent, allowDecimal = false): void {
    if (['e', 'E', '+', '-'].includes(event.key)
      || (!allowDecimal && ['.', ','].includes(event.key))) {
      event.preventDefault();
    }
  }

  openSetTypeKey: string | null = null;

  toggleSetTypeMenu(exerciseId: string, setIndex: number, event?: MouseEvent) {
    event?.stopPropagation();
    const key = `${exerciseId}-${setIndex}`;
    this.openSetTypeKey = this.openSetTypeKey === key ? null : key;
  }

  isSetTypeMenuOpen(exerciseId: string, setIndex: number): boolean {
    return this.openSetTypeKey === `${exerciseId}-${setIndex}`;
  }

  selectSetType(exerciseId: string, setIndex: number, type: 'REGULAR' | 'WARM_UP' | 'DROP_SET' | 'FAILURE') {
    this.facade.handleSetChange(exerciseId, setIndex, 'type', type);
    this.openSetTypeKey = null;
  }

  @HostListener('document:click')
  onDocumentClick() {
    this.openSetTypeKey = null;
    this.dayMenuOpen = false;
    this.groupMenuAt = null;
  }

  // ---------- Pistes 5 à 7 : résumé de séance, « Tout replier », nom de séance dans le titre ----------

  /** Exercices repliés (une ligne chacun), par id. */
  private collapsedIds = new Set<string>();

  isCollapsed(ex: { id?: string }): boolean {
    // Pendant un glisser, toute la liste est en lignes.
    if (this.sortMode) return true;
    return !!ex?.id && this.collapsedIds.has(ex.id);
  }

  toggleCollapse(ex: { id?: string }) {
    if (!ex?.id) return;
    if (this.collapsedIds.has(ex.id)) this.collapsedIds.delete(ex.id);
    else {
      this.collapsedIds.add(ex.id);
      if (this.activeVideoExerciseId === ex.id) this.stopExerciseVideo();
    }
  }

  // ---------- « À corriger » : la case exacte encadrée en rouge, son message dessous ; le badge du jour y mène ----------

  /** What is wrong in this field of the exercise (one set, or the first set with that problem); '' when nothing. */
  fieldError(exercise: Exercise | null | undefined, field: SetField, si?: number): string {
    if (!exercise || this.dayReadOnly) return '';
    const sets = exercise.sets || [];
    const kind = setKind(exercise);
    const from = si ?? 0;
    const to = si ?? sets.length - 1;
    for (let i = from; i <= to; i++) {
      if (workoutSetProblems(sets[i], kind)[field]) return this.fieldMessage(exercise, sets[i], field);
    }
    return '';
  }

  private fieldMessage(exercise: Exercise, set: ExerciseSet | undefined, field: SetField): string {
    // 2026-12-23: the server's maximums (1 000 kg, 1 000 reps, 24 h), said on the box before the save.
    if (field === 'weight') {
      return this.translate.instant(Number(set?.weight) > MAX_WEIGHT ? 'FIX_FIELD_WEIGHT_MAX' : 'FIX_FIELD_WEIGHT', { max: MAX_WEIGHT });
    }
    if (field === 'rest') return this.translate.instant('FIX_FIELD_REST');
    const kind = setKind(exercise);
    if (setValueTooHigh(set, kind)) {
      return this.translate.instant(kind === 'CARDIO' || kind === 'TIME' ? 'FIX_FIELD_DURATION_MAX' : 'FIX_FIELD_REPS_MAX', { max: MAX_REPS });
    }
    // Cardio in a superset or a circuit: its field counts reps or seconds, the rule wants seconds (« Secondes »).
    if (kind === 'CARDIO' && exercise.supersetGroupId) return this.translate.instant('FIX_FIELD_CARDIO_GROUP');
    const raw = kind === 'TIME' ? set?.durationSec : kind === 'CARDIO' ? set?.duration : set?.reps;
    return this.translate.instant(raw === null || raw === undefined || (raw as unknown) === '' ? 'FIX_FIELD_REQUIRED' : 'FIX_FIELD_ABOVE_ZERO');
  }

  private fieldLabel(exercise: Exercise, field: SetField): string {
    if (field === 'weight') return this.translate.instant('WEIGHT_WITH_UNIT', { unit: this.facade.getWeightUnitLabel() });
    if (field === 'rest') return this.translate.instant('REST_SECONDS');
    const kind = setKind(exercise);
    return this.translate.instant(kind === 'CARDIO' ? 'WKSET_MINUTES' : kind === 'TIME' ? 'WKGRP_SECONDS' : 'WKGRP_REPS');
  }

  /** The fields to fix in the open day, in the order of the page (none when the day is not « À corriger »). */
  dayFixes(): DayFix[] {
    const day = this.selectedDay;
    if (!day || this.dayReadOnly || workoutDayStatus(day) !== 'INVALID') return [];
    const t = (key: string, params?: object) => this.translate.instant(key, params);
    const fixes: DayFix[] = [];
    // The open workout first, then the day's other workouts (each fix opens its workout).
    const open = this.selectedWorkoutSession;
    const sessions = this.daySessions;
    const ordered = open ? [open, ...sessions.filter((item) => item !== open)] : sessions;
    for (const session of ordered) {
      const before = fixes.length;
      const exercises: Exercise[] = session?.exercises || [];
      for (const exercise of exercises) {
        const id = exercise?.id ?? null;
        const name = exercise?.name?.trim() || '';
        if (!name) {
          fixes.push({ exerciseId: id, exercise: '', where: '', message: t('FIX_DAY_EXERCISE_NAME'), field: null });
          continue;
        }
        const sets = exercise.sets || [];
        if (!sets.length) {
          fixes.push({ exerciseId: id, exercise: name, where: '', message: t('FIX_DAY_NO_SET'), field: null });
          continue;
        }
        if (sets.length > MAX_SETS) {
          fixes.push({ exerciseId: id, exercise: name, where: '', message: t('FIX_DAY_TOO_MANY_SETS', { max: MAX_SETS }), field: null });
        }
        const kind = setKind(exercise);
        for (const field of ['value', 'weight', 'rest'] as SetField[]) {
          const bad = sets.map((set, i) => (workoutSetProblems(set, kind)[field] ? i + 1 : 0)).filter((n) => n > 0);
          if (!bad.length) continue;
          const which = bad.length === sets.length ? '' : t(bad.length === 1 ? 'FIX_DAY_SET' : 'FIX_DAY_SETS', { set: bad[0], sets: bad.join(', ') });
          fixes.push({
            exerciseId: id,
            exercise: name,
            where: [which, this.fieldLabel(exercise, field)].filter(Boolean).join(' · '),
            message: this.fieldMessage(exercise, sets[bad[0] - 1], field),
            field,
          });
        }
      }
      // Several workouts: each fix says which one (« Cardio › Course · Minutes »).
      const label = sessions.length > 1 ? this.sessionTabLabel(session, sessions.indexOf(session)) : '';
      for (const fix of fixes.slice(before)) {
        fix.session = session;
        if (label) fix.exercise = [label, fix.exercise].filter(Boolean).join(' › ');
      }
    }
    // The rule also reads the day's other workouts (older programs): said, even if they are not shown here.
    if (!fixes.length) fixes.push({ exerciseId: null, exercise: '', where: '', message: t('FIX_DAY_OTHER'), field: null });
    return fixes;
  }

  /** « À corriger » on hover: each field to fix, one per line (« CARDIO · Minutes : Plus que 0 »). */
  fixesTitle(): string {
    const colon = this.ht(': ', ' : ');
    return [this.translate.instant('FIX_DAY_GO'), ...this.dayFixes()
      .map((fix) => [fix.exercise, fix.where].filter(Boolean).join(' · ') + (fix.exercise || fix.where ? colon : '') + fix.message)]
      .join('\n');
  }

  /** « À corriger »: unfolds the exercise, scrolls to the field and puts the cursor in it (the first one left). */
  goToFix(fix?: DayFix | null): void {
    const target = fix ?? this.dayFixes()[0];
    if (!target) return;
    if (target.session) this.selectSession(target.session);
    const exercise = target.exerciseId ? this.selectedWorkoutSession?.exercises?.find((ex) => ex.id === target.exerciseId) : null;
    if (exercise && this.isCollapsed(exercise)) this.toggleCollapse(exercise);
    // Once the unfolded exercise is on the page.
    setTimeout(() => {
      const root = this.host.nativeElement;
      let element: HTMLElement | null = null;
      if (target.field === 'name') {
        element = root.querySelector<HTMLElement>('.wk-day-editor__nameinput');
      } else if (target.exerciseId) {
        const card = root.querySelector<HTMLElement>(`.wkex-card[data-exid="${CSS.escape(target.exerciseId)}"]`);
        element = card?.querySelector<HTMLElement>(`.is-invalid[data-fix="${target.field}"]`)
          ?? card?.querySelector<HTMLElement>('.is-invalid') ?? card ?? null;
      }
      if (!element) return;
      element.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (element instanceof HTMLInputElement || element instanceof HTMLSelectElement) element.focus({ preventScroll: true });
    });
  }

  allCollapsed(): boolean {
    const list = this.selectedWorkoutSession?.exercises || [];
    return list.length > 0 && list.every((ex) => this.isCollapsed(ex));
  }

  toggleCollapseAll() {
    const list = this.selectedWorkoutSession?.exercises || [];
    if (this.allCollapsed()) list.forEach((ex) => ex.id && this.collapsedIds.delete(ex.id));
    else {
      list.forEach((ex) => ex.id && this.collapsedIds.add(ex.id));
      this.stopExerciseVideo();
    }
  }

  /** « 3 × 12 · 60 kg · repos 90 s » (des écarts : « 3 × 8–12 »). */
  exerciseLine(ex: Exercise): string {
    const sets = ex.sets || [];
    if (!sets.length) return this.ht('No set', 'Aucune série');
    const range = (values: (number | null | undefined)[]) => {
      const nums = values.map((v) => Number(v)).filter((v) => Number.isFinite(v) && v > 0);
      if (!nums.length) return '';
      const min = Math.min(...nums), max = Math.max(...nums);
      return min === max ? `${min}` : `${min}–${max}`;
    };
    const cardio = ex.type === 'CARDIO';
    const timed = this.facade.measureOf(ex) === 'TIME';
    const value = range(sets.map((st) => this.facade.singleValue(ex, st)));
    const unit = cardio ? ' min' : timed ? ' s' : '';
    const parts = [`${sets.length} × ${value || '—'}${value ? unit : ''}`];
    const weight = range(sets.map((st) => st.weight));
    if (weight && !cardio && this.facade.shouldShowWeightField()) parts.push(`${weight} ${this.facade.getWeightUnitLabel()}`);
    if (!ex.supersetGroupId) {
      const rest = range(sets.map((st) => this.facade.restSeconds(st)));
      if (rest) parts.push(`${this.ht('rest', 'repos')} ${rest} s`);
    }
    return parts.join(' · ');
  }

  /** « Force », « Cardio »… (the raw type when it has no label). */
  exerciseTypeLabel(type: string | null | undefined): string {
    if (!type) return '';
    const key = `EXERCISE_TYPE_${type}`;
    const label = this.translate.instant(key);
    return label === key ? type : label;
  }

  /** « 6 exercices · 18 séries · ~50 min » : durée = travail (≈ 3 s par rep, temps, minutes de cardio) + repos. */
  sessionSummaryText(): string | null {
    return this.summaryOf(this.selectedWorkoutSession?.exercises || []);
  }

  /** Le même résumé pour une liste d'exercices (le jour choisi, ou une case du calendrier). */
  private summaryOf(list: Exercise[]): string | null {
    if (!list.length) return null;
    let sets = 0;
    let seconds = 0;
    for (const ex of list) {
      for (const st of ex.sets || []) {
        sets++;
        const v = Number(this.facade.singleValue(ex, st)) || 0;
        seconds += ex.type === 'CARDIO' ? v * 60 : this.facade.measureOf(ex) === 'TIME' ? v : (v || 10) * 3;
        seconds += this.facade.restSeconds(st);
      }
    }
    const minutes = Math.max(5, Math.round(seconds / 60 / 5) * 5);
    return this.ht(
      `${list.length} exercise${list.length > 1 ? 's' : ''} · ${sets} set${sets > 1 ? 's' : ''} · ~${minutes} min`,
      `${list.length} exercice${list.length > 1 ? 's' : ''} · ${sets} série${sets > 1 ? 's' : ''} · ~${minutes} min`,
    );
  }

  /** Le champ du nom prend la largeur de son texte (le titre reste sur une ligne). */
  nameFieldSize(name: string | null | undefined): number {
    const text = (name || '').trim() || this.translate.instant('WORKOUT_NAME');
    return Math.min(Math.max(text.length, 6), 40);
  }

  /** ⧉ d'une semaine (colonne de gauche) : elle devient la semaine choisie, puis la fenêtre « Dupliquer la semaine » s'ouvre. */
  duplicateWeek(week: { days: WorkoutDay[] }, ev?: Event, repeat = false) {
    ev?.stopPropagation();
    const days = week?.days || [];
    if (!days.length) return;
    if (!days.includes(this.selectedDay as WorkoutDay)) {
      const first = days.find((d) => !['EMPTY', 'GAP'].includes(this.dayRailState(d))) || days[0];
      this.selectDay(first);
    }
    this.copy.openWeek(repeat);
  }

  // ---------- Mode Calendrier (shared/program-calendar) : une ligne par semaine, une colonne par jour ----------
  // Le calendrier sert à voir et ranger le programme ; un clic sur un jour ouvre sa fenêtre (l'éditeur du jour).

  private static readonly COMPACT_KEY = 'yc.workoutEditor.calendarCompact';

  /** Ouvert par-dessus la fiche du client (outlet « day », day-outlet.ts) : seulement la fenêtre du jour. */
  readonly embedded = inDayOutlet(this.route);
  /** À l'ouverture : le choix du coach dans Paramètres › Préférences ; le bouton Liste | Calendrier vaut pour cette visite. */
  viewMode: 'list' | 'calendar' = startingEditorView(this.route, this.historySettings);
  calendarDetailed = CALENDAR_PREFS.detailed(CreateWorkoutComponent.COMPACT_KEY);
  @ViewChild(ProgramCalendarComponent) private calendar?: ProgramCalendarComponent<WorkoutDay>;
  private calendarCache: CalendarWeek<WorkoutDay>[] | null = null;

  /** La fenêtre du jour (shared/program-calendar/day-window.ts). */
  readonly win = new CalendarDayWindow<WorkoutDay>({
    days: () => this.days,
    selected: () => this.selectedDay ?? null,
    select: (day) => this.selectDay(day),
    content: () => this.content(),
    restore: (days) => this.restoreDays(days),
    save: () => this.savePlan(),
    saving: () => this.savingDraft,
    unsaved: () => this.hasUnsavedChanges(),
    readOnly: () => this.readOnly,
    subWindowOpen: () => this.subWindowOpen(),
    closeSubPanels: () => { if (this.showExerciseSelector) this.closeExerciseSelector(); this.dayMenuOpen = false; },
    goBack: () => this.goBack(),
    toList: () => this.showDayInList(),
    t: (key, params) => this.translate.instant(key, params),
    dateLabel: (day) => (this.isClientMode ? this.getRailDateLabel(day) : ''),
    scrollTop: () => setTimeout(() => this.host.nativeElement.querySelector('.np-card--day')?.scrollTo({ top: 0 })),
  });

  setViewMode(mode: 'list' | 'calendar'): void {
    if (this.viewMode === mode) return;
    this.viewMode = mode;
    if (this.showExerciseSelector) this.closeExerciseSelector();
    this.win.reset();
    this.dayMenuOpen = false;
    this.mobileStructureOpen = false;
  }

  setCalendarDetailed(on: boolean): void {
    this.calendarDetailed = on;
    CALENDAR_PREFS.setDetailed(CreateWorkoutComponent.COMPACT_KEY, on);
  }

  /** Le mode Liste sur le jour choisi (« Tout le programme », programme en lecture seule). */
  private showDayInList(): void {
    const day = this.selectedDay;
    if (this.embedded) {
      // Par-dessus la fiche : la page complète de l'éditeur, en mode Liste sur ce jour (`?view=list`).
      openFullEditor(this.router, this.route, this.days.indexOf(day as WorkoutDay) + 1);
      return;
    }
    this.setViewMode('list');
    if (day) this.selectDay(day);
    setTimeout(() => {
      window.scrollTo({ top: 0 });
      this.host.nativeElement.querySelector('.np-day.is-active')?.scrollIntoView({ block: 'nearest' });
    });
  }

  get calendarColumns(): string[] {
    return calendarColumns({ days: this.days, client: this.isClientMode, locale: this.dateLocale(), iso: (d: WorkoutDay) => isoOf(d.date), t: (k, p) => this.translate.instant(k, p) });
  }

  get calendarTodayColumn(): number {
    return todayColumn(this.calendarWeeks);
  }

  /** Les semaines du calendrier, calculées une fois par détection de changements. */
  get calendarWeeks(): CalendarWeek<WorkoutDay>[] {
    return this.calendarCache ??= buildCalendarWeeks<WorkoutDay>({
      kind: 'WORKOUT',
      days: this.days,
      client: this.isClientMode,
      readOnly: this.readOnly,
      detailed: this.calendarDetailed,
      today: todayIso(),
      locale: this.dateLocale(),
      state: (day) => this.dayRailState(day),
      started: (day) => workoutDayActive(day),
      status: (day) => String((day as { status?: string }).status || ''),
      iso: (day) => isoOf(day.date),
      title: (day) => (day.workoutSessions || []).map((session) => session?.name?.trim()).filter(Boolean).join(' + ') || this.ht('Workout', 'Séance'),
      meta: (day) => this.summaryOf((day.workoutSessions || []).flatMap((session) => session?.exercises || [])) || '',
      lines: (day) => this.calendarLines(day),
      t: (key, params) => this.translate.instant(key, params),
      ht: (en, fr) => this.ht(en, fr),
    });
  }

  private calendarLines(day: WorkoutDay): CalendarLine[] {
    const exercises = (day.workoutSessions || []).flatMap((session) => session?.exercises || []);
    return exerciseLines(day).map((line, i) => ({
      label: line.label,
      name: line.name,
      detail: exercises[i] ? this.exerciseLine(exercises[i]) : '',
      link: line.link,
      groupKind: line.groupKind,
    }));
  }

  /** « Abandonner les changements » : les jours comme à l'ouverture de la fenêtre. */
  private restoreDays(restored: WorkoutDay[]): void {
    // La copie JSON sépare la séance de sa liste : on les relie (comme « Annuler » de la copie de jours).
    restored.forEach((day) => (day.session = day.workoutSessions?.[0] ?? null));
    const index = Math.max(0, this.days.indexOf(this.selectedDay as WorkoutDay));
    this.days.splice(0, this.days.length, ...restored);
    this.durationWeeks = weeksOfDays(this.days.length || 7);
    this.facade.syncPlanDays();
    const day = this.days[Math.min(index, this.days.length - 1)];
    if (day) this.facade.selectDay(day);
    this.refreshDates();
  }

  /** Une petite fenêtre est ouverte par-dessus la fenêtre du jour (copier, historique, confirmation…). */
  private subWindowOpen(): boolean {
    return !!this.copy.modal || !!this.historyExercise || !!this.infoExercise || this.planEditOpen
      || !!this.emptyDaysPrompt || this.pendingDurationWeeks !== null
      || !!document.querySelector('.cd-backdrop, .wkex-history, .exinfo, .np-planedit');
  }

  /** Menu ⋮ d'une case : les mêmes actions que le menu du jour, sans ouvrir le jour. */
  onCalendarDayAction(event: { type: CalendarDayAction; day: WorkoutDay }): void {
    this.selectDay(event.day);
    if (event.type === 'copy') this.copy.openDay();
    else if (event.type === 'rest') this.toggleRestDay();
    else this.clearDay(true);
  }

  /** `repeat`: « Répéter sur les semaines suivantes » (the same window, every week after this one chosen). */
  onCalendarDuplicateWeek(week: CalendarWeek<WorkoutDay>, repeat = false): void {
    this.duplicateWeek({ days: week.days }, undefined, repeat);
  }

  // ---------- Semaines entières : jamais de semaine à moitié ----------

  get weekCount(): number {
    return Math.ceil((this.days.length || 0) / 7);
  }

  /** « Ajouter une semaine » : 7 jours vides d'un coup et la durée suit (une semaine incomplète est d'abord complétée). */
  addWeek(): void {
    if (this.readOnly) return;
    const before = this.days.length;
    const weeks = before % 7 ? this.weekCount : this.weekCount + 1;
    if (weeks > this.maxWeeks) return;
    this.applyDurationWeeks(weeks);
    const first = this.days[before];
    if (!first) return;
    this.selectDay(first);
    if (this.viewMode === 'calendar') this.calendar?.scrollToWeek(Math.floor(before / 7) + 1);
    else setTimeout(() => this.host.nativeElement.querySelector('.np-day.is-active')?.scrollIntoView({ block: 'nearest' }));
  }

  /** « Supprimer la semaine » : ses 7 jours partent, les semaines suivantes remontent ; toujours demandé avant. */
  async deleteWeek(weekNumber: number): Promise<void> {
    if (this.readOnly || this.weekCount <= 1) return;
    const start = (weekNumber - 1) * 7;
    const removed = this.days.slice(start, start + 7);
    if (!removed.length) return;
    const week = this.calendarWeeks[weekNumber - 1];
    if (week?.cells.some((cell) => cell.locked)) {
      this.toast.show({
        type: 'warning',
        title: this.ht('This week cannot be deleted', 'Cette semaine ne peut pas être supprimée'),
        message: this.ht(
          'It has past days or days the client already started. Its days to come can still be changed.',
          'Elle a des jours passés ou déjà commencés par le client. Ses jours à venir peuvent encore être changés.',
        ),
      });
      return;
    }
    const filled = week?.filled ?? 0;
    const confirmed = await this.confirmDialog.ask({
      title: this.ht(`Delete week ${weekNumber}?`, `Supprimer la semaine ${weekNumber} ?`),
      text: filled
        ? this.ht(`Its ${filled} filled day(s) will be removed. The next weeks move up.`, `Ses ${filled} jour(s) rempli(s) seront retirés. Les semaines suivantes remontent.`)
        : this.ht('The next weeks move up.', 'Les semaines suivantes remontent.'),
      confirm: 'DELETE',
      icon: 'trash-2',
    });
    if (!confirmed || this.days[start] !== removed[0]) return;
    const selectedGone = removed.includes(this.selectedDay as WorkoutDay);
    this.days.splice(start, removed.length);
    this.applyDurationWeeks(this.weekCount);
    // La liste : les semaines repliées gardent leur état sous leur nouveau numéro.
    this.collapsedWeeks = new Set([...this.collapsedWeeks]
      .filter((n) => n !== weekNumber)
      .map((n) => (n > weekNumber ? n - 1 : n)));
    // Le jour ouvert est parti : le premier jour de la semaine qui prend sa place (ou le dernier du programme).
    const next = selectedGone ? this.days[Math.min(start, this.days.length - 1)] : null;
    if (next) this.selectDay(next);
  }

  /** Lâché sur un autre jour : les deux jours échangent leur place (« Annuler » remet comme avant). */
  onCalendarSwap(event: { from: WorkoutDay; to: WorkoutDay }): void {
    if (!this.swapCalendarDays(event.from, event.to)) return;
    this.toast.show({
      type: 'success',
      title: this.ht('Days swapped', 'Jours échangés'),
      message: this.ht('Not saved yet: click Save.', 'Pas encore enregistré : cliquez sur Enregistrer.'),
      duration: 8000,
      actions: [{ label: this.translate.instant('COPY_DAYS.UNDO'), run: () => this.swapCalendarDays(event.from, event.to), icon: 'fa-undo' }],
    });
  }

  private swapCalendarDays(a: WorkoutDay, b: WorkoutDay): boolean {
    const ia = this.days.indexOf(a);
    const ib = this.days.indexOf(b);
    if (ia < 0 || ib < 0 || ia === ib) return false;
    this.days[ia] = b;
    this.days[ib] = a;
    this.renumberDays();
    return true;
  }

  /** Menu « ⋮ » du jour (Copier, Jour de repos, Vider la séance) : un jour ne se retire jamais, il se vide. */
  dayMenuOpen = false;

  toggleDayMenu(ev: Event) {
    ev.stopPropagation();
    this.dayMenuOpen = !this.dayMenuOpen;
  }

  @HostListener('document:keydown.escape')
  onEscapeDayMenu() {
    const hadMenu = this.dayMenuOpen || this.groupMenuAt !== null;
    this.dayMenuOpen = false;
    this.groupMenuAt = null;
    // Échap ferme d'abord un menu, le choix d'exercice ou une petite fenêtre, puis seulement la fenêtre du jour.
    if (hadMenu || !this.win.open) return;
    if (this.showExerciseSelector && !document.querySelector('.cd-backdrop, .wkex-history, .exinfo')) {
      this.closeExerciseSelector();
      return;
    }
    this.win.escape();
  }

  /**
   * « Vider la séance » : toujours demandé avant.
   * - menu ⋮ du jour : la séance ouverte (le texte la nomme quand le jour en a plusieurs) ;
   * - menu ⋮ d'une case du calendrier (`wholeDay`) : toutes les séances du jour qui ont des exercices, même si la
   *   dernière séance ouverte est vide (2026-12-23 : avant, rien ne se passait).
   */
  async clearDay(wholeDay = false) {
    const day = this.selectedDay;
    if (!day || this.dayReadOnly) return;
    const open = this.selectedWorkoutSession;
    const filled = (day.workoutSessions || []).filter((session) => !!session.exercises?.length);
    const targets = wholeDay ? filled : open?.exercises?.length ? [open] : [];
    if (!targets.length) {
      this.toast.show({ type: 'info', title: this.translate.instant('CONFIRM_ACTION.CLEAR_DAY_NOTHING'), duration: 4000 });
      return;
    }
    const sessions = this.daySessions;
    const oneOfSeveral = targets.length === 1 && sessions.length > 1;
    const name = oneOfSeveral ? this.sessionTabLabel(targets[0], sessions.indexOf(targets[0])) : '';
    const confirmed = await this.confirmDialog.ask({
      title: 'CONFIRM_ACTION.CLEAR_DAY_TITLE',
      text: oneOfSeveral ? 'CONFIRM_ACTION.CLEAR_SESSION_TEXT' : 'CONFIRM_ACTION.CLEAR_DAY_TEXT',
      // Several workouts: the one emptied is named.
      params: { label: oneOfSeveral ? `${this.weekDayLabel(day)} › ${name}` : this.weekDayLabel(day), name },
      confirm: 'CONFIRM_ACTION.CLEAR_DAY_CONFIRM',
      icon: 'x-circle',
    });
    if (!confirmed || this.selectedDay !== day) return;
    this.stopExerciseVideo();
    for (const session of targets) {
      session.exercises = [];
      this.facade.recomputeSession(session);
    }
  }

  getSetDisplayLabel(set: any, index: number): string {
    switch (set?.type) {
      case 'WARM_UP':
        return this.ht('W', 'É');
      case 'DROP_SET':
        return 'D';
      case 'FAILURE':
        return this.ht('F', 'M');
      default:
        return String(set?.setNumber ?? index + 1);
    }
  }

  getSetTypeMenuLabel(type: 'REGULAR' | 'WARM_UP' | 'DROP_SET' | 'FAILURE'): string {
    switch (type) {
      case 'REGULAR':
        return this.translate.instant('REGULAR_SET');
      case 'WARM_UP':
        return this.translate.instant('WARM_UP');
      case 'DROP_SET':
        return this.translate.instant('DROP_SET');
      case 'FAILURE':
        return this.translate.instant('FAILURE');
    }
  }

  getSetTypeClass(type?: string): string {
    switch (type) {
      case 'WARM_UP':
        return 'wkex-settype__value--warmup';
      case 'DROP_SET':
        return 'wkex-settype__value--dropset';
      case 'FAILURE':
        return 'wkex-settype__value--failure';
      default:
        return 'wkex-settype__value--regular';
    }
  }

  getExerciseVideoLink(exercise: Exercise | null | undefined): string {
    if (!exercise) return '';

    return (
      ((exercise as any).videoLink as string) ||
      ((exercise as any).videoUrl as string) ||
      ((exercise as any).exerciseRef?.videoLink as string) ||
      ((exercise as any).exerciseRef?.videoUrl as string) ||
      ''
    ).trim();
  }

  getExerciseImageUrl(exercise: Exercise | null | undefined): string {
    if (!exercise) return '';

    return (
      ((exercise as any).imageUrl as string) ||
      ((exercise as any).image as string) ||
      ((exercise as any).thumbnailUrl as string) ||
      ((exercise as any).photoUrl as string) ||
      ((exercise as any).exerciseRef?.imageUrl as string) ||
      ((exercise as any).exerciseRef?.image as string) ||
      ((exercise as any).exerciseRef?.thumbnailUrl as string) ||
      ((exercise as any).exerciseRef?.photoUrl as string) ||
      ''
    ).trim();
  }

  getExerciseThumbnail(exercise: Exercise | null | undefined): string {
    if (!exercise) return '';

    const existingImage = this.getExerciseImageUrl(exercise);

    if (existingImage) {
      // A picture sent to our server (or taken from the video) is a link valid 2 hours: renewed.
      return this.documents.freshUrl(existingImage);
    }

    const videoUrl = this.getExerciseVideoLink(exercise);
    const videoId = this.getYouTubeVideoId(videoUrl);

    if (videoId) return `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;

    // 2026-12-30: the copy in a client's program (or an older program) may carry no picture of its own: the one of
    // the same exercise in the library (read in the background when the editor opens).
    return this.libraryThumbnail(exercise);
  }

  /** The library's picture of this exercise, when it differs from the one already shown (tried if that one fails). */
  exerciseThumbnailBackup(exercise: Exercise | null | undefined): string {
    const backup = this.libraryThumbnail(exercise);
    return backup && backup !== this.getExerciseThumbnail(exercise) ? backup : '';
  }

  /**
   * No picture at all, but a video sent to YoCoach: a still of the video (its first second) instead of the « yo ».
   * Empty for a YouTube video (its picture is above), without a video, or when the video could not be read.
   */
  exerciseVideoStill(exercise: Exercise | null | undefined): string {
    if (!exercise) return '';
    const link = this.getExerciseVideoLink(exercise);
    if (!link || this.getYouTubeVideoId(link) || !/^https?:\/\//i.test(link)) return '';
    const url = this.documents.freshUrl(link);
    if (!url || this.failedVideoStills.has(url)) return '';
    return url.includes('#') ? url : `${url}#t=1`;
  }

  videoStillFailed(url: string): void {
    this.failedVideoStills.add(url.replace(/#t=1$/, ''));
  }

  /** A still at 1 s on the video, so that it shows a frame (Safari shows nothing before it is asked for a time). */
  showVideoStill(video: HTMLVideoElement): void {
    if (video.currentTime < 0.5 && video.duration > 1.2) video.currentTime = 1;
  }

  private readonly failedVideoStills = new Set<string>();
  private libraryIndex: { source: Exercise[]; byId: Map<string, Exercise>; byName: Map<string, Exercise> } | null = null;

  /** The same exercise in the coach's library: by its library id, else by its name. */
  private libraryTwin(exercise: Exercise | null | undefined): Exercise | null {
    const library = this.facade.libraryExercises || [];
    if (!exercise || !library.length) return null;
    if (this.libraryIndex?.source !== library) {
      const byId = new Map<string, Exercise>();
      const byName = new Map<string, Exercise>();
      for (const item of library) {
        if (item?.id) byId.set(String(item.id), item);
        const name = String(item?.name || '').trim().toLowerCase();
        if (name && !byName.has(name)) byName.set(name, item);
      }
      this.libraryIndex = { source: library, byId, byName };
    }
    const e = exercise as any;
    const ref = e.exerciseRef;
    const id = String((typeof ref === 'string' ? ref : ref?.id) || e.sourceExerciseId || e.exerciseRefId || '').trim();
    const twin = (id && this.libraryIndex.byId.get(id)) || null;
    if (twin) return twin;
    const name = String(e.name || ref?.name || '').trim().toLowerCase();
    return (name && this.libraryIndex.byName.get(name)) || null;
  }

  private libraryThumbnail(exercise: Exercise | null | undefined): string {
    const twin = this.libraryTwin(exercise);
    if (!twin) return '';
    const image = this.getExerciseImageUrl(twin);
    if (image) return this.documents.freshUrl(image);
    const videoId = this.getYouTubeVideoId(this.getExerciseVideoLink(twin));
    return videoId ? `https://img.youtube.com/vi/${videoId}/hqdefault.jpg` : '';
  }

  getYouTubeVideoId(url: string): string {
    if (!url || !url.trim()) return '';

    try {
      const parsed = new URL(url);
      const host = parsed.hostname.toLowerCase();
      const segments = parsed.pathname.split('/').filter(Boolean);

      let videoId = '';

      if (host.includes('youtu.be')) {
        videoId = segments[0] ?? '';
      }

      if (host.includes('youtube.com')) {
        videoId = parsed.searchParams.get('v') ?? '';

        if (!videoId && segments[0] === 'shorts') {
          videoId = segments[1] ?? '';
        }

        if (!videoId && segments[0] === 'embed') {
          videoId = segments[1] ?? '';
        }
      }

      return videoId.split('?')[0].split('&')[0].trim();
    } catch {
      const regex =
        /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([^"&?/\s]{6,})/;

      const match = url.match(regex);

      return match ? match[1] : '';
    }
  }

  /** Clic sur le nom : la fiche de l'exercice ; la vidéo de la carte s'arrête (une seule vidéo à la fois). */
  openExerciseInfo(exercise: Exercise): void {
    this.stopExerciseVideo();
    this.infoExercise = exercise;
  }

  /** ▶ on the card's picture: plays the video in the card (a folded card opens first). */
  playExerciseVideo(exercise: Exercise): void {
    const link = this.getExerciseVideoLink(exercise);
    if (!link || !exercise.id) return;
    if (this.isCollapsed(exercise)) this.toggleCollapse(exercise);
    const id = exercise.id;
    this.activeVideoExerciseId = id;
    this.activeVideoLink = link;
    this.activeVideoFailed = false;
    this.activeVideoSrc = '';
    if (this.getYouTubeVideoId(link)) return;
    // A video sent to our server: a link valid now, asked once, so it does not restart while it plays.
    this.documents.playableUrl(link).subscribe((url) => {
      if (this.activeVideoExerciseId === id && this.activeVideoLink === link) this.activeVideoSrc = url;
    });
  }

  /** Plays with sound; a browser that refuses sound without a new click plays it muted (the sound button stays). */
  startExerciseVideo(video: HTMLVideoElement): void {
    if (!video.paused) return;
    video.play().catch(() => {
      video.muted = true;
      video.play().catch(() => {});
    });
  }

  stopExerciseVideo(): void {
    this.activeVideoExerciseId = null;
    this.activeVideoLink = '';
    this.activeVideoSrc = '';
    this.activeVideoFailed = false;
  }

  isExerciseVideoOpen(exercise: Exercise): boolean {
    return !!exercise?.id && this.activeVideoExerciseId === exercise.id
      && !!this.activeVideoLink && this.activeVideoLink === this.getExerciseVideoLink(exercise);
  }

  isYouTubeVideo(exercise: Exercise): boolean {
    return !!this.getYouTubeVideoId(this.getExerciseVideoLink(exercise));
  }

  /** Full screen: the video box fills the screen (it starts playing); a second click comes back. */
  toggleExerciseVideoFullscreen(exercise: Exercise, box: HTMLElement): void {
    const doc = document as any;
    if ((doc.fullscreenElement || doc.webkitFullscreenElement) === box) {
      (doc.exitFullscreen || doc.webkitExitFullscreen)?.call(doc);
      return;
    }
    if (!this.isExerciseVideoOpen(exercise)) this.playExerciseVideo(exercise);
    const el = box as any;
    const ask = el.requestFullscreen || el.webkitRequestFullscreen;
    if (ask) {
      Promise.resolve(ask.call(el)).catch(() => {});
      return;
    }
    // iPhone: only the video itself goes full screen, once it is on the page.
    setTimeout(() => (box.querySelector('video') as any)?.webkitEnterFullscreen?.(), 400);
  }

  getYouTubeEmbedUrl(exercise: Exercise): SafeResourceUrl | null {
    const videoId = this.getYouTubeVideoId(this.getExerciseVideoLink(exercise));

    if (!videoId) return null;

    // Same object for the same video: a new one at each change detection reloaded the player and slowed the page.
    // It plays as soon as it appears in the card (the coach just clicked ▶).
    let url = this.embedUrls.get(videoId);
    if (!url) {
      url = this.sanitizer.bypassSecurityTrustResourceUrl(`https://www.youtube.com/embed/${videoId}?autoplay=1&playsinline=1&rel=0`);
      this.embedUrls.set(videoId, url);
    }
    return url;
  }

  private cleanRestDayWorkoutSessions(): void {
    this.facade.days.forEach((day) => {
      if (day.isRestDay || day.restDay) {
        day.isRestDay = true;
        day.restDay = true;
        day.workoutSessions = [];
        day.session = null;
      } else if ((day.workoutSessions?.length || 0) > 1) {
        // An extra workout added but left empty (no name, no exercise) is not sent; the first one always stays.
        const kept = day.workoutSessions!.filter((session, i) => i === 0 || session.exercises?.length || session.name?.trim());
        if (kept.length !== day.workoutSessions!.length) day.workoutSessions = kept;
      }
    });
  }

  /** Empty days before the last filled one, shown by the "empty days" modal (null: closed). */
  emptyDaysPrompt: number[] | null = null;

  /**
   * One save, no weekly publication (backlog-programmes.md): the client sees the filled days once saved. Empty days
   * in the middle are not allowed (R4): the coach marks them as rest days or fills them first.
   */
  savePlan() {
    if (this.savingDraft || this.readOnly) return;
    if (!this.validateBeforeSave()) return;
    const gaps = this.programSummary.gaps;
    if (gaps.length) {
      this.emptyDaysPrompt = [...gaps];
      return;
    }
    this.persistDraft(false);
  }

  /** "Mark as rest days" in the modal: the listed days become rest days, then the program is saved. */
  markEmptyDaysAsRest(): void {
    (this.emptyDaysPrompt || []).forEach((dayNumber) => {
      const day = this.days[dayNumber - 1];
      if (!day) return;
      day.isRestDay = true;
      day.restDay = true;
    });
    this.emptyDaysPrompt = null;
    this.summaryCache = null;
    this.savePlan();
  }

  /** "Fill it" in the modal: opens the first empty day. */
  fillEmptyDay(dayNumber: number): void {
    this.emptyDaysPrompt = null;
    const day = this.days[dayNumber - 1];
    if (day) this.selectDay(day);
  }

  /** Name and days with an error (R2): the message names the day and the exercise. */
  private validateBeforeSave(): boolean {
    this.saveError = '';
    if (!this.workoutPlan.name.trim()) {
      this.saveError = this.translate.instant('WORKOUT_PLAN_NAME_REQUIRED');
      return false;
    }
    // The day, exercise and set to fix, translated (R2).
    const issue = firstWorkoutIssue(this.days);
    if (issue) {
      this.saveError = this.translate.instant(issue.key, issue.params);
      // The list: the day opens and the cursor goes in the field (the calendar shows « À corriger » on the day).
      const day = this.days[issue.params.day - 1];
      if (day && this.viewMode === 'list') {
        if (day !== this.selectedDay) this.selectDay(day);
        this.goToFix();
      }
      return false;
    }
    return true;
  }

  /**
   * The client did a day while the editor was open: the server kept it as the client did it (a save never erases it).
   * The editor shows it done at once, and says so. `untouched`: nothing changed while the save was on its way.
   */
  private showClientDays(saved: WorkoutDay[] | null | undefined, untouched: boolean): void {
    const taken = this.facade.takeClientDays(saved);
    if (!taken.length) return;
    this.refreshDates();
    // Their content is the server's: not a change of the coach.
    if (untouched) {
      this.savedContent.remember(this.content());
      this.forgetUnsaved();
    }
    const labels = taken.map((day) => [this.weekDayLabel(day), this.getRailDateLabel(day)].filter(Boolean).join(' · ')).join(', ');
    this.toast.show({
      type: 'info',
      title: this.ht('Your client trained while you were editing', "Votre client s'est entraîné pendant votre modification"),
      message: this.ht(`${labels}: kept as your client did it.`, `${labels} : gardé comme votre client l'a fait.`),
      duration: 10000,
    });
  }

  /** A refusal of the server on the day rules (another tab, an older version): same handling as before saving. */
  private onSaveError(error: unknown): void {
    this.savingDraft = false;
    // The client did, meanwhile, a day this save moves or removes: nothing is saved, the page must be read again.
    // Saved meanwhile on another device (two devices): nothing is saved, what the coach typed stays on the page.
    if ((error as { status?: number; error?: { code?: string } })?.error?.code === 'PLAN_CHANGED') {
      this.saveError = this.translate.instant('WORKOUT_SAVE_PLAN_CHANGED');
      // The same as the nutrition editors: « Recharger » shows the latest version (nothing is overwritten).
      this.toast.show({
        type: 'error',
        title: this.saveError,
        duration: 15000,
        actions: [{ label: this.translate.instant('RELOAD_PAGE'), run: () => window.location.reload(), icon: 'fa-redo' }],
      });
      return;
    }
    if ((error as { status?: number; error?: { code?: string } })?.error?.code === 'DAY_DONE') {
      this.saveError = this.ht(
        'Your client did a day that you moved or removed in the meantime. Nothing was saved: reload the page to see it, then make your change again.',
        "Entre-temps, votre client a fait un jour que vous avez déplacé ou supprimé. Rien n'est enregistré : rechargez la page pour le voir, puis refaites votre changement.");
      return;
    }
    // A saved week that already started (a day dated today or earlier) can not go: its days can be emptied instead.
    if (isWeekStartedError(error)) {
      this.saveError = this.translate.instant('CLIENT_PROGRAMS.WEEK_STARTED');
      return;
    }
    // « Retirer » the next program (P9) while the client already trained in it: it stays, the server says so.
    if (isHasActivityError(error)) {
      this.saveError = this.translate.instant('CLIENT_PROGRAMS.REMOVE_HAS_ACTIVITY');
      return;
    }
    const refused = programDaysError(error);
    if (refused?.code === 'PROGRAM_GAP') {
      this.emptyDaysPrompt = refused.days;
      return;
    }
    if (refused) {
      // What to fix and where, and the day opened so the coach sees it.
      this.saveError = refusedDaysMessage(refused, (key, params) => this.translate.instant(key, params));
      const day = this.days[(refused.issue?.day ?? refused.days?.[0] ?? 0) - 1];
      if (day) this.selectDay(day);
      return;
    }
    this.saveError = this.translate.instant(programErrorKey(error) || 'WORKOUT_SAVE_ERROR');
  }

  ngOnDestroy(): void {
    // Read before the flag: « Créer un programme » left with nothing in it (still on its way or already created).
    const createdHere = this.autoCreatedId || (this.creatingInBackground ? 'pending' : null);
    this.leftEmpty = !!createdHere && this.emptyOnLeave();
    if (this.leftEmpty && this.autoCreatedId) this.discardEmptyProgram(this.autoCreatedId);
    this.destroyed = true;
    this.stopDraft();
    if (this.unsavedTimer) clearTimeout(this.unsavedTimer);
    // Saved from the window over the profile: the next click reads the program again.
    if (this.embedded && this.savedAt) forgetDayWindowPlan(this.route.snapshot.paramMap.get('id'));
    this.headerObserver?.disconnect();
    if (this.moveToastTimer) clearTimeout(this.moveToastTimer);
    if (this.justAddedTimer) clearTimeout(this.justAddedTimer);
    if (this.libPress || this.libDrag) this.clearLibDrag();
  }

  /** `sent`: the content when the save was sent (what the coach changed meanwhile is still unsaved). */
  private markSaved(sent: string): void {
    this.forgetUnsaved();
    this.savingDraft = false;
    this.savedAt = new Date();
    this.savedContent.remember(sent);
    // Ce qui était gardé dans le navigateur est enregistré ; un changement fait pendant l'envoi le sera au tour suivant.
    if (this.draftKey) {
      this.draftWritten = '';
      this.draftBase = programDraftBase(this.facade.plan.revision, sent);
      this.writeDraftNow();
    }
    this.aiDraftShown = false; // the AI program is saved: the coach's own now (the health warnings stay shown)
  }

  private persistDraft(navigateAfterSave: boolean) {
    if (this.savingDraft || this.readOnly) return;
    if (!this.validateBeforeSave()) return;
    if (this.clientId) {
      this.persistClientPlan();
      return;
    }

    this.savingDraft = true;
    this.cleanRestDayWorkoutSessions();
    this.facade.days.forEach((day, index) => {
      day.date = undefined;
      day.dayOfWeek = undefined;
      day.dayNumber = index + 1;
      renumberDayTitle(day, index);
    });
    this.facade.syncPlanDays();

    const finalTemplateValue = this.assignOnly
      ? false
      : (this.canCreateTemplate ? Boolean(this.isVisibleToOthers) : false);

    this.facade.setPlan({
      ...this.facade.plan,
      isWorkoutPlanTemplate: finalTemplateValue,
      workoutDays: this.facade.days,
    });
    const sent = this.content();

    if (this.facade.plan.id) {
      this.facade.updatePlan().subscribe({
        next: () => {
          this.markSaved(sent);
          this.sayCopiesKept();
          if (navigateAfterSave) this.router.navigate([this.libraryUrl]);
        },
        error: (error) => this.onSaveError(error),
      });
    } else {
      this.facade.createPlan().subscribe({
        next: (res) => {
          this.markSaved(sent);
          this.facade.setPlan({...this.facade.plan, id: res.id});
          this.isEditMode = true;
          // The program's own address (AI draft, new program), without reloading the editor: F5 opens this program.
          if (res?.id && !navigateAfterSave && !this.destroyed) {
            const editUrl = this.router.createUrlTree(['/workout/edit-workout', res.id], {
              queryParams: this.returnUrl ? { returnUrl: this.returnUrl } : {},
            }).toString();
            this.location.replaceState(editUrl, '', history.state);
          }

          if (this.returnUrl) {
            if (navigateAfterSave) this.router.navigateByUrl(this.returnUrl, {
              state: {
                assignAfterCreate: {
                  type: 'workout',
                  item: res,
                  assignOnly: this.assignOnly,
                },
              },
            });
          } else if (navigateAfterSave) {
            this.router.navigate([this.libraryUrl]);
          }
        },
        error: (error) => this.onSaveError(error),
      });
    }
  }
  /**
   * A client program: saved with its dates and its client. Longer than saved and reaching the next program, the coach
   * chooses first (« Décaler » or « Retirer », P9); what moved on the client's calendar is said after the save.
   */
  async persistClientPlan(overlap?: OverlapChoice): Promise<void> {
    if (this.savingDraft || this.readOnly) return;
    if (!overlap && this.workoutPlan.id && this.overflow) {
      this.savingDraft = true; // « Enregistrement… » while the next programs are checked
      const asked = await this.overflow.askWhenChecked();
      this.savingDraft = false;
      if (asked || this.destroyed) return;
    }
    this.savingDraft = true;
    this.saveError = '';
    this.cleanRestDayWorkoutSessions();
    this.refreshDates();
    this.facade.setPlan({
      ...this.facade.plan,
      startDate: this.startDate,
      endDate: this.endDate,
      isWorkoutPlanTemplate: false,
      client: this.client ?? this.facade.plan.client ?? ({ id: this.clientId } as any),
    });
    this.facade.syncPlanDays();
    const sent = this.content();
    const request = this.facade.plan.id ? this.facade.updatePlan(overlap) : this.facade.createPlan();
    request.subscribe({
      next: (res) => {
        if (this.destroyed) return;
        const untouched = this.content() === sent;
        this.markSaved(sent);
        this.showClientDays(res?.workoutDays, untouched);
        if (!this.facade.plan.id && res?.id) {
          this.facade.setPlan({ ...this.facade.plan, id: res.id });
          this.location.replaceState(`/clients/create-workout/${this.clientId}/edit/${res.id}`);
        }
        this.isEditMode = true;
        this.programSchedule.announceChanges((res as any)?.scheduleChanges, this.clientName, (res as any)?.scheduleUndoId);
        this.savedEnd = this.endDate || this.savedEnd;
      },
      error: (error) => {
        if (this.destroyed) return;
        if (isLockedError(error)) {
          this.savingDraft = false;
          this.readOnly = true;
          this.saveError = this.translate.instant('ASSIGN_FLOW.LOCKED_ERROR');
          return;
        }
        this.onSaveError(error);
      },
    });
  }

  /** « Dupliquer » from the read-only banner: a full copy in the library (A9), opened in the library editor. */
  duplicateLocked(): void {
    const id = this.workoutPlan?.id;
    if (!id || this.duplicating) return;
    this.duplicating = true;
    this.workoutService.duplicateWorkout(id, true).subscribe({
      next: (copy) => {
        this.duplicating = false;
        this.toast.success(this.translate.instant('ASSIGN_FLOW.DUPLICATED'));
        if (copy?.id) void this.router.navigateByUrl('workout/edit-workout/' + copy.id);
      },
      error: () => {
        this.duplicating = false;
        this.toast.error(this.translate.instant('ASSIGN_FLOW.DUPLICATE_FAILED'));
      },
    });
  }

  addDayFromMobile(): void {
    this.addWeek();

    setTimeout(() => {
      this.scrollMobileDaysToEnd();
    }, 0);
  }

  private scrollMobileDaysToEnd(): void {
    const el = this.mobileDaysScroller?.nativeElement;

    if (!el) {
      return;
    }

    el.scrollTo({
      left: el.scrollWidth,
      behavior: 'smooth'
    });
  }
}
