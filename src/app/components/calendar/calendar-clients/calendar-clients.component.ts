import { sessionDisplayName } from '@shared/models/session-name';
import { ShowMeHintComponent } from 'app/components/show-me/show-me-hint.component';
import { ClientProfileCacheService } from 'app/service/client-profile-cache.service';
import { DayOutletKind, openDayOutlet } from '@shared/program-calendar/day-outlet';
import { NutritionPlanKind, nutritionPlanKind } from '@shared/models/nutrition-plan-kind';
import { NutritionService } from 'app/service/nutrition.service';
import { WorkoutService } from 'app/service/workout.service';
import { ClientActivityDetailComponent } from 'app/components/clients/profil-client/client-activity/client-activity-detail.component';
import { WorkoutActivity, buildWorkoutActivities } from 'app/components/clients/profil-client/client-activity/client-activity';
import {
  Component,
  OnInit,
  Input,
  Output,
  EventEmitter,
  OnChanges,
  SimpleChanges,
  HostListener,
} from '@angular/core';
import { Observable, finalize } from 'rxjs';
import { DestroyRef, inject as injectService } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AssignScheduleComponent } from '@shared/components/assign-schedule/assign-schedule.component';
import { AssignConfirmComponent, AssignConfirmRow } from '@shared/components/assign-confirm/assign-confirm.component';
import { CalendarCheckIn, ProgramScheduleService } from 'app/service/program-schedule.service';
import { ClientTasksService, TaskCalendarItem } from 'app/service/client-tasks.service';
import { ProgramShiftModalComponent } from '@shared/components/program-shift-modal/program-shift-modal.component';
import {
  ExerciseLine, MealLine, NutritionReport, WorkoutReport, checkInTone, exerciseLines, mealLines, nutritionReport, plannedMeals, tasksTone,
  workoutReport,
} from '@shared/models/calendar-day';
import { CopyDaysModalComponent } from '@shared/program-copy/copy-days-modal.component';
import { DayCopy } from '@shared/program-copy/program-day-copy';
import { RemoveProgramConfirmComponent } from '@shared/components/remove-program-confirm/remove-program-confirm.component';
import { ToastService } from 'app/service/toast.service';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';
import { AssignmentsApiService, CHECKIN_HAS_ANSWERS } from '../../forms/services/assignments-api.service';
import { FormsApiService } from '../../forms/services/forms-api.service';
import { TeamModule, TeamSpaceService } from 'app/service/team-space.service';
import {
  ClientSchedulePreview, OverviewItem, ScheduleChange, changeSentence, doneLine, isHasActivityError, isPlanLocked, todayIso,
} from '@shared/models/program-schedule';
import { mealDayActive, workoutDayActive } from '@shared/models/client-day-activity';
import { CalendarFile, FileBand, FileDayState, arrangeFiles, fileDayState, weekBands } from '@shared/models/calendar-files';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ClientService, Client as AssignClient } from 'app/service/client.service';
import { ChatService } from 'app/service/chat.service';
import { Router, RouterLink } from '@angular/router';
import { CoachSettingsService } from 'app/service/coach-settings.service';
import { DEFAULT_PROGRAM_WEEKS, PROGRAM_WEEK_CHOICES } from '@shared/models/coach-defaults';
import { WorkoutPlan } from '@shared/models/workout.models';
import { MealDay, MealPlan } from '@shared/models/MealPlan';
import { lineMacros } from '@shared/models/nutrition-math';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { SectionLoaderComponent } from '@shared/components/section-loader/section-loader.component';
import { intlLocale, pickText } from '@shared/i18n/app-lang';
import { goBackInApp } from '../../../service/back-navigation.service';

interface ExerciseSet {
  id: string;
  number: number;
  reps: string;
  rest: string;
  weight?: number | null;
  duration?: number;
  type?: 'REGULAR' | 'WARM_UP' | 'DROP_SET' | 'FAILURE';
}

interface Exercise {
  id: string;
  name: string;
  type: 'strength' | 'cardio';
  sets: ExerciseSet[];
  duration?: number;
  notes?: string;
  thumbnail?: string;
  imageUrl?: string;
  youtubeUrl?: string;
  videoLink?: string;
  supersetGroupId?: string | null;
}

interface WorkoutSession {
  id: string;
  exercises: Exercise[];
  notes?: string;
}

interface WorkoutProgram {
  id: string;
  title: string;
  date: string; // yyyy-mm-dd
  clientId?: string;
  color?: string;
  sessions: WorkoutSession[];
  programId?: string;
  programName?: string;
  dayNumber?: number;
  status?: 'COMPLETED' | 'MISSED' | 'PENDING';
  restDay?: boolean;
  emptyDay?: boolean;
  /** The client already did something on that day (backlog-programmes.md K1): it opens read-only. */
  done?: boolean;
  /** The day as the server sent it: what the client logged (lot C, L2). */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  raw?: any;
}

/** A client program with days, to add a day in the program of that date (K2). */
interface PlanRange {
  programId: string;
  start: string;
  end: string;
  /** Stopped or finished (A9): it is read, not changed. */
  locked: boolean;
  /** Nutrition: the editor that opens it. */
  planKind?: NutritionPlanKind;
}

interface CalendarDay {
  date: Date;
  dateString: string;
  dayNumber: number;
  isToday: boolean;
  weekdayLabel: string;
  items: (WorkoutProgram | NutritionProgram)[];
  /** A file band covers the day: « nothing planned » is not shown under it. */
  covered: boolean;
  /** The month (C3): one mark per subject of the day, its state said by a symbol (the week's follow-up rate). */
  marks?: MonthMark[];
  /** The month: the day's cards, the same as in the week (workout, nutrition, tasks, check-ins). */
  plan?: WeekRowDay;
}

/** A subject of a day: its row in the week, a choice of the month, what the day panel can show alone. */
type DaySubject = 'workout' | 'nutrition' | 'tasks' | 'checkins';

/** A subject of a day in the month (C3): its icon, its state (✓ done, ✗ missed...), a short text. */
interface MonthMark {
  subject: DaySubject;
  icon: string;
  tone: string;
  text: string;
  /** The mouse's hint: the text and the state in words (the symbol alone says it by its color). */
  hint: string;
}

/** One row of the month (or the week view): its days (null outside the month), the file bands drawn over it. */
interface CalendarWeek {
  key: string;
  days: (CalendarDay | null)[];
  bands: FileBand[];
  /** Grid rows: the day numbers, one row per file band, then the day cards. */
  rows: string;
  /** The month (C3): how much of what was due that week the client did, in %; null when nothing was due. */
  rate?: number | null;
}

/** « Détail | Résumé », kept on this browser: one choice for the week, one for the month. */
const WEEK_DETAIL_KEY = 'yo-coach.calendar-detail';
const MONTH_DETAIL_KEY = 'yo-coach.calendar-detail-month';

/** Where the calendar was before opening an editor, to come back to the same month (sessionStorage). */
const CALENDAR_PLACE_KEY = 'yo-coach.calendar-place';

interface Client {
  id: string;
  name?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  image?: string;
  avatarUrl?: string;
}

interface NutritionMeal {
  id: string;
  name: string;
  foods: {
    name: string;
    quantity: string;
    protein: number;
    carbs: number;
    fat: number;
    calories: number;
  }[];
}

interface NutritionProgram {
  id: string;
  title: string;
  date: string;
  clientId?: string;
  programId?: string;
  dayId?: string;
  trackingMode?: string;
  /** Kind of the whole plan (editor to open): a plan with foods made on mobile is EACH_MEAL too. */
  planKind?: NutritionPlanKind;
  programName?: string;
  dayNumber?: number;
  totalCalories: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
  meals: NutritionMeal[];
  emptyDay?: boolean;
  /** Free day (no targets). */
  cheatMeal?: boolean;
  status?: string;
  /** The client already did something on that day (K1). */
  done?: boolean;
  /** The day as the server sent it: the client's meal reports and feelings (lot C, L2). */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  raw?: any;
}

/** What the client wrote: on the whole day (label '') or on one exercise / meal (its name). */
interface ClientNote {
  label: string;
  text: string;
}

/** Notes the coach has opened (this browser): no blue dot on them any more. */
const SEEN_NOTES_KEY = 'yo-coach.calendar.seen-notes';
/** Older notes never get the dot (the first visit would light up every past day). */
const NEW_NOTE_DAYS = 14;

/** A short stable key for a note (it is stored, not its text). */
function noteHash(text: string): string {
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
  return (hash >>> 0).toString(36);
}

/** A cell of the week in rows (lot C, L1): its title, one line under it, its status. */
interface WeekCell<T> {
  item: T;
  title: string;
  meta: string;
  status: { tone: string; text: string };
  /** The detail of the day (as a coach's program sheet): its exercises, or its meals. */
  exercises?: ExerciseLine[];
  meals?: MealLine[];
  /** What the client wrote on the workout (its overall note, then each exercise's note), shown on the card. */
  notes?: ClientNote[];
  /** A recent note the coach has not opened yet (blue dot). */
  notesNew?: boolean;
  /** A workout that can be dragged onto another day (not done, not past, program not stopped: K1, C4). */
  movable?: boolean;
}

/** A day of the week in rows: one cell per program day of each type, its tasks and check-ins. */
interface WeekRowDay {
  date: Date;
  dateString: string;
  dayNumber: number;
  isToday: boolean;
  weekdayLabel: string;
  workout: WeekCell<WorkoutProgram>[];
  nutrition: WeekCell<NutritionProgram>[];
  tasks: TaskCalendarItem[];
  tasksDone: number;
  tasksTone: string | null;
  checkIns: CalendarCheckIn[];
  /** The client wrote something recent the coach has not opened yet (blue dot on the day). */
  unreadNote: boolean;
  /** A PDF / Excel program covers the day: its label, nothing to add under it (S5). */
  workoutCovered: boolean;
  nutritionCovered: boolean;
  /** The files of the day (a narrow window lists them, it has no bands). */
  files: CalendarFile[];
}

/** The week in rows: Entraînement, Nutrition, Tâches, Check-ins; the files over the row of their type. */
interface WeekPlan {
  days: WeekRowDay[];
  workoutBands: FileBand[];
  nutritionBands: FileBand[];
  /** Grid rows of a type: one per file band, then the cells. */
  workoutRows: string;
  nutritionRows: string;
  /** Rows with nothing all week: folded into one line under the grid (nutrition can be opened to add some). */
  emptyNutrition: boolean;
  emptyTasks: boolean;
  emptyCheckIns: boolean;
}

/** « Ce jour-là » (lot C, L2-L3): what was planned that day face to what the client did. */
interface DayDetail {
  date: string;
  label: string;
  workouts: {
    item: WorkoutProgram; report: WorkoutReport; status: { tone: string; text: string }; locked: boolean;
    /** The planned exercises with their block (A1, B...) and rest, in the order of the report. */
    lines: ExerciseLine[];
  }[];
  nutrition: {
    item: NutritionProgram; report: NutritionReport; status: { tone: string; text: string };
    /** The meals with their foods, in the order of the report. */
    meals: MealLine[];
  }[];
  files: { file: CalendarFile; kind: CalendarType; day: number; total: number }[];
  tasks: TaskCalendarItem[];
  checkIns: CalendarCheckIn[];
  /** Nothing of that type that day, no file of it, not past: the panel offers to add one. */
  addWorkout: boolean;
  addNutrition: boolean;
  /** The week's row clicked (only that subject is shown), or null: the whole day. */
  focus: DaySubject | null;
}

/** « Fichiers »: the PDF / Excel programs, in their own tab (audit PDF/Excel 2026-11-23, lot 3). */
type CalendarViewMode = 'month' | 'week' | 'day' | 'files';
type CalendarType = 'workout' | 'nutrition';

import { ProgramFileViewerComponent } from '@shared/components/program-file-viewer/program-file-viewer.component';
import { ProgramFileAction, ProgramFileActionType, ProgramFilesListComponent } from '@shared/components/program-files-list/program-files-list.component';
import { isFilePlan } from '@shared/models/program-file-check';
import { displayFullName, displayName } from '@shared/models/display-name';
import { AddClientModalComponent } from '../../clients/add-client-modal/add-client-modal.component';
import { ModalAssignToclientComponent } from '../../clients/modal-assign-toclient/modal-assign-toclient.component';

/**
 * Calendar check 2026-12-25 (S20): back on the browser tab after this long, the period shown is read again (the client
 * may have trained meanwhile); a shorter look elsewhere reads nothing.
 */
export const CALENDAR_STALE_AFTER_MS = 2 * 60 * 1000;
/**
 * A check-in task is shown once, in the check-ins row: by its check-in once sent, else (2026-12-09) by the planned
 * send of the same check-in on the same day (the task does not carry the plan's id).
 */
export function isCheckInTask(task: TaskCalendarItem, checkIns: CalendarCheckIn[]): boolean {
  if (task.taskType !== 'FORM') return false;
  return checkIns.some((checkIn) => checkIn.id === task.formAssignmentId
    || (checkIn.state === 'PLANNED' && !!task.formId && checkIn.formId === task.formId
      && checkIn.date === String(task.date || '').slice(0, 10)));
}

@Component({
  selector: 'app-calendar-clients',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, TranslateModule, ShowMeHintComponent, AddClientModalComponent, SectionLoaderComponent, ProgramFileViewerComponent, ProgramFilesListComponent, AssignScheduleComponent, AssignConfirmComponent,
    ProgramShiftModalComponent, CopyDaysModalComponent, RemoveProgramConfirmComponent, ModalAssignToclientComponent,
    ClientActivityDetailComponent],
  templateUrl: './calendar-clients.component.html',
  styleUrls: ['./calendar-clients.component.scss', '../../../shared/program-calendar/_calendar-cards.scss', './calendar-clients-cards.scss'],
})
export class CalendarClientsComponent implements OnInit, OnChanges {

  /**
   * Calendar check 2026-12-25 (G2): in a head coach's team space, an assistant sees the kinds his levels open
   * (Entraînement, Nutrition, Suivi for the tasks and check-ins) and changes only those he may « Modifier »: the other
   * buttons, drags and menus are not offered. Before, every button showed and the server's refusal read « Réessayez ».
   */
  private readonly teamSpace = injectService(TeamSpaceService);

  private teamAllows(module: TeamModule, edit: boolean): boolean {
    if (!this.teamSpace.isTeamSpace()) return true;
    return edit ? this.teamSpace.canEdit(module) : this.teamSpace.canRead(module);
  }

  /** Whether the coach (or the assistant) may change days of that kind. */
  canWrite(kind: CalendarType): boolean {
    return this.teamAllows(kind === 'nutrition' ? 'NUTRITION' : 'TRAINING', true);
  }

  /** Whether that subject is shown: its module is open to the assistant. */
  readsSubject(subject: DaySubject): boolean {
    const module: TeamModule = subject === 'workout' ? 'TRAINING' : subject === 'nutrition' ? 'NUTRITION' : 'TRACKING';
    return this.teamAllows(module, false);
  }

  /** « Relancer » and the replies open the discussion: with the Messages module only. */
  get canMessage(): boolean {
    return this.teamAllows('CHAT', true);
  }

  /** The client's programs arrived once: the section loader shows before (the client profile tab). */
  private workoutsLoaded = false;
  private nutritionLoaded = false;
  get programsLoaded(): boolean {
    return this.workoutsLoaded && this.nutritionLoaded;
  }

  /** Inside the client profile, the calendar loads in place, without the full-screen loader. */
  private get embedded(): boolean {
    return !!this.embeddedClientId;
  }

  /** The coach's settings (K4): PDF / Excel programs are shown for a type only when files are used for it. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  viewerFile: { plan: any; kind: 'workout' | 'nutrition' } | null = null;
  workoutFileEnabled = true;
  nutritionFileEnabled = true;
  private settingsKnown = false;

  /**
   * The « Fichiers » view: only when the coach turned on PDF / Excel programs in the settings (training, nutrition
   * or both), and not before the settings are known, so a coach without files never sees it flash.
   */
  get filesEnabled(): boolean {
    return this.settingsKnown && this.fileKinds.length > 0;
  }

  /**
   * The kinds the « Fichiers » view lists: those the settings turned on, and (audit PDF/Excel du calendrier 2026-12-25,
   * point 3) those of which the client still has a file, even when the coach turned files off since: before, the view
   * vanished while the days still showed « Programme PDF : … », and the coach could no longer find the file. A new
   * list only when it changes.
   */
  fileKinds: ('WORKOUT' | 'NUTRITION')[] = ['WORKOUT', 'NUTRITION'];

  /** The kinds the coach may import: only those the settings turned on (a kind kept for a client's file is not offered). */
  private get enabledFileKinds(): ('WORKOUT' | 'NUTRITION')[] {
    return [
      ...(this.workoutFileEnabled ? ['WORKOUT' as const] : []),
      ...(this.nutritionFileEnabled ? ['NUTRITION' as const] : []),
    ];
  }

  private refreshFileKinds(): void {
    if (!this.settingsKnown) return;
    const kinds = [
      ...(this.workoutFileEnabled || this.workoutFiles.length ? ['WORKOUT' as const] : []),
      ...(this.nutritionFileEnabled || this.nutritionFiles.length ? ['NUTRITION' as const] : []),
    ];
    if (kinds.join() !== this.fileKinds.join()) this.fileKinds = kinds;
    // Files turned off while their view is open, and no file of the client: back to the week.
    if (this.currentView === 'files' && !this.filesEnabled) this.setView('week');
  }

  /**
   * Calendar check 2026-12-25 (S27): the « Fichiers » view offers « Importer un PDF / Excel » for the kinds listed that
   * the coach (or the assistant) may change; it opens the import window of the client profile. Before, the view had no
   * action at all. A new list only when it changes (the files list reads it).
   */
  get importKinds(): ('WORKOUT' | 'NUTRITION')[] {
    const kinds = this.enabledFileKinds.filter((kind) => this.canWrite(kind === 'WORKOUT' ? 'workout' : 'nutrition'));
    if (!this.cachedImportKinds || kinds.join() !== this.cachedImportKinds.join()) this.cachedImportKinds = kinds;
    return this.cachedImportKinds;
  }
  private cachedImportKinds: ('WORKOUT' | 'NUTRITION')[] | null = null;
  /** The only action of the files list here: the import (the rest is done in the client profile). */
  readonly fileListActions: ProgramFileActionType[] = ['import'];
  currentDate = new Date();
  /** The week by default (lot C): what the client did shows best day by day. */
  currentView: CalendarViewMode = 'week';
  calendarType: CalendarType = 'workout';
  selectedClient: string = '';
  /* Affectation (backlog-programmes.md A5/A6): what changes on the client's calendar before a program is created. */
  programSchedule = injectService(ProgramScheduleService);
  createProgramPreviews: Record<string, ClientSchedulePreview> = {};
  createProgramChecking = false;
  createProgramConfirmRows: AssignConfirmRow[] | null = null;
  private createProgramConfirmed = false;
  private cachedCalendarClientIds: string[] = [];

  /** The selected client as a stable list for the schedule (a new array at each check would ask the server again). */
  get calendarClientIds(): string[] {
    const id = this.selectedClient ? String(this.selectedClient) : '';
    if ((this.cachedCalendarClientIds[0] || '') !== id) this.cachedCalendarClientIds = id ? [id] : [];
    return this.cachedCalendarClientIds;
  }

  coachId: string | null = sessionStorage.getItem('userId');
  private toast = injectService(ToastService);
  private destroyRef = injectService(DestroyRef);
  private tasksApi = injectService(ClientTasksService);
  private confirmDialog = injectService(ConfirmDialogService);
  private assignmentsApi = injectService(AssignmentsApiService);
  private formsApi = injectService(FormsApiService);

  showCreateProgramModal = false;
  createProgramName = '';
  createProgramDurationWeeks = DEFAULT_PROGRAM_WEEKS;
  createProgramStartDate = '';
  /** The same choices as Réglages › « Durée d'un nouveau programme », so the coach's length is always one of them. */
  readonly createProgramDurationOptions = PROGRAM_WEEK_CHOICES;
  createProgramSaving = false;
  /** A nutrition program created here: its kind (full meal plan, targets of the day, targets per meal), as in the library. */
  createProgramKind: NutritionPlanKind = 'FOODS';

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  workoutPrograms: any[] = [];
  nutritionPrograms: NutritionProgram[] = [];
  clients: Client[] = [];
  /** PDF / Excel programs of the client, by type (K4). */
  workoutFiles: CalendarFile[] = [];
  nutritionFiles: CalendarFile[] = [];
  private workoutRanges: PlanRange[] = [];
  private nutritionRanges: PlanRange[] = [];

  /** What the screen shows, computed when the data, the period or the type change (not at each check). */
  monthWeeks: CalendarWeek[] = [];
  weekPlan: WeekPlan | null = null;
  /** The day open under the week (« Ce jour-là »), and what it shows; in the day view, that day. */
  selectedDate: string | null = null;
  dayDetail: DayDetail | null = null;
  /** The panel shows only the subject of the row clicked in the week (its card, its chip); null: the whole day. */
  dayFocus: DaySubject | null = null;
  /** The month shows the subjects the coach chose (everything at once is too much to read); kept on this browser. */
  monthShow: DaySubject[] = this.readMonthShow();
  readonly monthSubjects: { key: DaySubject; icon: string; label: string }[] = ([
    { key: 'workout', icon: 'fitness_center', label: 'CALENDAR_ROW_WORKOUT' },
    { key: 'nutrition', icon: 'restaurant', label: 'CALENDAR_ROW_NUTRITION' },
    { key: 'tasks', icon: 'checklist', label: 'CALENDAR_ROW_TASKS' },
    { key: 'checkins', icon: 'assignment', label: 'CALENDAR_ROW_CHECKINS' },
  ] as { key: DaySubject; icon: string; label: string }[]).filter((subject) => this.readsSubject(subject.key));
  /** A phone-sized window (under 768 px): the month is compact, the day touched shows under it; the week is a list. */
  narrow = false;
  /** The month on a narrow window: the day touched, its cards under the month. */
  monthDay: CalendarDay | null = null;
  /** « Décaler la suite » of a program, from the day panel (the window of the client's tabs). */
  shiftTarget: { kind: 'WORKOUT' | 'NUTRITION'; item: OverviewItem } | null = null;
  /** « Retirer ce programme » from the day panel: the client tab's window, then the same removal (CC-25). */
  removeTarget: { kind: CalendarType; item: OverviewItem } | null = null;
  removing = false;
  /** The file under the mouse: all its pieces light up, it reads as one program. */
  hoveredFileId: string | null = null;
  private itemsByDate = new Map<string, (WorkoutProgram | NutritionProgram)[]>();
  private workoutByDate = new Map<string, WorkoutProgram[]>();
  private nutritionByDate = new Map<string, NutritionProgram[]>();
  private tasksByDate = new Map<string, TaskCalendarItem[]>();
  private checkInsByDate = new Map<string, CalendarCheckIn[]>();
  private placeRestored = false;

  @Input() embeddedClientId: string | null = null;
  @Input() embeddedCoachId: string | null = null;
  /** The client's name inside their profile (the calendar has no list of clients there). */
  @Input() embeddedClientName = '';
  /** The client's photo inside their profile: shown next to what they wrote (notes as messages). */
  @Input() embeddedClientPhoto = '';
  @Input() hideClientFilter = false;
  /** A file band clicked: the client profile opens it as its tab does. Alone, the calendar opens it itself. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  @Output() openFile = new EventEmitter<{ type: CalendarType; programId: string; plan: any }>();
  /**
   * From the day panel, inside the client profile: its Discussion tab, or the window of a check-in's answers; from the
   * « Fichiers » view (S27): the profile's import window of that kind.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  @Output() profileAction = new EventEmitter<{ type: 'chat' } | { type: 'checkins' } | { type: 'checkin'; assignment: any }
    | { type: 'import'; kind: CalendarType }>();

  /** Opened from a client's tab (« Voir le suivi »): that calendar (workout or nutrition), on the month of that day. */
  @Input() set focus(value: { type: CalendarType; date?: string | null } | null) {
    if (!value) return;
    this.placeRestored = true;
    if (value.type !== this.calendarType) this.setCalendarType(value.type);
    if (value.date) {
      const [year, month, day] = value.date.slice(0, 10).split('-').map(Number);
      if (year && month && day) {
        this.currentDate = new Date(year, month - 1, day);
        this.showPeriod();
      }
    }
  }

  constructor(
    private workoutService: WorkoutService,
    private nutritionService: NutritionService,
    private clientService: ClientService,
    private router: Router,
    private coachSettingsService: CoachSettingsService,
    private translate: TranslateService,
    private profileCache: ClientProfileCacheService,
    private chatService: ChatService,
  ) {}

  ngOnInit(): void {
    // Files are drawn once the settings are known: a coach without files never sees them flash (K4).
    const applySettings = () => {
      this.workoutFileEnabled = this.coachSettingsService.shouldUseWorkoutFiles();
      this.nutritionFileEnabled = this.coachSettingsService.shouldUseNutritionFiles();
      this.settingsKnown = true;
      this.refreshFileKinds();
      this.updateMonthGrid();
    };
    this.coachSettingsService.loadConfig(this.embedded).subscribe({ next: applySettings, error: applySettings });
    if (this.embeddedCoachId) {
      this.coachId = this.embeddedCoachId;
    }

    if (this.embeddedClientId) {
      this.selectedClient = this.embeddedClientId;
    }

    this.restorePlace();
    // From the menu: the client seen last time (the calendar opened on « Choisir un client » at every visit).
    if (!this.embeddedClientId && !this.hideClientFilter && !this.selectedClient) this.selectedClient = this.lastClient();
    this.loadCalendar();
    if (!this.hideClientFilter) {
      this.getClients();
    }
    // A program assigned, moved or shifted from a tab: the calendar reads its months again.
    this.programSchedule.changed$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.refreshCalendar());
    // A phone-sized window: the compact month and the week as a list (CC-24).
    const media = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(max-width: 767px)') : null;
    if (media) {
      this.narrow = media.matches;
      const onChange = (event: MediaQueryListEvent) => {
        this.narrow = event.matches;
        this.updateMonthGrid();
      };
      media.addEventListener('change', onChange);
      this.destroyRef.onDestroy(() => media.removeEventListener('change', onChange));
    }
    // A large screen: the day of the week opens on the right side, next to the week (not under it).
    const large = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(min-width: 1200px)') : null;
    if (large) {
      this.wide = large.matches;
      const onLarge = (event: MediaQueryListEvent) => (this.wide = event.matches);
      large.addEventListener('change', onLarge);
      this.destroyRef.onDestroy(() => large.removeEventListener('change', onLarge));
    }
    // S20: back on the browser tab after a while, the period shown is read again (no reload of the page needed).
    if (typeof document !== 'undefined') {
      const onVisibility = () => this.onVisibilityChange(document.visibilityState !== 'hidden');
      document.addEventListener('visibilitychange', onVisibility);
      this.destroyRef.onDestroy(() => document.removeEventListener('visibilitychange', onVisibility));
    }
    // The page left while a day's report is open: the page behind scrolls again.
    this.destroyRef.onDestroy(() => this.closeReport());
    this.countHelpVisit();
  }

  /** When the browser tab was hidden (S20), null while it is shown. */
  private hiddenSince: number | null = null;

  /**
   * Calendar check 2026-12-25 (S20): the calendar stayed open in a hidden tab (the client trained at noon, the card still
   * said « Aujourd'hui »). Back after {@link CALENDAR_STALE_AFTER_MS}, the months shown are read again the way a change
   * reads them: the screen keeps what it shows until they arrive (thin bar), one error box or message at most, and
   * nothing is read while the first load is still on its way.
   */
  onVisibilityChange(visible: boolean, now: number = Date.now()): void {
    if (!visible) {
      if (this.hiddenSince == null) this.hiddenSince = now;
      return;
    }
    const since = this.hiddenSince;
    this.hiddenSince = null;
    if (since == null || now - since < CALENDAR_STALE_AFTER_MS) return;
    if (!this.selectedClient || this.selectedClient === 'all' || !this.programsLoaded) return;
    this.refreshCalendar();
  }

  /** A screen of 1200 px or more (the side panel fits next to the week). */
  wide = false;

  /** The day panel of the week on the right side (large screen); elsewhere it stays under the week. */
  get sidePanel(): boolean {
    return this.wide && !this.narrow && this.currentView === 'week' && !!this.dayDetail;
  }

  /** Échap closes the side panel (not while one of its windows is open: Échap closes that window). */
  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.report) {
      this.closeReport();
      return;
    }
    if (this.clientMenuOpen) {
      this.closeClientMenu();
      return;
    }
    if (this.addChoice) {
      this.addChoice = null;
      return;
    }
    if (this.cardMenu || this.pick || this.copyWeekMenu) {
      this.cardMenu = null;
      this.pick = null;
      this.copyWeekMenu = false;
      return;
    }
    if (this.sidePanel && !this.checkInAsking && !this.removeTarget && !this.shiftTarget && !this.copyWeek && !this.libraryAssign && !this.showCreateProgramModal) {
      this.closeDay();
    }
  }

  /* ---- The same actions as the editors' calendar and the client's profile (shared/program-calendar) ---- */

  /** The ⋮ of a card open (its day and kind). */
  cardMenu: { kind: CalendarType; item: WorkoutProgram | NutritionProgram } | null = null;
  /** A workout day picked for « Déplacer », « Copier vers… » or « Copier un jour ici »: the next card clicked is the other day. */
  pick: { mode: 'MOVE' | 'COPY_TO' | 'COPY_FROM'; kind: CalendarType; item: WorkoutProgram | NutritionProgram } | null = null;

  @HostListener('document:click')
  closeCardMenu(): void {
    this.cardMenu = null;
    this.copyWeekMenu = false;
    this.clientMenuOpen = false;
  }

  private outletKind(kind: CalendarType, item: WorkoutProgram | NutritionProgram): DayOutletKind {
    if (kind === 'workout') return 'workout';
    const planKind = (item as NutritionProgram).planKind;
    return planKind === 'DAY_MACROS' ? 'macro-day' : planKind === 'MEAL_MACROS' ? 'macro-plan' : 'full-plan';
  }

  /** The day's window over this calendar (the editor's day, as everywhere); the calendar is read again after a save. */
  openDayWindow(kind: CalendarType, item: WorkoutProgram | NutritionProgram): void {
    if (!item.programId || !item.dayNumber || !this.selectedClient) return;
    openDayOutlet(this.router, this.outletKind(kind, item), this.selectedClient, item.programId, item.dayNumber);
  }

  /**
   * A click on a card: its window (a past nutrition day: its report in the day panel; a workout done or past: what the
   * client did, 2026-12-30); while picking: the other day.
   */
  onCardClick(kind: CalendarType, date: string, item: WorkoutProgram | NutritionProgram): void {
    if (this.pick) {
      this.pickDay(kind, item);
      return;
    }
    if (!item.programId || (kind === 'nutrition' && date < this.ruleToday)) {
      this.showDay(date, kind);
      return;
    }
    if (kind === 'workout' && this.opensReport(item as WorkoutProgram)) {
      this.openReport(item as WorkoutProgram);
      return;
    }
    this.openDayWindow(kind, item);
  }

  /* ---- A workout done or past: what the client did (2026-12-30) ---- */

  /**
   * The window of what the client did that day (the profile's « Suivi » window): their note, the note and the feeling of
   * each exercise, planned / done, the duration, « Répondre », « Féliciter ». {@code item}: the card, for « Voir dans
   * l'éditeur ». Before, the card opened the editor, which shows none of the client's words.
   */
  report: { item: WorkoutProgram; loading: boolean; notice: string | null; workout: WorkoutActivity | null } | null = null;
  private reportRead = 0;

  /** A workout day the client did (or started), or one already past: its card opens what the client did. */
  opensReport(item: WorkoutProgram): boolean {
    if (!item.programId || item.restDay || item.emptyDay) return false;
    return !!item.done || (!!item.date && item.date < this.ruleToday);
  }

  /** The program is read whole (the calendar reads only a part of each day), then the day found in it. */
  openReport(item: WorkoutProgram): void {
    if (!item.programId) return;
    this.cardMenu = null;
    this.report = { item, loading: true, notice: null, workout: null };
    this.lockReportScroll(true);
    const read = ++this.reportRead;
    const dayNumber = Number(item.dayNumber || 1);
    const week = Math.ceil(dayNumber / 7);
    const inWeek = ((dayNumber - 1) % 7) + 1;
    this.workoutService.getWorkoutById(item.programId, true, true).subscribe({
      next: (plan) => {
        if (read !== this.reportRead || !this.report) return; // closed, or another day asked meanwhile
        const days = buildWorkoutActivities([plan]);
        const workout = days.find((day) => !!item.id && day.id === item.id)
          || days.find((day) => day.week === week && day.dayInWeek === inWeek) || null;
        if (!workout) {
          // Nothing to show (a day the report leaves out): the editor, as before.
          this.closeReport();
          this.openDayWindow('workout', item);
          return;
        }
        this.report = { ...this.report, loading: false, workout };
      },
      error: () => {
        if (read !== this.reportRead || !this.report) return;
        this.report = { ...this.report, loading: false, notice: 'CLIENT_PROGRAMS.DAY_PREVIEW_FAILED' };
      },
    });
  }

  closeReport(): void {
    if (!this.report) return;
    this.report = null;
    this.reportRead++;
    this.lockReportScroll(false);
  }

  /** « Voir dans l'éditeur »: the day's window, as the card opened it before. */
  reportToEditor(): void {
    const item = this.report?.item;
    this.closeReport();
    if (item) this.openDayWindow('workout', item);
  }

  /** « Envoyer un message »: the chat over the calendar. */
  reportMessage(): void {
    this.closeReport();
    this.messageClient();
  }

  /** « Répondre » under a note: the chat over the calendar, the client's words quoted in the field. */
  reportReply(draft: string): void {
    this.closeReport();
    if (this.selectedClient) this.chatService.openPanelWithClient(String(this.selectedClient), draft);
  }

  /** While the window is open, the page behind does not scroll. */
  private lockReportScroll(locked: boolean): void {
    document.body.style.overflow = locked ? 'hidden' : '';
  }

  /**
   * Calendar check 2026-12-25 (S4): the day panel is drawn in the week and day views only; in the month, the day
   * opens in the day view (as a click on its cell). Before, « Voir la journée » and a past nutrition card did nothing.
   */
  private showDay(date: string, focus: DaySubject | null): void {
    if (this.currentView === 'month') this.openDayView(date);
    else this.selectDay(date, focus);
  }

  toggleCardMenu(kind: CalendarType, item: WorkoutProgram | NutritionProgram, event: Event): void {
    event.stopPropagation();
    this.cardMenu = this.isMenuOpen(item) ? null : { kind, item };
  }

  /** The day panel builds its days again on each display: a day is known by its id and date. */
  private sameDay(a: { id?: string; date?: string } | null | undefined, b: { id?: string; date?: string }): boolean {
    return !!a && a.id === b.id && a.date === b.date;
  }

  isMenuOpen(item: WorkoutProgram | NutritionProgram): boolean {
    return this.sameDay(this.cardMenu?.item, item);
  }

  /** The ⋮ of a card: the same as the client's profile (moves and copies saved at once, with « Annuler »). */
  cardMenuItems(kind: CalendarType, item: WorkoutProgram | NutritionProgram, inDay = false): { type: string; label: string; icon: string; danger?: boolean }[] {
    const t = (key: string) => this.translate.instant(`CLIENT_PROGRAMS.${key}`);
    const items: { type: string; label: string; icon: string; danger?: boolean }[] = [];
    if (!item.programId) return items;
    const empty = !!(item as { emptyDay?: boolean }).emptyDay;
    if (!this.canWrite(kind)) {
      // Read only (team space): the day opens to be read, nothing moves.
      if (!inDay && !empty) items.push({ type: 'edit', label: this.ht('Open the day', 'Ouvrir le jour'), icon: 'visibility' });
      if (!inDay) items.push({ type: 'day', label: this.ht('See the day', 'Voir la journée'), icon: 'calendar_view_day' });
      return items;
    }
    items.push({ type: 'edit', label: kind === 'workout' ? t(empty ? 'DAY_CREATE' : 'DAY_EDIT') : (empty ? this.ht('Fill the day', 'Remplir le jour') : this.ht('Edit the day', 'Modifier le jour')), icon: 'edit' });
    // The same quick changes for a workout and a nutrition day (a free day is the rest day of nutrition).
    const changeable = !this.isLocked(kind, item);
    if (empty && changeable) {
      items.push({ type: 'copyHere', label: t('DAY_COPY_HERE'), icon: 'content_copy' });
      items.push(kind === 'workout'
        ? { type: 'rest', label: t('DAY_SET_REST'), icon: 'bedtime' }
        : { type: 'rest', label: this.ht('Make it a free day', 'Mettre en jour libre'), icon: 'flag' });
    } else if (!empty && changeable) {
      items.push({ type: 'move', label: t('DAY_MOVE'), icon: 'open_with' });
      items.push({ type: 'copyTo', label: t('DAY_COPY_TO'), icon: 'content_copy' });
    } else if (!empty) {
      items.push({ type: 'copyTo', label: t('DAY_COPY_TO'), icon: 'content_copy' });
    }
    items.push({ type: 'day', label: this.ht('See the day', 'Voir la journée'), icon: 'calendar_view_day' });
    // 2026-12-29: « Retirer ce programme » right here, the same last line as in the « Programmes » tabs (⋮ → Retirer →
    // confirm). A program the client already followed gets « Arrêter aujourd'hui » in the window instead.
    items.push({ type: 'remove', label: t(kind === 'workout' ? 'REMOVE_PROGRAM' : 'REMOVE_PLAN'), icon: 'delete_outline', danger: true });
    // In the day panel: « Ouvrir dans l'éditeur » is already its main button, the day is the one shown, and
    // « Retirer ce programme » is its red button.
    return inDay ? items.filter((entry) => entry.type !== 'edit' && entry.type !== 'day' && entry.type !== 'remove') : items;
  }

  cardAction(type: string, kind: CalendarType, date: string, item: WorkoutProgram | NutritionProgram): void {
    this.cardMenu = null;
    switch (type) {
      case 'edit': this.openDayWindow(kind, item); break;
      case 'day': this.showDay(date, kind); break;
      case 'move': this.startPick('MOVE', kind, item, date); break;
      case 'copyTo': this.startPick('COPY_TO', kind, item, date); break;
      case 'copyHere': this.startPick('COPY_FROM', kind, item, date); break;
      case 'rest': this.restDay(kind, item); break;
      case 'remove': this.removeFrom(kind, item); break;
    }
  }

  /** The other day is chosen on a week (or the month): from the day view, its week opens, the panel closes. */
  private startPick(mode: 'MOVE' | 'COPY_TO' | 'COPY_FROM', kind: CalendarType, item: WorkoutProgram | NutritionProgram, date: string): void {
    if (this.currentView === 'day') {
      const parsed = this.parseCalendarDate(date);
      if (parsed) this.currentDate = parsed;
      this.setView('week');
    }
    if (this.sidePanel) this.closeDay();
    this.pick = { mode, kind, item };
  }

  get pickText(): string {
    switch (this.pick?.mode) {
      case 'MOVE': return this.pick?.kind === 'nutrition'
        ? this.ht('Click the day where this day goes (Escape: cancel).', 'Cliquez sur le jour où mettre ce jour (Échap : annuler).')
        : this.ht('Click the day where the workout goes (Escape: cancel).', 'Cliquez sur le jour où mettre la séance (Échap : annuler).');
      case 'COPY_TO': return this.ht('Click the empty day to copy it to (Escape: cancel).', 'Cliquez sur le jour vide où la copier (Échap : annuler).');
      case 'COPY_FROM': return this.ht('Click the day to copy here (Escape: cancel).', 'Cliquez sur le jour à copier ici (Échap : annuler).');
      default: return '';
    }
  }

  /** While picking: can this day be chosen (same program; past or started days do not change)? */
  isPickTarget(item: WorkoutProgram | NutritionProgram, kind: CalendarType = 'workout'): boolean {
    const pick = this.pick;
    if (!pick || kind !== pick.kind || this.sameDay(pick.item, item) || item.programId !== pick.item.programId) return false;
    switch (pick.mode) {
      case 'MOVE': return !this.isLocked(kind, item);
      case 'COPY_TO': return !!item.emptyDay && !this.isLocked(kind, item);
      case 'COPY_FROM': return !item.emptyDay;
    }
  }

  pickState(item: WorkoutProgram | NutritionProgram, kind: CalendarType = 'workout'): 'target' | 'source' | 'dim' | null {
    if (!this.pick) return null;
    if (kind === this.pick.kind && this.sameDay(this.pick.item, item)) return 'source';
    return this.isPickTarget(item, kind) ? 'target' : 'dim';
  }

  private pickDay(kind: CalendarType, target: WorkoutProgram | NutritionProgram): void {
    const pick = this.pick;
    if (!pick || !this.isPickTarget(target, kind) || !pick.item.programId) return;
    this.pick = null;
    const date = (value: string) => (this.parseCalendarDate(value) || new Date())
      .toLocaleDateString(this.calendarLocale, { weekday: 'long', day: 'numeric', month: 'long' });
    if (pick.mode === 'MOVE') {
      this.movingDay = true;
      this.programSchedule.swapDays(pick.item.programId, this.dayIdOf(kind, pick.item), this.dayIdOf(kind, target))
        .pipe(finalize(() => (this.movingDay = false)))
        .subscribe({
          next: (result) => {
            const title = target.emptyDay
              ? this.translate.instant('CALENDAR_DAY_MOVED', { date: date(target.date) })
              : this.translate.instant('CALENDAR_DAYS_SWAPPED', { first: date(pick.item.date), second: date(target.date) });
            const details = result.restedDayId ? [this.translate.instant('CALENDAR_LEFT_REST', { date: date(pick.item.date) })] : [];
            this.programSchedule.announceCalendarChange(result.undoId, title, details);
          },
          error: (err) => this.toast.error(this.calendarChangeError(err)),
        });
      return;
    }
    const copy = pick.mode === 'COPY_TO'
      ? { from: pick.item.dayNumber!, to: target.dayNumber! }
      : { from: target.dayNumber!, to: pick.item.dayNumber! };
    const to = pick.mode === 'COPY_TO' ? target : pick.item;
    this.programSchedule.copyDays(pick.item.programId, [copy]).subscribe({
      next: (result) => {
        if (!result.copied.length) {
          this.toast.error(this.translate.instant('CALENDAR_CHANGE_ERROR'));
          return;
        }
        this.programSchedule.announceCalendarChange(result.undoId,
          this.translate.instant('CLIENT_PROGRAMS.COPIED_TO', { date: date(to.date) }));
      },
      error: (err) => this.toast.error(this.calendarChangeError(err)),
    });
  }

  /** « Jour de repos » of an empty day, saved at once (with « Annuler »). */
  private restDay(kind: CalendarType, item: WorkoutProgram | NutritionProgram): void {
    if (!item.programId || !item.dayNumber) return;
    this.programSchedule.restDays(item.programId, [item.dayNumber]).subscribe({
      next: (result) => {
        if (!result.rested.length) {
          this.toast.error(this.translate.instant('CLIENT_PROGRAMS.REST_NOTHING'));
          return;
        }
        const when = (this.parseCalendarDate(item.date) || new Date())
          .toLocaleDateString(this.calendarLocale, { weekday: 'long', day: 'numeric', month: 'long' });
        this.programSchedule.announceCalendarChange(result.undoId, kind === 'workout'
          ? this.translate.instant('CLIENT_PROGRAMS.RESTED_ONE', { date: when })
          : this.ht(`${when} is a free day`, `Le ${when} est un jour libre`));
      },
      error: (err) => this.toast.error(this.calendarChangeError(err)),
    });
  }

  /* ---- The help (drag hint, legend of the symbols): shown the first 3 visits, then behind a « ? » button. ---- */

  helpOpen = true;

  private countHelpVisit(): void {
    try {
      const visits = Number(localStorage.getItem('yo-coach.calendar-visits')) || 0;
      localStorage.setItem('yo-coach.calendar-visits', String(visits + 1));
      this.helpOpen = visits < 3;
    } catch {
      // No storage: the help stays shown.
    }
  }

  toggleHelp(): void {
    this.helpOpen = !this.helpOpen;
  }

  /** « Aujourd'hui »: the period of the view that holds today (the client's day, as the rules: S7). */
  goToday(): void {
    this.currentDate = this.parseCalendarDate(this.ruleToday) || new Date();
    this.showPeriod();
  }

  /** Today is already on the screen: « Aujourd'hui » has nothing to do. */
  get showsToday(): boolean {
    const today = this.ruleToday;
    if (this.currentView === 'day') return this.currentDayString === today;
    if (this.currentView === 'week') return this.getWeekDates().some((date) => this.formatDateToYYYYMMDD(date) === today);
    return this.monthKey(this.currentDate) === today.slice(0, 7);
  }

  goBack(): void { goBackInApp('/coach-dashboard'); }

  /** Before an editor opens: its « Retour » comes back to this month, type and view. */
  private rememberPlace(): void {
    try {
      sessionStorage.setItem(CALENDAR_PLACE_KEY, JSON.stringify({
        client: this.selectedClient,
        type: this.calendarType,
        view: this.currentView,
        date: this.formatDateToYYYYMMDD(this.currentDate),
        at: Date.now(),
      }));
    } catch {
      // No storage: the calendar opens on today.
    }
  }

  /** Back from an editor (within 30 minutes): the same place. A tab's « Voir le suivi » wins (focus). */
  private restorePlace(): void {
    let place: { client?: string; type?: CalendarType; view?: CalendarViewMode; date?: string; at?: number } | null = null;
    try {
      place = JSON.parse(sessionStorage.getItem(CALENDAR_PLACE_KEY) || 'null');
      sessionStorage.removeItem(CALENDAR_PLACE_KEY);
    } catch {
      return;
    }
    if (this.placeRestored || !place?.client || !place.at || Date.now() - place.at > 30 * 60000) return;
    if (this.embeddedClientId ? place.client !== this.embeddedClientId : !!this.selectedClient) return;
    this.placeRestored = true;
    this.selectedClient = place.client;
    if (place.type === 'workout' || place.type === 'nutrition') this.calendarType = place.type;
    // « Fichiers » too (S27: back from the profile's import); files turned off meanwhile: the settings bring the week.
    if (place.view === 'month' || place.view === 'week' || place.view === 'day' || place.view === 'files') this.currentView = place.view;
    const [year, month, day] = String(place.date || '').split('-').map(Number);
    if (year && month && day) this.currentDate = new Date(year, month - 1, day);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['embeddedCoachId'] && this.embeddedCoachId) {
      this.coachId = this.embeddedCoachId;
    }

    // The first value is loaded by ngOnInit: loading it here too read every month twice.
    if (changes['embeddedClientId'] && !changes['embeddedClientId'].firstChange) {
      this.selectedClient = this.embeddedClientId || '';
      this.loadCalendar();
    }
  }

  onClientChange(clientId: string): void {
    this.selectedClient = clientId;
    this.rememberClient(clientId);
    this.loadCalendar();
  }

  /* ---- The client seen last time in the calendar of the menu, kept in this browser (one per coach). ---- */

  private get lastClientKey(): string {
    return `yo-coach.calendar-client.${this.coachId || ''}`;
  }

  private lastClient(): string {
    try {
      return localStorage.getItem(this.lastClientKey) || '';
    } catch {
      return '';
    }
  }

  private rememberClient(clientId: string): void {
    if (this.embeddedClientId || this.hideClientFilter) return;
    try {
      if (clientId) localStorage.setItem(this.lastClientKey, clientId);
      else localStorage.removeItem(this.lastClientKey);
    } catch {
      // No storage: the calendar opens on « Choisir un client ».
    }
  }

  getClients(): void {
    this.clientService
      .getListClientsByCoachWithoutPagination(this.coachId)
      .subscribe({
        next: (res) => {
          // Active clients only (backlog-programmes.md A1): the calendar creates programs for the one selected.
          this.clients = (res || [])
            .filter((client: any) => (client?.clientStatus ?? 'ACTIVE') === 'ACTIVE')
            // A → Z: the cards of the empty page, the menu and ‹ › follow this order.
            .sort((a: Client, b: Client) => this.clientName(a).localeCompare(this.clientName(b), undefined, { sensitivity: 'base' }));
          this.clientsLoaded = true;
          // The client kept from last time is gone (archived, another coach): back to « Choisir un client ».
          if (!this.embeddedClientId && this.selectedClient && !this.clients.some((client) => client.id === this.selectedClient)) {
            this.onClientChange('');
          } else if (this.selectedClient) {
            this.rememberClient(this.selectedClient);
          }
        },
        error: (err) => {
          console.error('Error loading clients', err);
          this.clientsLoaded = true;
        },
      });
  }

  /* ---- Choosing the client (the calendar of the menu): cards on the empty page, a menu with search and photos, ‹ ›. ---- */

  /** The list of clients arrived (the empty page says « Chargement… » before). */
  clientsLoaded = false;
  /** « Inviter un client » of the empty page (no client yet). */
  showAddClient = false;

  /** The invite window closed: read the clients again (one may have joined meanwhile). */
  onAddClientClosed(): void {
    this.showAddClient = false;
    this.getClients();
  }
  clientMenuOpen = false;
  /** The search typed in the menu or above the cards. */
  clientQuery = '';

  /** The clients whose name or email holds the search (all of them without one). */
  get filteredClients(): Client[] {
    const query = this.normalize(this.clientQuery);
    if (!query) return this.clients;
    return this.clients.filter((client) => this.normalize(`${this.clientName(client)} ${client.email || ''}`).includes(query));
  }

  /** « Sami » finds « Sâmi »: no case, no accents. */
  private normalize(text: string): string {
    return (text || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
  }

  clientName(client: Client): string {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return displayFullName(client?.firstName, client?.lastName) || displayName((client as any)?.name) || client?.email || '';
  }

  /** A client's photo, '' when none or broken (the initials show instead). */
  clientPhotoOf(client: Client): string {
    const url = String(client?.avatarUrl || client?.image || '').trim();
    return url && url.toLowerCase() !== 'not found' && !this.failedPhotos.has(url) ? url : '';
  }

  clientInitialsOf(client: Client): string {
    return this.clientName(client)
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join('') || '?';
  }

  get selectedClientRecord(): Client | undefined {
    return this.clients.find((client) => client.id === this.selectedClient);
  }

  toggleClientMenu(event: Event): void {
    event.stopPropagation();
    this.cardMenu = null;
    this.copyWeekMenu = false;
    this.clientMenuOpen = !this.clientMenuOpen;
    this.clientQuery = '';
    // The search field takes the keyboard at once: the coach types the first letters.
    if (this.clientMenuOpen) setTimeout(() => (document.querySelector('.client-picker__search') as HTMLInputElement | null)?.focus());
  }

  closeClientMenu(): void {
    this.clientMenuOpen = false;
    this.clientQuery = '';
  }

  chooseClient(client: Client): void {
    this.closeClientMenu();
    if (!client?.id || client.id === this.selectedClient) return;
    this.onClientChange(client.id);
  }

  /** Enter in a search field: the first client found. */
  chooseFirstFound(): void {
    const first = this.filteredClients[0];
    if (first) this.chooseClient(first);
  }

  /** ‹ › next to the client: the one before / after in the list (from the last one back to the first). */
  stepClient(step: -1 | 1): void {
    const count = this.clients.length;
    if (count < 2) return;
    const index = this.clients.findIndex((client) => client.id === this.selectedClient);
    const next = this.clients[(index + step + count) % count];
    if (next) this.chooseClient(next);
  }

  trackClient(_: number, client: Client): string | undefined {
    return client.id;
  }

  /* ---- Reading by month (backlog-programmes.md, calendar lot B): the months on the screen, then the month before and
          the month after in the background (the next click shows at once). Both types come in one read. ---- */

  /** The months read, the ones being read, the plans read by id; `readGeneration` drops the answers of an old client. */
  private monthsRead = new Set<string>();
  private monthsReading = new Set<string>();
  /** Months whose read failed: not read again in the background (no loop), only when shown again or « Réessayer ». */
  private monthsFailed = new Set<string>();
  /**
   * Calendar check 2026-12-25 (S6): months whose tasks could not be read. They are not counted as read (shown later,
   * they are read again: the Tasks row stayed empty without a word) and not read again in the background (no loop).
   */
  private tasksFailed = new Set<string>();
  /**
   * Calendar check 2026-12-25 (S6): a month on the screen could not be read. The grid keeps an error box with
   * « Réessayer » and offers no « + »: an empty grid read as « no program » and the coach could create a second one.
   */
  periodFailed = false;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private workoutPlansById = new Map<string, any>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private mealPlansById = new Map<string, any>();
  /** The tasks and habits, and the check-ins, of each month read (lot C). */
  private tasksByMonth = new Map<string, TaskCalendarItem[]>();
  private checkInsByMonth = new Map<string, CalendarCheckIn[]>();
  private readGeneration = 0;
  /**
   * While the same client's months are read again (after a change): the new plans go here, and the screen keeps the
   * old ones until every month on the screen has arrived (no blank calendar, no blink).
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private freshPlans: { workout: Map<string, any>; meal: Map<string, any> } | null = null;
  /** A month on the screen is being read (after the first one): a thin bar says it, the grid stays. */
  periodLoading = false;
  /** The error message of the tasks shown now (one at most; the calendar's own error is a box in the grid, S6). */
  private tasksErrorToast: string | null = null;

  /** Everything again from the server, screen emptied first: another client (or the first load). */
  loadCalendar(): void {
    this.freshPlans = null;
    this.readGeneration++;
    this.monthsRead.clear();
    this.monthsReading.clear();
    this.monthsFailed.clear();
    this.tasksFailed.clear();
    // Another client: their own day comes with the first read (S7); the computer's day until then.
    this.serverToday = null;
    this.workoutPlansById.clear();
    this.mealPlansById.clear();
    this.tasksByMonth.clear();
    this.checkInsByMonth.clear();
    const hasClient = !!this.selectedClient && this.selectedClient !== 'all';
    this.workoutsLoaded = this.nutritionLoaded = !hasClient;
    this.applyPlans();
    this.readPeriod();
  }

  /**
   * The same client, after a change made here or elsewhere: every month is read again, but the screen keeps what it
   * shows until the new data of its months has arrived (the thin bar says it is reading).
   */
  refreshCalendar(): void {
    if (!this.selectedClient || this.selectedClient === 'all' || !this.programsLoaded) {
      this.loadCalendar();
      return;
    }
    this.readGeneration++;
    this.monthsRead.clear();
    this.monthsReading.clear();
    this.monthsFailed.clear();
    this.tasksFailed.clear();
    this.freshPlans = { workout: new Map(), meal: new Map() };
    this.readPeriod();
  }

  /** The screen changed (period or view): the months it shows are read if they are not yet. */
  private showPeriod(): void {
    this.updateMonthGrid();
    this.readPeriod();
  }

  private readPeriod(): void {
    if (!this.selectedClient || this.selectedClient === 'all') {
      this.periodLoading = false;
      return;
    }
    const missing = this.monthsOnScreen().filter((month) => !this.monthsRead.has(month));
    this.periodLoading = missing.length > 0;
    if (missing.length) missing.forEach((month) => this.readMonth(month));
    else this.readNeighbours();
    this.checkPeriodFailed();
  }

  /** S6: a month on the screen failed (a month read again is not failed while it is being read). */
  private checkPeriodFailed(): void {
    this.periodFailed = this.monthsOnScreen().some((month) => this.monthsFailed.has(month));
  }

  /** The month of the view (month and day views), or the one or two months of the week. */
  private monthsOnScreen(): string[] {
    const dates = this.currentView === 'week' ? [this.getWeekDates()[0], this.getWeekDates()[6]] : [this.currentDate];
    return [...new Set(dates.map((date) => this.monthKey(date)))];
  }

  private monthKey(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  }

  private readNeighbours(): void {
    const year = this.currentDate.getFullYear();
    const month = this.currentDate.getMonth();
    [new Date(year, month - 1, 1), new Date(year, month + 1, 1)].forEach((date) => this.readMonth(this.monthKey(date), true));
  }

  private readMonth(month: string, neighbour = false): void {
    if (this.monthsRead.has(month) || this.monthsReading.has(month)) return;
    if (neighbour && (this.monthsFailed.has(month) || this.tasksFailed.has(month))) return;
    // Read again (shown, or « Réessayer »): not failed while it is being read, its error box goes away (S6).
    this.monthsFailed.delete(month);
    this.tasksFailed.delete(month);
    this.monthsReading.add(month);
    const generation = this.readGeneration;
    const [year, monthNumber] = month.split('-').map(Number);
    const from = `${month}-01`;
    const to = this.formatDateToYYYYMMDD(new Date(year, monthNumber, 0));
    // The tasks and habits come by the tasks' own read, side by side: their row fills in when they arrive.
    // Its own message only (with « Réessayer »), once for the month shown: the months around are read silently.
    // Team space without « Suivi »: no tasks to read (the row stays hidden, no error each month).
    if (!this.readsSubject('tasks')) this.tasksByMonth.set(month, []);
    else this.tasksApi.calendar(this.selectedClient, from, to, true, true).subscribe({
      next: (tasks) => {
        if (generation !== this.readGeneration) return;
        this.tasksByMonth.set(month, tasks?.items || []);
        this.updateMonthGrid();
      },
      error: (err) => {
        console.error('Error loading the client tasks', err);
        if (generation !== this.readGeneration) return;
        // S6: the month is not read until its tasks are (its calendar may already have arrived).
        this.tasksFailed.add(month);
        this.monthsRead.delete(month);
        // An empty Tasks row would read « no tasks »: say it could not be read, with « Réessayer ».
        if (neighbour) return;
        // One message at a time: a week over two months (or a « Réessayer » that fails again) must not pile them up.
        if (this.tasksErrorToast) this.toast.remove(this.tasksErrorToast);
        this.tasksErrorToast = this.toast.show({
          type: 'error',
          title: this.translate.instant('CALENDAR_TASKS_LOAD_ERROR'),
          actions: [{ label: this.translate.instant('RETRY'), run: () => this.refreshCalendar() }],
          duration: 10000,
        });
      },
    });
    this.programSchedule.calendar(this.selectedClient, from, to).subscribe({
      next: (period) => {
        if (generation !== this.readGeneration) return;
        this.monthsReading.delete(month);
        this.monthsFailed.delete(month);
        if (!this.tasksFailed.has(month)) this.monthsRead.add(month);
        const workoutPlans = this.freshPlans?.workout || this.workoutPlansById;
        const mealPlans = this.freshPlans?.meal || this.mealPlansById;
        (period?.workoutPlans || []).forEach((plan) => plan?.id && workoutPlans.set(plan.id, plan));
        (period?.mealPlans || []).forEach((plan) => plan?.id && mealPlans.set(plan.id, plan));
        this.checkInsByMonth.set(month, period?.checkIns || []);
        if (/^\d{4}-\d{2}-\d{2}/.test(String(period?.today || ''))) this.serverToday = String(period.today).slice(0, 10);
        if (!this.freshPlans) this.applyPlans();
        this.afterRead();
      },
      error: (err) => {
        if (generation !== this.readGeneration) return;
        this.monthsReading.delete(month);
        this.monthsFailed.add(month);
        console.error('Error loading the client calendar', err);
        // S6: no 10 s message that goes away over an empty grid: the grid keeps the error box (« Réessayer »).
        this.afterRead();
        this.updateMonthGrid();
      },
    });
  }

  /** Once no month of the screen is being read: the screen is ready, the months around are read in the background. */
  private afterRead(): void {
    if (this.monthsOnScreen().some((month) => this.monthsReading.has(month))) return;
    if (this.freshPlans) {
      // Every month on the screen is back: the new plans replace the old ones at once. A month that failed keeps the
      // old plans (its error says so, with « Réessayer »).
      if (!this.monthsOnScreen().some((month) => this.monthsFailed.has(month))) {
        this.workoutPlansById = this.freshPlans.workout;
        this.mealPlansById = this.freshPlans.meal;
      }
      this.freshPlans = null;
      this.applyPlans();
    }
    this.workoutsLoaded = this.nutritionLoaded = true;
    this.periodLoading = false;
    this.readNeighbours();
  }

  /** The plans read so far, as the screen uses them. */
  private applyPlans(): void {
    this.applyWorkoutPlans([...this.workoutPlansById.values()]);
    this.applyNutritionPlans([...this.mealPlansById.values()]);
    this.updateMonthGrid();
  }

  /**
   * The client's workout plans as they are (K5, no merging): the days of the programs made in the app, the PDF / Excel
   * programs apart (one band each, K4), and the dates of each program (a new day goes into its own, K2).
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private applyWorkoutPlans(plans: any[]): void {
    const withDays = (plans || []).filter((plan) => !this.isBackendFileWorkoutPlan(plan));
    this.workoutPrograms = this.mapBackendToWorkoutPrograms(withDays);
    this.workoutRanges = this.planRanges(withDays, (plan, start) => this.getNormalizedWorkoutEndDate(plan, start, false));
    this.workoutFiles = this.filePrograms(
      (plans || []).filter((plan) => this.isBackendFileWorkoutPlan(plan)),
      (plan) => this.getBackendFileWorkoutResourceType(plan),
      'workout',
    );
    this.refreshFileKinds();
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private applyNutritionPlans(plans: any[]): void {
    const withDays = (plans || []).filter((plan) => !this.isFileNutritionPlan(plan));
    this.nutritionPrograms = this.mapBackendToNutritionPrograms(withDays);
    this.nutritionRanges = this.planRanges(withDays, (plan, start) => this.toCalendarDateOnly(plan?.endDate) || start);
    this.nutritionFiles = this.filePrograms(
      (plans || []).filter((plan) => this.isFileNutritionPlan(plan)),
      (plan) => this.getBackendFileWorkoutResourceType(plan),
      'nutrition',
    );
    this.refreshFileKinds();
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private planRanges(plans: any[], endOf: (plan: any, start: string) => string | null): PlanRange[] {
    const today = this.ruleToday;
    return plans.flatMap((plan) => {
      const start = this.toCalendarDateOnly(plan?.startDate);
      if (!plan?.id || !start) return [];
      const end = endOf(plan, start) || start;
      return [{
        programId: plan.id,
        start,
        end: end >= start ? end : start,
        locked: isPlanLocked(plan, today),
        planKind: nutritionPlanKind(plan),
      }];
    });
  }

  /** The program whose dates hold that day (the latest one if two do). */
  private planCovering(ranges: PlanRange[], date: string): PlanRange | null {
    return ranges
      .filter((range) => range.start <= date && date <= range.end)
      .sort((a, b) => b.start.localeCompare(a.start))[0] || null;
  }

  /** The PDF / Excel programs (K4), with their color and their row (`arrangeFiles`). */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private filePrograms(plans: any[], typeOf: (plan: any) => 'PDF' | 'EXCEL', kind: CalendarType): CalendarFile[] {
    return arrangeFiles(plans.flatMap((plan): CalendarFile[] => {
        const start = this.toCalendarDateOnly(plan?.startDate);
        if (!plan?.id || !start) return [];
        const end = this.toCalendarDateOnly(plan?.endDate);
        return [{
          programId: plan.id,
          name: String(plan.name || plan.originalFileName || plan.fileName || '').trim(),
          resourceType: typeOf(plan),
          start,
          end: end && end >= start ? end : start,
          tone: 0,
          lane: 0,
          kind,
          plan,
        }];
    }));
  }

  /** The files of the type shown, when the coach's settings use them for that type (K4). */
  private get visibleFiles(): CalendarFile[] {
    return this.visibleFilesOf(this.calendarType);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private isBackendFileWorkoutPlan(plan: any): boolean {
    return isFilePlan(plan);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private getBackendFileWorkoutResourceType(plan: any): 'PDF' | 'EXCEL' {
    const type = String(plan?.resourceType || '').toUpperCase();
    const fileName = String(plan?.originalFileName || plan?.fileName || '').toLowerCase();

    if (type === 'PDF' || fileName.endsWith('.pdf')) {
      return 'PDF';
    }

    return 'EXCEL';
  }


  private toCalendarDateOnly(value: any): string | null {
    if (!value) return null;

    if (typeof value === 'string') {
      const match = value.match(/^\d{4}-\d{2}-\d{2}/);
      if (match) return match[0];
    }

    const date = new Date(value);
    if (isNaN(date.getTime())) return null;

    return this.formatDateToYYYYMMDD(date);
  }

  private getNormalizedWorkoutEndDate(plan: any, startDate: string | null, isFile: boolean): string | null {
    const endDate = this.toCalendarDateOnly(plan?.endDate);

    if (!startDate) {
      return endDate;
    }

    if (endDate && endDate >= startDate) {
      return endDate;
    }

    if (isFile) {
      return startDate;
    }

    const totalDays = (plan?.workoutDays || []).length || 1;
    return this.addDays(startDate, Math.max(totalDays - 1, 0));
  }


  private getUniqueWorkoutDaysByDayNumber(days: any[]): any[] {
    const map = new Map<number, any>();

    (days || []).forEach((day, index) => {
      const key = Number(day?.dayNumber || index + 1);

      if (!map.has(key)) {
        map.set(key, day);
      }
    });

    return Array.from(map.entries())
      .sort(([a], [b]) => a - b)
      .map(([, day]) => day);
  }

  getCalendarCardProgramName(item: WorkoutProgram | NutritionProgram): string {
    return item.programName || item.title || this.translate.instant('PROGRAM');
  }

  getCalendarCardDayLabel(item: WorkoutProgram | NutritionProgram): string {
    const dayNumber = Number((item as WorkoutProgram | NutritionProgram).dayNumber || this.extractDayNumber(item.title) || 1);
    const weekNumber = Math.max(1, Math.ceil(dayNumber / 7));
    return this.translate.instant('WEEK_DAY_LABEL', { week: weekNumber, day: dayNumber });
  }

  /* ---- Month and week cards: the workout's name, its number of exercises and its status, as in the client's
          « Programmes » tab (the exercises are listed in the day view). ---- */

  calendarExerciseCount(item: WorkoutProgram): number {
    return (item.sessions || []).reduce((count, session) => count + (session.exercises?.length || 0), 0);
  }

  /** The workout's name (its session), else its week and day. */
  calendarWorkoutName(item: WorkoutProgram): string {
    const sessions = item.sessions || [];
    const index = sessions.findIndex(session => session.exercises?.length);
    if (index < 0) return this.getCalendarCardDayLabel(item);
    // 2026-12-23: a session without a name (or the old « Main Session ») is « Séance 1 », its place in the day.
    return sessionDisplayName(sessions[index].notes, index, (number) => this.translate.instant('SESSION_NUMBER', { number }));
  }

  /** "6 exercices" (nothing for a rest or empty day). */
  calendarWorkoutMeta(item: WorkoutProgram): string {
    const count = this.calendarExerciseCount(item);
    if (item.restDay || !count) return '';
    return this.translate.instant(count === 1 ? 'CLIENT_PROGRAMS.EXERCISES_ONE' : 'CLIENT_PROGRAMS.EXERCISES', { count });
  }

  /** The day's status and its color: done, missed, today, planned, rest, empty. */
  calendarDayStatus(item: WorkoutProgram | NutritionProgram, date: string, workout: boolean): { tone: string; text: string } {
    const kind = workout ? 'WORKOUT' : 'NUTRITION';
    const t = (key: string) => this.translate.instant(`CLIENT_PROGRAMS.${key}`);
    const rest = workout ? (item as WorkoutProgram).restDay : (item as NutritionProgram).cheatMeal;
    if (rest) return { tone: 'rest', text: t(`STATUS_REST_${kind}`) };
    const empty = workout ? !this.calendarExerciseCount(item as WorkoutProgram) : !!item.emptyDay;
    if (empty) return { tone: 'empty', text: t('STATUS_EMPTY') };
    const status = String((item as { status?: string }).status || 'PENDING').toUpperCase();
    if (status === 'COMPLETED' || status === 'OFF_PLAN') return { tone: 'done', text: t(`STATUS_DONE_${kind}`) };
    if (status === 'MISSED') return { tone: 'missed', text: t(`STATUS_MISSED_${kind}`) };
    // Started but not finished: never « Manquée ».
    if ((item as { done?: boolean }).done) return { tone: 'partial', text: t(`STATUS_PARTIAL_${kind}`) };
    // Calendar check 2026-12-25 (S7): the rules' day (the client's), not the computer's: « Aujourd'hui » and « Manquée »
    // then agree with what the ⋮ and « + » allow.
    const today = this.ruleToday;
    if (date === today) return { tone: 'today', text: t('STATUS_TODAY') };
    if (date && today && date < today) return { tone: 'missed', text: t(`STATUS_MISSED_${kind}`) };
    return { tone: 'planned', text: t(`STATUS_PLANNED_${kind}`) };
  }

  /** "2 100 kcal", "Jour libre" or "Vide". */
  calendarNutritionTitle(item: NutritionProgram): string {
    if (item.cheatMeal) return this.translate.instant('CLIENT_PROGRAMS.REST_TITLE_NUTRITION');
    if (item.emptyDay) return this.translate.instant('CLIENT_PROGRAMS.DAY_EMPTY_TITLE');
    if (item.totalCalories > 0) {
      return this.translate.instant('CLIENT_PROGRAMS.KCAL', { count: Math.round(item.totalCalories).toLocaleString(this.calendarLocale) });
    }
    return this.getCalendarCardDayLabel(item);
  }

  /** "P 150 g · G 200 g · L 60 g". */
  calendarMacros(item: NutritionProgram): string {
    if (item.cheatMeal || item.emptyDay || !(item.totalProtein || item.totalCarbs || item.totalFat)) return '';
    return this.translate.instant('CALENDAR_MACROS_SHORT', {
      protein: Math.round(item.totalProtein || 0),
      carbs: Math.round(item.totalCarbs || 0),
      fat: Math.round(item.totalFat || 0),
    });
  }

  private extractDayNumber(value: string | undefined): number | null {
    const match = String(value || '').match(/day\s*(\d+)/i);
    return match ? Number(match[1]) : null;
  }


  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  mapBackendToWorkoutPrograms(plans: any[]): WorkoutProgram[] {
    const result: WorkoutProgram[] = [];

    // Each program as it is (K5): two programs of the same name and dates are both shown.
    plans.forEach((plan) => {
      const startDate = this.toCalendarDateOnly(plan.startDate) || this.toCalendarDateOnly(plan.workoutDays?.[0]?.date);

      const uniqueWorkoutDays = this.getUniqueWorkoutDaysByDayNumber(plan.workoutDays || []);

      uniqueWorkoutDays.forEach((day: any) => {
        const date = startDate
          ? this.addDays(startDate, (day.dayNumber ?? 1) - 1)
          : this.toCalendarDateOnly(day.date) || day.date;

        const sessions: WorkoutSession[] = (day.workoutSessions || []).map(
          (session: any, sIndex: number) => ({
            id: session.id || `${plan.id}-session-${sIndex}`,
            notes: session.name,
            exercises: (session.exercises || []).map(
              (ex: any, exIndex: number) => ({
                id: ex.id || `${plan.id}-ex-${exIndex}`,
                name: ex.name,
                type: ex.type === 'CARDIO' ? 'cardio' : 'strength',
                youtubeUrl: ex.youtubeUrl || ex.videoUrl || ex.videoLink || undefined,
                supersetGroupId: ex.supersetGroupId || null,
                duration:
                  ex.duration ??
                  ex.durationMin ??
                  ex.durationMinutes ??
                  (ex.sets || []).reduce(
                    (sum: number, set: any) => sum + (Number(set.duration) || 0),
                    0
                  ),
                sets: (ex.sets || []).map((set: any, setIndex: number) => ({
                  id: `${ex.id || plan.id}-set-${setIndex}`,
                  number: set.setNumber ?? setIndex + 1,
                  duration: set.duration,
                  weight: set.weight ?? 0,
                  type: set.type || 'REGULAR',
                  reps:
                    set.reps !== undefined && set.reps !== null
                      ? String(set.reps)
                      : '',
                  rest: String((set.restMin ?? 0) * 60 + (set.restSec ?? 0)),
                })),
              })
            ),
          })
        );

        result.push({
          id: day.id || day._id,
          title: day.title || `Day ${day.dayNumber || ''}`.trim(),
          date,
          clientId: plan.client?.id,
          programId: plan.id,
          programName: plan.name,
          dayNumber: day.dayNumber ?? 1,
          sessions,
          status: day.status || 'PENDING',
          done: workoutDayActive(day),
          raw: day,
          restDay: day.restDay,
          // As the server reads a day (ProgramDays.workoutDay): a session without exercises is an empty day.
          emptyDay: !day.restDay && !sessions.some((session) => session.exercises.length > 0),
        });
      });
    });

    return result;
  }


  addDays(dateStr: string, days: number): string {
    // A local day: `new Date('2026-11-23')` is midnight UTC, the 22nd in the evening for a coach in America (every
    // card of the calendar was then drawn one day too early).
    const d = this.parseCalendarDate(dateStr) || new Date(dateStr);
    d.setDate(d.getDate() + days);
    return this.formatDateToYYYYMMDD(d);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private isFileNutritionPlan(plan: any): boolean {
    return isFilePlan(plan);
  }

  mapBackendToNutritionPrograms(plans: any[]): NutritionProgram[] {
    const result: NutritionProgram[] = [];

    plans.forEach((plan) => {
      this.nutritionDays(plan).forEach((day: any) => {
        // Only meals with something in them: a day of empty meals is still a day to fill (backlog-programmes.md R3).
        const hasMeals = plannedMeals(day).length > 0;

        const hasTargets =
          !!day.dayTargets &&
          ((day.dayTargets.calories ?? 0) > 0 ||
            (day.dayTargets.proteinG ?? 0) > 0 ||
            (day.dayTargets.carbsG ?? 0) > 0 ||
            (day.dayTargets.fatG ?? 0) > 0);

        const isEmptyDay =
          !hasMeals && !hasTargets && !day.cheatMeal && !day.refeedDay;

        if (isEmptyDay) {
          result.push({
            id: `${plan.id}-empty-${day.date}`,
            title: plan.name,
            date: day.date,
            clientId: plan.client?.id,
            programId: plan.id,
            dayId: day.id,
            trackingMode: plan.trackingMode,
            planKind: nutritionPlanKind(plan),
            programName: plan.name,
            dayNumber: day.dayNumber ?? 1,
            totalCalories: 0,
            totalProtein: 0,
            totalCarbs: 0,
            totalFat: 0,
            meals: [],
            emptyDay: true,
            done: mealDayActive(day),
            raw: day,
          });
          return;
        }

        const meals: NutritionMeal[] = plannedMeals(day).map(
          (meal: any, i: number) => ({
            id: meal.id || `${plan.id}-meal-${i}`,
            name: meal.name || `Meal ${i + 1}`,
            foods: (meal.foods || []).map((food: any) => ({
              name: food.name,
              quantity: food.quantity,
              ...lineMacros(food),
            })),
          })
        );

        result.push({
          id: `${plan.id}-${day.date}`,
          title: plan.name,
          date: day.date,
          clientId: plan.client?.id,
          programId: plan.id,
          dayId: day.id,
          trackingMode: plan.trackingMode,
          planKind: nutritionPlanKind(plan),
          programName: plan.name,
          dayNumber: day.dayNumber ?? 1,
          totalCalories: day.dayTargets?.calories ?? 0,
          totalProtein: day.dayTargets?.proteinG ?? 0,
          totalCarbs: day.dayTargets?.carbsG ?? 0,
          totalFat: day.dayTargets?.fatG ?? 0,
          meals,
          cheatMeal: !!day.cheatMeal,
          status: day.status || 'PENDING',
          done: mealDayActive(day),
          raw: day,
        });
      });
    });

    return result;
  }

  /**
   * The plan's days on their dates, as they are (K5): a plan shorter than its dates shows nothing after its last day
   * (no copies of it). The number is the day's place in the plan, the one the editor opens (`?day=N`).
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private nutritionDays(plan: any): any[] {
    const startDate = this.toCalendarDateOnly(plan?.startDate);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (plan?.mealDays || []).flatMap((day: any, index: number) => {
      const date = this.toCalendarDateOnly(day?.date) || (startDate ? this.addDays(startDate, index) : null);
      return date ? [{ ...day, date, dayNumber: index + 1 }] : [];
    });
  }

  /** Days from one date to another, negative when the second is earlier. */
  private signedDaysBetween(from: string, to: string): number {
    const a = this.parseCalendarDate(from);
    const b = this.parseCalendarDate(to);
    return a && b ? Math.round((b.getTime() - a.getTime()) / 86400000) : 0;
  }

  private daysBetween(startDate: string, endDate: string): number {
    const start = this.parseCalendarDate(startDate);
    const end = this.parseCalendarDate(endDate);

    if (!start || !end || end < start) {
      return 0;
    }

    // Rounded: a day of a change of time (heure d'été) lasts 23 h, and the days after it were counted one short.
    return Math.round((end.getTime() - start.getTime()) / 86400000);
  }

  formatDateToYYYYMMDD(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  getDaysInMonth(year: number, month: number): number {
    return new Date(year, month + 1, 0).getDate();
  }

  getFirstDayOfMonth(year: number, month: number): number {
    return new Date(year, month, 1).getDay();
  }

  isToday(date: Date): boolean {
    return this.ruleToday === this.formatDateToYYYYMMDD(date);
  }

  getMonthLabel(): string {
    return this.currentDate.toLocaleDateString(this.calendarLocale, {
      month: 'long',
      year: 'numeric',
    });
  }

  getWeekLabel(): string {
    const days = this.getWeekDates();
    const first = days[0];
    const last = days[6];

    const startStr = first.toLocaleDateString(this.calendarLocale, {
      day: 'numeric',
      month: 'short',
    });
    const endStr = last.toLocaleDateString(this.calendarLocale, {
      day: 'numeric',
      month: 'short',
      year: first.getFullYear() === last.getFullYear() ? undefined : 'numeric',
    });

    return this.translate.instant('CALENDAR_WEEK_RANGE', { start: startStr, end: endStr });
  }

  getDayLabel(): string {
    return this.currentDate.toLocaleDateString(this.calendarLocale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }

  private get calendarLocale(): string {
    return intlLocale(this.translate.currentLang, 'en-US');
  }

  getWeekDates(): Date[] {
    const startOfWeek = new Date(this.currentDate);
    const day = this.currentDate.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    startOfWeek.setDate(this.currentDate.getDate() + diff);

    const days: Date[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(startOfWeek);
      d.setDate(startOfWeek.getDate() + i);
      days.push(d);
    }
    return days;
  }

  goPrev(): void {
    if (this.currentView === 'month') {
      this.currentDate = new Date(
        this.currentDate.getFullYear(),
        this.currentDate.getMonth() - 1,
        1
      );
    } else if (this.currentView === 'week') {
      const d = new Date(this.currentDate);
      d.setDate(d.getDate() - 7);
      this.currentDate = d;
    } else {
      const d = new Date(this.currentDate);
      d.setDate(d.getDate() - 1);
      this.currentDate = d;
    }
    this.showPeriod();
  }

  goNext(): void {
    if (this.currentView === 'month') {
      this.currentDate = new Date(
        this.currentDate.getFullYear(),
        this.currentDate.getMonth() + 1,
        1
      );
    } else if (this.currentView === 'week') {
      const d = new Date(this.currentDate);
      d.setDate(d.getDate() + 7);
      this.currentDate = d;
    } else {
      const d = new Date(this.currentDate);
      d.setDate(d.getDate() + 1);
      this.currentDate = d;
    }
    this.showPeriod();
  }

  /**
   * The screen of the current view, computed here once when the data, the period, the type or the settings change
   * (the template reads fields, not getters run at each check).
   */
  updateMonthGrid(): void {
    this.checkPeriodFailed();
    this.indexItems();
    this.monthWeeks = [];
    this.weekPlan = null;
    this.monthDay = null;
    if (this.currentView === 'month') {
      this.monthWeeks = this.buildMonthWeeks();
      this.monthDay = this.selectedDate ? this.monthDayOf(this.selectedDate) : null;
    } else if (this.currentView === 'week') {
      this.weekPlan = this.buildWeekPlan();
      // The day open under the week stays open while it is in the week shown.
      if (this.selectedDate && !this.weekPlan.days.some((day) => day.dateString === this.selectedDate)) {
        this.selectedDate = null;
        this.dayFocus = null;
      }
    }
    const detailDate = this.currentView === 'day' ? this.currentDayString : this.currentView === 'week' ? this.selectedDate : null;
    this.dayDetail = detailDate ? this.buildDayDetail(detailDate) : null;
    this.copyWeekKinds = this.weekCopyKinds();
  }

  /** The days of each type by date (one pass over the programs), the tasks and the check-ins by date. */
  private indexItems(): void {
    const byDate = <T extends { date: string; clientId?: string }>(items: T[]): Map<string, T[]> => {
      const index = new Map<string, T[]>();
      if (!this.selectedClient) return index;
      items
        .filter((item) => item.clientId === this.selectedClient)
        .forEach((item) => {
          const list = index.get(item.date);
          if (list) list.push(item);
          else index.set(item.date, [item]);
        });
      return index;
    };
    this.workoutByDate = byDate<WorkoutProgram>(this.workoutPrograms);
    this.nutritionByDate = byDate<NutritionProgram>(this.nutritionPrograms);
    this.itemsByDate = (this.calendarType === 'workout' ? this.workoutByDate : this.nutritionByDate) as Map<string, (WorkoutProgram | NutritionProgram)[]>;
    const tasks = new Map<string, TaskCalendarItem[]>();
    [...this.tasksByMonth.values()].flat().forEach((item) => {
      const date = String(item.date || '').slice(0, 10);
      tasks.set(date, [...(tasks.get(date) || []), item]);
    });
    this.tasksByDate = tasks;
    const checkIns = new Map<string, CalendarCheckIn[]>();
    [...this.checkInsByMonth.values()].flat().forEach((item) => {
      const date = String(item.date || '').slice(0, 10);
      checkIns.set(date, [...(checkIns.get(date) || []), item]);
    });
    this.checkInsByDate = checkIns;
  }

  getItemsForDay(dateStr: string): (WorkoutProgram | NutritionProgram)[] {
    return this.itemsByDate.get(dateStr) || [];
  }

  /**
   * The week in rows (lot C, L1): Entraînement, Nutrition, Tâches, Check-ins. A check-in task is shown once, in the
   * check-ins row (its assignment), never also as a task.
   */
  private buildWeekPlan(): WeekPlan {
    const days: WeekRowDay[] = this.getWeekDates().map((date) => this.rowDay(date));
    const dates = days.map((day) => day.dateString);
    const workout = weekBands(dates, this.visibleFilesOf('workout'), new Set<string>());
    const nutrition = weekBands(dates, this.visibleFilesOf('nutrition'), new Set<string>());
    days.forEach((day, col) => {
      day.workoutCovered = day.workoutCovered || workout.covered[col];
      day.nutritionCovered = day.nutritionCovered || nutrition.covered[col];
    });
    const rows = (lanes: number) => [...Array.from({ length: lanes }, () => '30px'), 'minmax(64px, auto)'].join(' ');
    // Another week: an empty nutrition row opened by « + Nutrition » folds again.
    if (dates[0] !== this.weekShown) {
      this.weekShown = dates[0];
      this.nutritionRowOpened = false;
    }
    return {
      days,
      workoutBands: workout.bands,
      nutritionBands: nutrition.bands,
      workoutRows: rows(workout.lanes),
      nutritionRows: rows(nutrition.lanes),
      emptyNutrition: !nutrition.bands.length && days.every((day) => !day.nutrition.length && !day.nutritionCovered),
      emptyTasks: days.every((day) => !day.tasks.length),
      emptyCheckIns: days.every((day) => !day.checkIns.length),
    };
  }

  /** The first day of the week drawn (to fold the nutrition row again on another week). */
  private weekShown = '';
  /** « + Nutrition » clicked on a week without nutrition: its row shows, with its « + » per day. */
  nutritionRowOpened = false;

  /** The rows of the week with nothing in them, said in one line under the grid (« Rien cette semaine : ... »). */
  emptyRowsText(plan: WeekPlan): string {
    const names = [
      plan.emptyNutrition && !this.nutritionRowOpened ? 'CALENDAR_ROW_NUTRITION' : null,
      plan.emptyTasks ? 'CALENDAR_ROW_TASKS' : null,
      plan.emptyCheckIns ? 'CALENDAR_ROW_CHECKINS' : null,
    ].filter((key): key is string => !!key).map((key) => this.translate.instant(key));
    return names.length ? this.translate.instant('CALENDAR_EMPTY_ROWS', { rows: names.join(' · ') }) : '';
  }

  /** A day's cards (the week and the month show the same): its program days, its tasks and check-ins. */
  private rowDay(date: Date): WeekRowDay {
    const dateString = this.formatDateToYYYYMMDD(date);
    const checkIns = this.checkInsByDate.get(dateString) || [];
    const tasks = (this.tasksByDate.get(dateString) || [])
      .filter((task) => !isCheckInTask(task, checkIns));
    const workout = (this.workoutByDate.get(dateString) || []).map((item) => this.workoutCell(item, dateString));
    const nutrition = (this.nutritionByDate.get(dateString) || []).map((item) => this.nutritionCell(item, dateString));
    // S5: a file's days are covered (its label, no « + »).
    const files = this.filesOn(dateString);
    return {
      date,
      dateString,
      dayNumber: date.getDate(),
      isToday: this.isToday(date),
      weekdayLabel: date.toLocaleDateString(this.calendarLocale, { weekday: 'short' }),
      workout,
      nutrition,
      unreadNote: [...workout, ...nutrition].some((cell) => cell.notesNew),
      tasks,
      tasksDone: tasks.filter((task) => task.status === 'DONE').length,
      tasksTone: tasksTone(tasks),
      checkIns,
      workoutCovered: files.some((file) => file.kind === 'workout'),
      nutritionCovered: files.some((file) => file.kind === 'nutrition'),
      files,
    };
  }

  /** A workout cell: the workout's name, how far the client went (or its exercises), its status. */
  private workoutCell(item: WorkoutProgram, date: string): WeekCell<WorkoutProgram> {
    const status = this.calendarDayStatus(item, date, true);
    let meta = this.calendarWorkoutMeta(item);
    const report = item.restDay ? null : workoutReport(item.raw);
    if (item.done && report) {
      // Nothing ticked (finished without checking the exercises): « 0/2 faits » next to « Terminée » would mislead.
      if (report.exercises.length && report.loggedExercises > 0) {
        meta = this.translate.instant('CALENDAR_EXERCISES_DONE', { done: report.doneExercises, total: report.exercises.length });
      }
    }
    const notes = report ? this.workoutNotes(report) : [];
    return {
      item,
      title: item.restDay ? this.translate.instant('CLIENT_PROGRAMS.REST_TITLE_WORKOUT') : this.calendarWorkoutName(item),
      meta,
      status,
      exercises: item.restDay ? [] : exerciseLines(item.raw),
      notes,
      notesNew: this.notesUnread(date, notes),
      // A workout or a rest day moves; an empty day has nothing to move (a workout is dropped onto it).
      movable: !!item.programId && !item.emptyDay && !this.isDayLocked(item) && this.canWrite('workout'),
    };
  }

  /** The client's notes in full, for the card's tooltip (the card cuts them after a few lines). */
  notesTitle(notes: { label: string; text: string }[]): string {
    const head = this.translate.instant('CALENDAR_CLIENT_NOTE');
    return `${head}\n${notes.map((note) => (note.label ? `${note.label} : ` : '') + note.text).join('\n')}`;
  }

  /** A nutrition cell: the day's target, the meals the client reported (or the macros), its status. */
  private nutritionCell(item: NutritionProgram, date: string): WeekCell<NutritionProgram> {
    const report = nutritionReport(item.raw);
    const meta = report.reported
      ? this.translate.instant('CALENDAR_MEALS_REPORTED', { done: report.reported, total: report.meals.length })
      : this.calendarMacros(item);
    const notes = this.nutritionNotes(report);
    return {
      item,
      title: this.calendarNutritionTitle(item),
      meta,
      status: this.calendarDayStatus(item, date, false),
      meals: item.cheatMeal ? [] : mealLines(item.raw),
      notes,
      notesNew: this.notesUnread(date, notes),
      // As a workout: a day with meals or a free day moves; an empty day receives (2026-11-23).
      movable: !!item.programId && !item.emptyDay && !this.isLocked('nutrition', item) && this.canWrite('nutrition'),
    };
  }

  /* ---- The client's notes: as messages, a blue dot until the coach opens the day, « Répondre » in the chat. ---- */

  private workoutNotes(report: WorkoutReport): ClientNote[] {
    return [
      ...(report.note ? [{ label: '', text: report.note }] : []),
      ...report.exercises.filter((exercise) => exercise.note).map((exercise) => ({ label: exercise.name, text: exercise.note })),
    ];
  }

  private nutritionNotes(report: NutritionReport): ClientNote[] {
    return [
      ...(report.note ? [{ label: '', text: report.note }] : []),
      ...report.meals.filter((meal) => meal.note)
        .map((meal) => ({ label: meal.name || this.translate.instant('CALENDAR_MEAL'), text: meal.note })),
    ];
  }

  private seenNotes = this.readSeenNotes();

  private readSeenNotes(): Set<string> {
    try {
      const list = JSON.parse(localStorage.getItem(SEEN_NOTES_KEY) || '[]');
      return new Set(Array.isArray(list) ? list.map(String) : []);
    } catch {
      return new Set();
    }
  }

  private noteKey(date: string, note: ClientNote): string {
    return `${this.selectedClient}|${date}|${noteHash(`${note.label}|${note.text}`)}`;
  }

  /** A note of the last 14 days the coach has not opened in the day panel yet. */
  private notesUnread(date: string, notes: ClientNote[]): boolean {
    if (!notes.length || date > this.ruleToday || date < this.addDays(this.ruleToday, -NEW_NOTE_DAYS)) return false;
    return notes.some((note) => !this.seenNotes.has(this.noteKey(date, note)));
  }

  /** The day panel shows these notes: they are read (the dots go out at once). */
  private markNotesSeen(date: string, notes: ClientNote[]): void {
    const fresh = notes.map((note) => this.noteKey(date, note)).filter((key) => !this.seenNotes.has(key));
    if (!fresh.length) return;
    fresh.forEach((key) => this.seenNotes.add(key));
    try {
      localStorage.setItem(SEEN_NOTES_KEY, JSON.stringify([...this.seenNotes].slice(-500)));
    } catch {
      // No storage: read for this visit only.
    }
    const days = [
      ...(this.weekPlan?.days || []),
      ...this.monthWeeks.flatMap((week) => week.days).map((day) => day?.plan).filter((plan): plan is WeekRowDay => !!plan),
    ].filter((day) => day.dateString === date);
    days.forEach((day) => {
      [...day.workout, ...day.nutrition].forEach((cell) => cell.notesNew = this.notesUnread(date, cell.notes || []));
      day.unreadNote = [...day.workout, ...day.nutrition].some((cell) => cell.notesNew);
    });
  }

  /** « Répondre » on a note: the chat panel opens on the client, the note quoted in the field, the coach writes under it. */
  replyToNote(date: string, text: string, label = ''): void {
    if (!this.selectedClient) return;
    const day = (this.parseCalendarDate(date) || new Date())
      .toLocaleDateString(this.calendarLocale, { weekday: 'long', day: 'numeric', month: 'long' });
    const quote = this.translate.instant(label ? 'CALENDAR_REPLY_QUOTE_ON' : 'CALENDAR_REPLY_QUOTE', { date: day, label, text });
    this.chatService.openPanelWithClient(String(this.selectedClient), `${quote}\n\n`);
  }

  /** The files of one type, when the coach's settings use them for it (K4). */
  private visibleFilesOf(type: CalendarType): CalendarFile[] {
    // The PDF / Excel programs have their own tab « Fichiers » (audit PDF/Excel 2026-11-23, lot 3, the coach's choice):
    // they are no longer drawn as bands over the cells, among the programs built in the app (see `filesOn`).
    void type;
    return [];
  }

  /**
   * Calendar check 2026-12-25 (S5): the PDF / Excel programs that cover a date (the subjects the coach may read). No
   * band: a small label in the day's row, no « + », the day panel says it. Before, these days looked empty and « + »
   * created a second program over the file's dates.
   */
  private filesOn(date: string, kind?: CalendarType): CalendarFile[] {
    return [...this.workoutFiles, ...this.nutritionFiles].filter((file) => (!kind || file.kind === kind)
      && this.readsSubject(file.kind || 'workout') && file.start <= date && date <= file.end);
  }

  /** « Programme PDF : Prise de masse », on the days a file covers. */
  fileLabel(file: CalendarFile): string {
    return this.translate.instant('CALENDAR_FILE_COVERS', { kind: this.fileKind(file), name: file.name });
  }

  /** « Ce jour-là » (lot C, L2-L3): every program day, file, task and check-in of that date, with what the client did. */
  private buildDayDetail(date: string): DayDetail {
    const checkIns = this.checkInsByDate.get(date) || [];
    const parsed = this.parseCalendarDate(date) || new Date();
    const files = this.filesOn(date).map((file) => ({
      file, kind: file.kind || 'workout', day: this.daysBetween(file.start, date) + 1, total: this.daysBetween(file.start, file.end) + 1,
    }));
    const past = date < this.ruleToday;
    // The row clicked in the week: only its subject (the day view and a click on the day itself: everything).
    const focus = this.currentView === 'week' ? this.dayFocus : null;
    const shows = (subject: DaySubject) => !focus || focus === subject;
    // The notes shown here are read: their blue dot goes out.
    this.markNotesSeen(date, [
      ...(shows('workout') ? this.workoutByDate.get(date) || [] : [])
        .filter((item) => !item.restDay).flatMap((item) => this.workoutNotes(workoutReport(item.raw))),
      ...(shows('nutrition') ? this.nutritionByDate.get(date) || [] : [])
        .flatMap((item) => this.nutritionNotes(nutritionReport(item.raw))),
    ]);
    return {
      date,
      focus,
      label: parsed.toLocaleDateString(this.calendarLocale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
      workouts: (shows('workout') ? this.workoutByDate.get(date) || [] : []).map((item) => ({
        item,
        report: workoutReport(item.raw),
        status: this.calendarDayStatus(item, date, true),
        locked: this.isDayLocked(item),
        lines: exerciseLines(item.raw),
      })),
      nutrition: (shows('nutrition') ? this.nutritionByDate.get(date) || [] : []).map((item) => ({
        item,
        report: nutritionReport(item.raw),
        status: this.calendarDayStatus(item, date, false),
        meals: mealLines(item.raw),
      })),
      files: files.filter((entry) => shows(entry.kind)),
      tasks: (shows('tasks') ? this.tasksByDate.get(date) || [] : [])
        .filter((task) => !isCheckInTask(task, checkIns)),
      checkIns: shows('checkins') ? checkIns : [],
      // Nothing to add over a month that could not be read (S6) nor over a file's days (S5).
      addWorkout: shows('workout') && this.canWrite('workout') && !past && !this.periodFailed && !this.workoutByDate.get(date)?.length
        && !files.some((entry) => entry.kind === 'workout'),
      addNutrition: shows('nutrition') && this.canWrite('nutrition') && !past && !this.periodFailed && !this.nutritionByDate.get(date)?.length
        && !files.some((entry) => entry.kind === 'nutrition'),
    };
  }

  /* ---- The week in rows and the day panel: what the coach clicks (lot C). ---- */

  /* ---- The detail of the days (as a coach's program sheet) and the quick changes (lot C, C4). ---- */

  /** The week shows each day's exercises and meals; off, one line per day (the coach's choice, kept on this browser). */
  weekDetailed = this.readDetailChoice(WEEK_DETAIL_KEY, true);
  /** The month: its own choice, the summary by default (the detail made a month two screens high). */
  monthDetailed = this.readDetailChoice(MONTH_DETAIL_KEY, false);

  /** « Détail | Résumé » of the view shown (the week and the month each keep theirs). */
  get cardsDetailed(): boolean {
    return this.currentView === 'month' ? this.monthDetailed : this.weekDetailed;
  }

  private readDetailChoice(key: string, fallback: boolean): boolean {
    try {
      const saved = localStorage.getItem(key);
      return saved === 'on' ? true : saved === 'off' ? false : fallback;
    } catch {
      return fallback;
    }
  }

  ht(en: string, fr: string): string {
    return pickText(this.translate.currentLang, en, fr);
  }

  /** yyyy-MM-dd of today (past days drawn paler): the rules' day (S7). */
  get todayString(): string {
    return this.ruleToday;
  }

  /** Today for the server, sent with each month read (null: an older server, or before the first read). */
  private serverToday: string | null = null;

  /**
   * Today for the rules of the days (a past day no longer moves, receives a copy nor rests): the server's day, since
   * the server decides; since 2026-12-25 the server sends the client's own day (their time zone). On the coach's
   * computer it may be another day around midnight (another time zone): the screen then offered a move the server
   * refused. Calendar check 2026-12-25 (S7): the screen's « Aujourd'hui » is this day too, so both always agree.
   */
  private get ruleToday(): string {
    return this.serverToday || todayIso();
  }

  /** « Cartes : Détail | Résumé » (the same control as the editors' calendar), for the view shown. */
  setCardsDetail(on: boolean): void {
    const month = this.currentView === 'month';
    if (month) this.monthDetailed = on;
    else this.weekDetailed = on;
    try {
      localStorage.setItem(month ? MONTH_DETAIL_KEY : WEEK_DETAIL_KEY, on ? 'on' : 'off');
    } catch {
      // No storage: the choice lasts until the page closes.
    }
  }

  /* ---- « Relancer »: a missed day or a week at 0 % of the last 7 days, the chat opens with a message to edit. ---- */

  /** A missed workout or nutrition day of the last 7 days (an older one is no longer worth a message). */
  canNudge(cell: { status?: { tone?: string } }, date: string): boolean {
    return cell?.status?.tone === 'missed' && this.isRecentDay(date);
  }

  /** A week at 0 % in the month that holds one of the last 7 days. */
  canNudgeWeek(week: { rate?: number | null; days: (CalendarDay | null)[] }): boolean {
    return week?.rate === 0 && week.days.some((day) => !!day && this.isRecentDay(day.dateString));
  }

  nudgeDay(kind: CalendarType, date: string, cell: { title?: string }): void {
    const key = kind === 'workout' ? 'CALENDAR_NUDGE_WORKOUT' : 'CALENDAR_NUDGE_NUTRITION';
    this.openNudge(this.translate.instant(key, { name: this.clientFirstName, title: cell?.title || '', day: this.weekdayText(date) }));
  }

  nudgeWeek(): void {
    this.openNudge(this.translate.instant('CALENDAR_NUDGE_WEEK', { name: this.clientFirstName }));
  }

  private openNudge(text: string): void {
    if (!this.selectedClient) return;
    this.cardMenu = null;
    this.chatService.openPanelWithClient(String(this.selectedClient), text);
  }

  /** From 7 days ago to today (the server's day). */
  private isRecentDay(date: string): boolean {
    const today = this.ruleToday;
    if (!date || date > today) return false;
    const from = new Date(`${today}T12:00:00`);
    from.setDate(from.getDate() - 7);
    const pad = (n: number) => String(n).padStart(2, '0');
    return date >= `${from.getFullYear()}-${pad(from.getMonth() + 1)}-${pad(from.getDate())}`;
  }

  /** « mercredi 19 » / « Wednesday 19 ». */
  private weekdayText(date: string): string {
    const day = new Date(`${date}T12:00:00`);
    if (isNaN(day.getTime())) return date;
    return day.toLocaleDateString(intlLocale(this.translate.currentLang, 'en-GB'), { weekday: 'long', day: 'numeric' });
  }

  /** « Salut Sami »: the client's first name. */
  private get clientFirstName(): string {
    return (this.selectedClientRecord?.firstName || this.getSelectedClientName().split(/\s+/)[0] || '').trim();
  }

  /** « 3 × 10 · 60 kg · repos 2 min », « 20 min ». */
  exerciseText(line: ExerciseLine): string {
    const sets = this.setsText(line.sets, line.cardio, line.timed);
    if (!line.restSeconds) return sets;
    const minutes = Math.floor(line.restSeconds / 60);
    const seconds = line.restSeconds % 60;
    const rest = minutes ? (seconds ? `${minutes} min ${seconds}` : `${minutes} min`) : `${seconds} s`;
    return [sets, this.translate.instant('CALENDAR_REST', { time: rest })].filter(Boolean).join(' · ');
  }

  /** « Avoine 80 g, Œufs 3, Banane 1 +2 ». */
  mealFoods(meal: MealLine): string {
    const shown = meal.foods.slice(0, 4).join(', ');
    return meal.foods.length > 4 ? `${shown} +${meal.foods.length - 4}` : shown;
  }

  /* Drag a workout onto another day of its program (C4): the two days change places; on an empty day it moves there. */
  dragging: WorkoutProgram | NutritionProgram | null = null;
  /** The row of the dragged day (a day moves inside its program, so inside its row). */
  dragKind: CalendarType = 'workout';
  dropDate: string | null = null;
  dropKind: CalendarType = 'workout';
  movingDay = false;

  onDayDragStart(event: DragEvent, cell: WeekCell<WorkoutProgram | NutritionProgram>, kind: CalendarType = 'workout'): void {
    if (!cell.movable || this.movingDay || this.pick) {
      event.preventDefault();
      return;
    }
    this.dragging = cell.item;
    this.dragKind = kind;
    event.dataTransfer?.setData('text/plain', cell.item.id);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  }

  onDayDragEnd(): void {
    this.dragging = null;
    this.dropDate = null;
  }

  /** The day of the dragged day's program on that date, in its row, when it can go there (K1-K3, C4). */
  private dropTargetOf(day: WeekRowDay, kind: CalendarType): WorkoutProgram | NutritionProgram | null {
    const moving = this.dragging;
    if (!moving || kind !== this.dragKind || !this.canWrite(kind) || day.dateString === moving.date || day.dateString < this.ruleToday) return null;
    const cells: WeekCell<WorkoutProgram | NutritionProgram>[] = kind === 'workout' ? day.workout : day.nutrition;
    const target = cells.find((cell) => cell.item.programId === moving.programId)?.item || null;
    return target && !this.isLocked(kind, target) ? target : null;
  }

  onDayDragOver(event: DragEvent, day: WeekRowDay, kind: CalendarType = 'workout'): void {
    if (!this.dropTargetOf(day, kind)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    this.dropDate = day.dateString;
    this.dropKind = kind;
  }

  onDayDragLeave(day: WeekRowDay): void {
    if (this.dropDate === day.dateString) this.dropDate = null;
  }

  /** The id of a day for the server (a nutrition empty day has a calendar id of its own). */
  private dayIdOf(kind: CalendarType, item: WorkoutProgram | NutritionProgram): string {
    return kind === 'nutrition' ? (item as NutritionProgram).dayId || item.id : item.id;
  }

  /** A day not done, not past, in a program not stopped: it can move, receive a copy, rest. */
  isLocked(kind: CalendarType, item: WorkoutProgram | NutritionProgram): boolean {
    if (kind === 'workout') return this.isDayLocked(item as WorkoutProgram);
    return !!item.done || (!!item.date && item.date < this.ruleToday)
      || this.nutritionRanges.some((range) => range.programId === item.programId && range.locked);
  }

  onDayDrop(event: DragEvent, day: WeekRowDay, kind: CalendarType = 'workout'): void {
    event.preventDefault();
    const moving = this.dragging;
    const target = this.dropTargetOf(day, kind);
    this.onDayDragEnd();
    if (!moving?.programId || !target) return;
    this.movingDay = true;
    this.programSchedule.swapDays(moving.programId, this.dayIdOf(kind, moving), this.dayIdOf(kind, target))
      .pipe(finalize(() => (this.movingDay = false)))
      .subscribe({
        next: (result) => {
          const date = (value: string) => (this.parseCalendarDate(value) || new Date())
            .toLocaleDateString(this.calendarLocale, { weekday: 'long', day: 'numeric', month: 'long' });
          const title = target.emptyDay
            ? this.translate.instant('CALENDAR_DAY_MOVED', { date: date(target.date) })
            : this.translate.instant('CALENDAR_DAYS_SWAPPED', { first: date(moving.date), second: date(target.date) });
          const details = result.restedDayId ? [this.translate.instant('CALENDAR_LEFT_REST', { date: date(moving.date) })] : [];
          // The toast reads the calendar again (and offers « Annuler »).
          this.programSchedule.announceCalendarChange(result.undoId, title, details);
        },
        error: (err) => this.toast.error(this.calendarChangeError(err)),
      });
  }

  /** Why the server refused a change of a day (K1-K3, A9). */
  private calendarChangeError(err: any): string {
    const code = err?.error?.code;
    // The head coach's settings (team space): said as such, not « Réessayez ».
    if (code === 'TEAM_MODULE_READ_ONLY') return this.translate.instant('COACH_TEAM_REFUSED_READ_ONLY');
    if (typeof code === 'string' && code.startsWith('TEAM_')) return this.translate.instant('COACH_TEAM_REFUSED');
    if (code === 'PROGRAM_LOCKED') return this.translate.instant('ASSIGN_FLOW.LOCKED_ERROR');
    if (code === 'DAY_DONE') return this.translate.instant('CALENDAR_DAY_DONE');
    if (code === 'DAY_PAST') return this.translate.instant('CALENDAR_DAY_PAST_MOVE');
    if (code === 'PROGRAM_GAP') return this.translate.instant('CALENDAR_CHANGE_GAP');
    return this.translate.instant('CALENDAR_CHANGE_ERROR');
  }

  /* « Copier une semaine » (C4): the editor's « Dupliquer la semaine » window, onto empty days only (the user's choice). */
  copyWeek: {
    kind: CalendarType; programId: string; dayCount: number; sourceWeek: number; weekOffset: number; startDate: string;
    filled: boolean[]; locked: boolean[];
  } | null = null;
  /** A workout program and a nutrition plan in the week shown: the button asks which one to copy. */
  copyWeekMenu = false;
  /**
   * Calendar check 2026-12-25 (S28): the kinds whose week shown can be copied. « Copier une semaine » shows in the week
   * view only, when a program built in the app (not a PDF / Excel one) still open to changes covers the week and the
   * coach may change it. Before, it showed in the week and day views, even without a program, and said so after the click.
   */
  copyWeekKinds: CalendarType[] = [];

  private weekCopyKinds(): CalendarType[] {
    if (this.currentView !== 'week') return [];
    return (['workout', 'nutrition'] as CalendarType[])
      .filter((kind) => this.canWrite(kind) && !!this.copyWeekProgram(kind));
  }

  /** The program of that type in the week shown that can still change (the one with the most days in it). */
  private copyWeekProgram(kind: CalendarType): PlanRange | null {
    const days = this.getWeekDates().map((date) => this.formatDateToYYYYMMDD(date));
    return (kind === 'workout' ? this.workoutRanges : this.nutritionRanges)
      .filter((range) => !range.locked && range.start <= days[6] && days[0] <= range.end)
      .sort((a, b) => days.filter((date) => b.start <= date && date <= b.end).length
        - days.filter((date) => a.start <= date && date <= a.end).length)[0] || null;
  }

  /** « Copier une semaine »: the workout week or the nutrition week; with both in the week shown, the coach chooses. */
  onCopyWeekClick(event: Event): void {
    event.stopPropagation();
    const kinds = this.weekCopyKinds();
    if (kinds.length > 1) {
      this.copyWeekMenu = !this.copyWeekMenu;
      return;
    }
    this.openCopyWeek(kinds[0] || 'workout');
  }

  /** The program of the week shown, with its days as the copy window reads them (filled, locked). */
  openCopyWeek(kind: CalendarType = 'workout'): void {
    this.copyWeekMenu = false;
    const days = this.getWeekDates().map((date) => this.formatDateToYYYYMMDD(date));
    const today = this.ruleToday;
    const program = this.copyWeekProgram(kind);
    const plan = program ? (kind === 'workout' ? this.workoutPlansById : this.mealPlansById).get(program.programId) : null;
    if (!program || !plan) {
      this.toast.info(this.translate.instant('CALENDAR_COPY_NO_PROGRAM'));
      return;
    }
    let filled: boolean[];
    let locked: boolean[];
    let dayCount: number;
    if (kind === 'workout') {
      dayCount = Math.max((plan.workoutDays || []).length, this.daysBetween(program.start, program.end) + 1);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const dayAt = (index: number) => (plan.workoutDays || []).find((day: any) => Number(day?.dayNumber) === index + 1);
      filled = Array.from({ length: dayCount }, (_, index) => {
        const day = dayAt(index);
        return !!day && (day.restDay === true || workoutReport(day).exercises.length > 0);
      });
      locked = Array.from({ length: dayCount }, (_, index) =>
        this.addDays(program.start, index) < today || workoutDayActive(dayAt(index)));
    } else {
      // The days of the plan as the calendar shows them (a free day is filled, a day without meal nor target is empty).
      const items = this.nutritionPrograms.filter((item) => item.programId === program.programId);
      const dayAt = (index: number) => items.find((item) => Number(item.dayNumber) === index + 1);
      dayCount = Math.max(items.length, this.daysBetween(program.start, program.end) + 1);
      filled = Array.from({ length: dayCount }, (_, index) => {
        const item = dayAt(index);
        return !!item && !item.emptyDay;
      });
      locked = Array.from({ length: dayCount }, (_, index) =>
        this.addDays(program.start, index) < today || !!dayAt(index)?.done);
    }
    // Calendar check 2026-12-25 (G3): the 7 days shown are copied, Monday on Monday. Before, the program's own week
    // (counted from its first day) was copied: a program started on a Wednesday copied Wednesday to Tuesday, and the
    // window said only « Semaine 2 ». Week 1 now starts on the first day shown on or before the program's start.
    const shown = this.signedDaysBetween(program.start, days[0]);
    const intoWeek = ((shown % 7) + 7) % 7;
    const weekOffset = intoWeek ? intoWeek - 7 : 0;
    this.copyWeek = {
      kind,
      programId: program.programId,
      dayCount,
      sourceWeek: (shown - weekOffset) / 7 + 1,
      weekOffset,
      startDate: program.start,
      filled,
      locked,
    };
  }

  confirmCopyWeek(copies: DayCopy[]): void {
    const target = this.copyWeek;
    this.copyWeek = null;
    if (!target || !copies.length) return;
    // « Remplacer aussi les jours déjà remplis » ticked: the window then sends filled days too.
    const replace = copies.some((copy) => target.filled[copy.to]);
    this.programSchedule.copyDays(target.programId,
      copies.map((copy) => ({ from: (copy.from ?? 0) + 1, to: copy.to + 1 })), false, replace)
      .subscribe({
        next: (result) => {
          const start = (target.kind === 'workout' ? this.workoutRanges : this.nutritionRanges)
            .find((range) => range.programId === target.programId)?.start || '';
          const date = (day: number) => (this.parseCalendarDate(this.addDays(start, day - 1)) || new Date())
            .toLocaleDateString(this.calendarLocale, { weekday: 'short', day: 'numeric', month: 'short' });
          const details = result.skipped
            .filter((skip) => skip.reason !== 'EMPTY_SOURCE')
            .map((skip) => this.translate.instant(`CALENDAR_COPY_SKIPPED_${skip.reason}`, { date: date(skip.day) }));
          this.programSchedule.announceCalendarChange(result.undoId,
            this.translate.instant(result.copied.length === 1 ? 'CALENDAR_DAYS_COPIED_ONE' : 'CALENDAR_DAYS_COPIED',
              { count: result.copied.length }), details);
        },
        error: (err) => this.toast.error(this.calendarChangeError(err)),
      });
  }

  /** A day of the week clicked: its panel opens under the week (again: it closes). */
  /**
   * A day of the week clicked: its card or chip shows only that subject under the week (`focus`), the day itself
   * shows everything. The same click again closes it.
   */
  selectDay(date: string, focus: DaySubject | null = null): void {
    const same = this.selectedDate === date && this.dayFocus === focus;
    this.selectedDate = same ? null : date;
    this.dayFocus = same ? null : focus;
    this.dayDetail = this.selectedDate ? this.buildDayDetail(this.selectedDate) : null;
    if (this.selectedDate && !this.sidePanel) {
      // Once drawn: the panel comes into view (it is under the week; on the side, it is already in view).
      setTimeout(() => document.querySelector('.day-panel')?.scrollIntoView({ behavior: 'smooth', block: this.narrow ? 'start' : 'nearest' }));
    }
  }

  /** « Voir toute la journée » in a panel showing one subject. */
  showWholeDay(): void {
    if (!this.selectedDate) return;
    this.dayFocus = null;
    this.dayDetail = this.buildDayDetail(this.selectedDate);
  }

  /** The subject shown alone in the panel, in words (« Nutrition »). */
  focusLabel(focus: DaySubject): string {
    const subject = this.monthSubjects.find((item) => item.key === focus);
    return subject ? this.translate.instant(subject.label) : '';
  }

  closeDay(): void {
    this.selectedDate = null;
    this.dayFocus = null;
    this.dayDetail = null;
  }

  /** The workout day in the program's editor (L4): changed there, or read there when done or past (K1). */
  openWorkoutEditor(item: WorkoutProgram): void {
    // The day's window over this calendar (« Tout le programme » in it opens the editor's page).
    this.openDayWindow('workout', item);
  }

  /** « Décaler la suite » of the program of that day: the window of the client's tabs. */
  shiftFrom(kind: CalendarType, item: WorkoutProgram | NutritionProgram): void {
    if (!item.programId) return;
    this.shiftTarget = {
      kind: kind === 'workout' ? 'WORKOUT' : 'NUTRITION',
      item: { id: item.programId, name: item.programName || item.title } as OverviewItem,
    };
  }

  onShiftSaved(): void {
    this.shiftTarget = null;
    this.refreshCalendar();
  }

  /** A program not stopped nor finished: its days can still move (A9). */
  /**
   * « Retirer ce programme »: the window opens at once with the days the client did as the calendar knows them, then
   * with the tab's own figures (the same request as the « Programmes » tab), so it says exactly what the tab says.
   */
  removeFrom(kind: CalendarType, item: WorkoutProgram | NutritionProgram): void {
    const id = item.programId;
    if (!id || !this.selectedClient) return;
    const plan = (kind === 'workout' ? this.workoutPlansById : this.mealPlansById).get(id);
    const days: unknown[] = (kind === 'workout' ? plan?.workoutDays : plan?.mealDays) || [];
    const doneDays = days.filter((day) => (kind === 'workout' ? workoutDayActive(day) : mealDayActive(day))).length;
    // Its dates at once (the window says which days leave the calendar), then the tab's own figures.
    const startDate = (plan as { startDate?: string } | undefined)?.startDate || null;
    const endDate = (plan as { endDate?: string } | undefined)?.endDate || null;
    const stoppedAt = (plan as { stoppedAt?: string } | undefined)?.stoppedAt || null;
    this.removeTarget = {
      kind,
      item: { id, name: item.programName || item.title, file: false, doneDays, startDate, endDate, stoppedAt } as OverviewItem,
    };
    this.programSchedule.overview(kind === 'workout' ? 'WORKOUT' : 'NUTRITION', this.selectedClient).subscribe({
      next: (overview) => {
        const found = [overview.current?.program, overview.next?.program, ...overview.upcoming, ...overview.finished]
          .find((program) => program?.id === id);
        if (found && this.removeTarget?.item.id === id && !this.removing) this.removeTarget = { kind, item: found };
      },
      error: () => {
        // The calendar's figures stay.
      },
    });
  }

  confirmRemove(): void {
    const target = this.removeTarget;
    if (!target || this.removing) return;
    this.removing = true;
    const removal = target.kind === 'workout'
      ? this.workoutService.deleteWorkout(target.item.id, true)
      : this.nutritionService.deleteNutritionPlan(target.item.id, true);
    removal.subscribe({
      next: () => {
        this.removing = false;
        this.removeTarget = null;
        this.toast.show({ type: 'success', title: this.translate.instant('CLIENT_PROGRAMS.REMOVED') });
        // The calendar reads its months again, the client's tabs too.
        this.programSchedule.changed$.next();
      },
      error: (error) => {
        this.removing = false;
        // The client already trained in it: the server keeps it (its history), and says so.
        if (isHasActivityError(error)) {
          this.removeTarget = null;
          const key = target.kind === 'workout' ? 'CLIENT_PROGRAMS.REMOVE_HAS_ACTIVITY' : 'CLIENT_PROGRAMS.REMOVE_HAS_ACTIVITY_NUTRITION';
          this.toast.show({ type: 'warning', title: this.translate.instant(key), duration: 10000 });
          return;
        }
        this.toast.show({ type: 'error', title: this.translate.instant('CLIENT_PROGRAMS.REMOVE_FAILED') });
      },
    });
  }

  canShift(item: WorkoutProgram | NutritionProgram): boolean {
    const ranges = this.workoutRanges.some((range) => range.programId === item.programId) ? this.workoutRanges : this.nutritionRanges;
    const range = ranges.find((candidate) => candidate.programId === item.programId);
    return !!range && !range.locked;
  }

  /** A check-in's answers: the window of the client profile (inside it), else the profile opens on it. */
  openCheckIn(checkIn: CalendarCheckIn): void {
    // Not sent yet (2026-12-09): no answers to show; the client's check-ins open, where the send is seen and changed.
    if (checkIn.state === 'PLANNED') {
      if (this.profileAction.observed) {
        this.profileAction.emit({ type: 'checkins' });
        return;
      }
      this.rememberPlace();
      void this.router.navigate(['/clients/profil-client', this.selectedClient], { queryParams: { tab: 'checkins' } });
      return;
    }
    if (this.profileAction.observed) {
      // The window's title is the form's name (as in the check-ins tab, which adds it to its assignments).
      this.profileAction.emit({ type: 'checkin', assignment: { ...checkIn, formName: checkIn.title } });
      return;
    }
    this.rememberPlace();
    void this.router.navigate(['/clients/profil-client', this.selectedClient], { queryParams: { tab: 'checkins', assignmentId: checkIn.id } });
  }

  /**
   * What the day panel offers on a check-in (2026-12-29, the same place as the programs): « Retirer ce questionnaire »
   * on one sent and not answered, « Arrêter les envois » on a send to come that comes back, « Arrêter l'envoi » on a
   * single one. Nothing on an answered one (or sent back for a correction): its answers are the client's history. An
   * assistant gets it with « Suivi » to change only.
   */
  checkInAction(checkIn: CalendarCheckIn): 'withdraw' | 'stop' | 'stopOnce' | null {
    if (!this.teamAllows('TRACKING', true) || this.checkInBusy) return null;
    if (checkIn.state === 'PLANNED') return checkIn.repeats === false ? 'stopOnce' : 'stop';
    if (checkIn.state === 'RECEIVED' || checkIn.hasAnswers || checkIn.submittedAt
      || checkIn.status === 'SUBMITTED' || checkIn.status === 'REVIEWED') return null;
    return 'withdraw';
  }

  /** A check-in being withdrawn or a send being stopped: one at a time. */
  checkInBusy: string | null = null;

  /** « 8 décembre »: the day of a date or an instant, in the calendar's language (no « déc.. » before a period). */
  private checkInDay(value: string | null | undefined): string {
    if (!value) return '';
    const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString(this.calendarLocale, { day: 'numeric', month: 'long' });
  }

  /**
   * « Retirer « Bilan hebdo » ? Envoyé le 8 déc. Sami ne le verra plus dans son application. » then « Arrêter les envois »
   * (or « Arrêter l'envoi ») the same way: one short window that says which one, then the calendar reads its days again.
   */
  async removeCheckIn(checkIn: CalendarCheckIn): Promise<void> {
    const action = this.checkInAction(checkIn);
    if (!action) return;
    const title = (checkIn.title || '').trim() || this.translate.instant('CALENDAR_ROW_CHECKINS');
    const client = this.clientFirstName || this.translate.instant('CHECKIN_REMOVE.YOUR_CLIENT');
    const sent = this.checkInDay(checkIn.assignedAt);
    const options = action === 'withdraw'
      ? { title: 'CHECKIN_REMOVE.WITHDRAW_TITLE', text: sent ? 'CHECKIN_REMOVE.WITHDRAW_TEXT' : 'CHECKIN_REMOVE.WITHDRAW_TEXT_NO_DATE',
        confirm: 'CHECKIN_REMOVE.WITHDRAW_CONFIRM', icon: 'trash-2' }
      : action === 'stop'
        ? { title: 'CHECKIN_REMOVE.STOP_TITLE', text: 'CHECKIN_REMOVE.STOP_TEXT', confirm: 'CHECKIN_REMOVE.STOP', icon: 'x-circle' }
        : { title: 'CHECKIN_REMOVE.STOP_ONCE_TITLE', text: 'CHECKIN_REMOVE.STOP_ONCE_TEXT', confirm: 'CHECKIN_REMOVE.STOP_ONCE', icon: 'x-circle' };
    this.checkInAsking = true;
    const confirmed = await this.confirmDialog.ask({
      ...options,
      params: { title, client, date: action === 'withdraw' ? sent : this.checkInDay(checkIn.date) },
      cancel: 'CANCEL',
    });
    // Échap closed the window, not the day panel (onEscape runs after it).
    setTimeout(() => (this.checkInAsking = false));
    if (!confirmed) return;
    this.checkInBusy = checkIn.id;
    const request$ = action === 'withdraw'
      ? this.assignmentsApi.cancel(checkIn.id)
      : this.formsApi.deleteClientScheduleItem(checkIn.id);
    request$.subscribe({
      next: () => {
        this.checkInBusy = null;
        const done = action === 'withdraw' ? 'PROFILE_CHECKINS.WITHDRAWN' : action === 'stop' ? 'CHECKIN_REMOVE.STOPPED' : 'CHECKIN_REMOVE.STOPPED_ONCE';
        this.toast.show({ type: 'success', title: this.translate.instant(done) });
        // The calendar reads its months again (the client's tabs too).
        this.programSchedule.changed$.next();
      },
      error: (error) => {
        this.checkInBusy = null;
        // The client answered meanwhile: it stays (its answers are history), and the calendar shows it as it is.
        if (error?.error?.code === CHECKIN_HAS_ANSWERS) {
          this.toast.show({ type: 'warning', title: this.translate.instant('CHECKIN_REMOVE.HAS_ANSWERS'), duration: 8000 });
          this.programSchedule.changed$.next();
          return;
        }
        // Already gone (stopped elsewhere): the calendar is read again.
        if (error?.status === 404) {
          this.programSchedule.changed$.next();
          return;
        }
        const failed = action === 'withdraw' ? 'CHECKIN_REMOVE.WITHDRAW_FAILED' : 'CHECKIN_REMOVE.STOP_FAILED';
        this.toast.show({ type: 'error', title: this.translate.instant(failed) });
      },
    });
  }

  /** The confirm window of a check-in is open: Échap closes it, not the day panel. */
  private checkInAsking = false;

  /** « Envoyer un message »: the client's Discussion tab. */
  /** « Fiche » next to the client: their profile (the calendar remembers its place for the way back). */
  openClientProfile(): void {
    if (!this.selectedClient) return;
    this.rememberPlace();
    void this.router.navigate(['/clients/profil-client', this.selectedClient]);
  }

  /** « Message » next to the client: the chat opens over the calendar, which stays as it is. */
  messageClient(): void {
    if (this.selectedClient) this.chatService.openPanelWithClient(String(this.selectedClient));
  }

  sendMessage(): void {
    if (this.profileAction.observed) {
      this.profileAction.emit({ type: 'chat' });
      return;
    }
    this.rememberPlace();
    void this.router.navigate(['/clients/profil-client', this.selectedClient], { queryParams: { tab: 'chat' } });
  }

  /** « 4 × 8 · 60 kg », « 8, 8, 7 · 62 kg », « 20 min », « 3 × 30 s · 10 kg ». */
  setsText(lines: { reps: number | null; weight: number | null; duration: number | null; seconds?: number | null }[], cardio: boolean, timed = false): string {
    if (!lines.length) return '';
    // Exercice au temps (measure = TIME, ou ancienne donnée sans répétitions) : secondes, même si un ancien nombre de
    // répétitions est resté dans la série. Un cardio au temps sans secondes garde ses minutes (plus bas).
    const hasSeconds = lines.some((line) => line.seconds != null && line.seconds > 0);
    if ((timed && hasSeconds) || lines.every((line) => line.reps == null && line.seconds != null)) {
      const secs = lines.map((line) => (line.seconds == null ? '–' : String(line.seconds)));
      const text = secs.every((value) => value === secs[0])
        ? `${lines.length > 1 ? `${lines.length} × ` : ''}${secs[0]} s`
        : `${secs.join(', ')} s`;
      return text + this.weightText(lines);
    }
    if (cardio) {
      const minutes = lines.reduce((sum, line) => sum + (line.duration || 0), 0);
      return minutes ? `${lines.length > 1 ? `${lines.length} × ` : ''}${Math.round(minutes / lines.length)} min` : `${lines.length}`;
    }
    const reps = lines.map((line) => (line.reps == null ? '–' : String(line.reps)));
    const sameReps = reps.every((value) => value === reps[0]);
    return (sameReps ? `${lines.length} × ${reps[0]}` : reps.join(', ')) + this.weightText(lines);
  }

  /** « · 60 kg » : the heaviest set, or nothing. */
  private weightText(lines: { weight: number | null }[]): string {
    const weights = lines.map((line) => line.weight).filter((weight): weight is number => weight != null && weight > 0);
    // Converted weights (lb ↔ kg) come with many decimals: « 6.8 kg », not « 6.8038855501505315 kg ».
    return weights.length ? ` · ${Math.round(Math.max(...weights) * 10) / 10} ${this.weightUnitLabel}` : '';
  }

  exerciseStateText(state: string): string {
    return this.translate.instant(`CALENDAR_EXERCISE_${state}`);
  }

  mealStateText(state: string): string {
    return this.translate.instant(state ? `CALENDAR_MEAL_${state}` : 'CALENDAR_MEAL_NONE');
  }

  taskStateText(status: string): string {
    return this.translate.instant(`CALENDAR_TASK_${status || 'UPCOMING'}`);
  }

  checkInTone(checkIn: CalendarCheckIn): string {
    return checkInTone(checkIn.state);
  }

  checkInStateText(checkIn: CalendarCheckIn): string {
    if (checkIn.state === 'RECEIVED') return this.translate.instant(checkIn.reviewed ? 'CALENDAR_CHECKIN_REVIEWED' : 'CALENDAR_CHECKIN_RECEIVED');
    if (checkIn.state === 'PLANNED') return this.translate.instant('CALENDAR_CHECKIN_PLANNED');
    return this.translate.instant(checkIn.state === 'LATE' ? 'CALENDAR_CHECKIN_LATE' : 'CALENDAR_CHECKIN_UPCOMING');
  }

  trackDay(_: number, day: { dateString: string }): string {
    return day.dateString;
  }

  /**
   * A feeling of the nutrition day in the coach's language. The web app saves LOW / GOOD / HIGH..., the mobile app
   * the label of the client's language (« Low », « Faible »...): both read the same; an unknown value shows as it is.
   */
  feelingText(kind: 'HUNGER' | 'ENERGY' | 'DIGESTION', value: string): string {
    const levels: Record<string, string> = {
      low: 'LOW', faible: 'LOW', basse: 'LOW',
      good: 'GOOD', balanced: 'GOOD', 'équilibrée': 'GOOD', steady: 'GOOD', stable: 'GOOD', bonne: 'GOOD',
      high: 'HIGH', 'élevée': 'HIGH', haute: 'HIGH',
      poor: 'POOR', mauvaise: 'POOR',
      great: 'GREAT', super: 'GREAT',
    };
    const level = levels[String(value || '').trim().toLowerCase()];
    const key = `CALENDAR_FEELING_${kind}_${level}`;
    const text = level ? this.translate.instant(key) : '';
    return text && text !== key ? text : value;
  }

  /** The day's tasks, one per line, with their state (hint of the tasks cell). */
  tasksHint(tasks: TaskCalendarItem[]): string {
    return tasks.map((task) => `${task.title} · ${this.taskStateText(task.status)}`).join('\n');
  }

  /** The weeks of the month, Monday first; the days of the months around are empty cells. */
  /**
   * The month as a follow-up map (lot C, C3): both types at once, each day with one mark per subject (workout,
   * nutrition, tasks, check-ins) whose symbol says its state, each week with its follow-up rate; the files of both
   * types as bands. A click on a day opens it (« Ce jour-là »).
   */
  private buildMonthWeeks(): CalendarWeek[] {
    const year = this.currentDate.getFullYear();
    const month = this.currentDate.getMonth();
    const count = this.getDaysInMonth(year, month);
    const lead = (this.getFirstDayOfMonth(year, month) + 6) % 7;
    const seen = new Set<string>();
    // The files of the types chosen, arranged again together (two files never share a row).
    const files = arrangeFiles([
      ...(this.monthShows('workout') ? this.visibleFilesOf('workout') : []),
      ...(this.monthShows('nutrition') ? this.visibleFilesOf('nutrition') : []),
    ].map((file) => ({ ...file })));
    const weeks: CalendarWeek[] = [];
    for (let cell = 0; cell < lead + count; cell += 7) {
      const days = Array.from({ length: 7 }, (_, col) => {
        const day = cell + col - lead + 1;
        if (day < 1 || day > count) return null;
        const calendarDay = this.calendarDay(new Date(year, month, day));
        calendarDay.marks = this.monthMarks(calendarDay.dateString).filter((mark) => this.monthShows(mark.subject));
        calendarDay.plan = this.monthPlan(calendarDay.date);
        return calendarDay;
      });
      const week = this.buildWeek(days, seen, files);
      week.rate = this.followUpRate(days);
      weeks.push(week);
    }
    return weeks;
  }

  /** The marks of a day in the month: what was planned for each subject and how it went (C3). */
  private monthMarks(date: string): MonthMark[] {
    const marks: MonthMark[] = [];
    (this.workoutByDate.get(date) || []).forEach((item) => {
      const status = this.calendarDayStatus(item, date, true);
      const text = item.restDay ? this.translate.instant('CLIENT_PROGRAMS.REST_TITLE_WORKOUT')
        : item.emptyDay ? status.text : this.calendarWorkoutName(item);
      marks.push({ subject: 'workout', icon: 'fitness_center', tone: status.tone, text, hint: item.emptyDay ? text : `${text} · ${status.text}` });
    });
    (this.nutritionByDate.get(date) || []).forEach((item) => {
      const status = this.calendarDayStatus(item, date, false);
      const text = item.emptyDay ? status.text : this.calendarNutritionTitle(item);
      marks.push({ subject: 'nutrition', icon: 'restaurant', tone: status.tone, text, hint: item.emptyDay ? text : `${text} · ${status.text}` });
    });
    const checkIns = this.checkInsByDate.get(date) || [];
    const tasks = (this.tasksByDate.get(date) || [])
      .filter((task) => !isCheckInTask(task, checkIns));
    if (tasks.length) {
      marks.push({
        subject: 'tasks',
        icon: 'checklist',
        tone: tasksTone(tasks) || 'planned',
        text: this.translate.instant('CALENDAR_TASKS_DONE', { done: tasks.filter((task) => task.status === 'DONE').length, total: tasks.length }),
        hint: this.tasksHint(tasks),
      });
    }
    if (checkIns.length) {
      const late = checkIns.some((checkIn) => checkIn.state === 'LATE');
      const received = checkIns.every((checkIn) => checkIn.state === 'RECEIVED');
      marks.push({
        subject: 'checkins',
        icon: 'assignment',
        tone: late ? 'missed' : received ? 'done' : 'planned',
        text: checkIns.length > 1 ? this.translate.instant('CALENDAR_CHECKINS_COUNT', { count: checkIns.length })
          : this.checkInStateText(checkIns[0]),
        hint: checkIns.map((checkIn) => `${checkIn.title || this.translate.instant('CALENDAR_ROW_CHECKINS')} · ${this.checkInStateText(checkIn)}`).join('\n'),
      });
    }
    return marks;
  }

  /** A day's cards in the month: the week's ones, of the subjects chosen only. */
  private monthPlan(date: Date): WeekRowDay {
    const plan = this.rowDay(date);
    if (!this.monthShows('workout')) plan.workout = [];
    if (!this.monthShows('nutrition')) plan.nutrition = [];
    if (!this.monthShows('tasks')) plan.tasks = [];
    if (!this.monthShows('checkins')) plan.checkIns = [];
    plan.files = plan.files.filter((file) => this.monthShows(file.kind || 'workout'));
    return plan;
  }

  monthShows(subject: DaySubject): boolean {
    return this.monthShow.includes(subject);
  }

  /** The only subject still shown: it cannot be turned off (a click did nothing, with no sign why: 2026-12-30). */
  monthShowLocked(subject: DaySubject): boolean {
    return this.monthShow.length === 1 && this.monthShows(subject);
  }

  /** A subject of the month on or off (one at least stays), kept on this browser. */
  toggleMonthShow(subject: DaySubject): void {
    const on = this.monthShows(subject);
    if (on && this.monthShow.length === 1) return;
    this.monthShow = on ? this.monthShow.filter((item) => item !== subject)
      : this.monthSubjects.map((item) => item.key).filter((key) => key === subject || this.monthShows(key));
    try {
      localStorage.setItem('yo-coach.calendar-month-show', this.monthShow.join(','));
    } catch {
      // No storage: the choice lasts until the page closes.
    }
    this.updateMonthGrid();
  }

  /** The month shows the workouts at first: one subject reads well (CC-24). */
  private readMonthShow(): DaySubject[] {
    const all: DaySubject[] = ['workout', 'nutrition', 'tasks', 'checkins'];
    try {
      const kept = (localStorage.getItem('yo-coach.calendar-month-show') || '').split(',')
        .filter((key): key is DaySubject => all.includes(key as DaySubject));
      return kept.length ? kept : ['workout'];
    } catch {
      return ['workout'];
    }
  }

  private monthDayOf(date: string): CalendarDay | null {
    for (const week of this.monthWeeks) {
      const day = week.days.find((item) => item?.dateString === date);
      if (day) return day;
    }
    return null;
  }

  /** « mardi 20 octobre ». */
  longDate(date: Date): string {
    return date.toLocaleDateString(this.calendarLocale, { weekday: 'long', day: 'numeric', month: 'long' });
  }

  /** What was due in the week and how much of it was done: done counts 1, started half, missed 0 (C3). */
  private followUpRate(days: (CalendarDay | null)[]): number | null {
    let due = 0;
    let done = 0;
    days.forEach((day) => (day?.marks || []).forEach((mark) => {
      if (mark.tone === 'done') { due++; done++; }
      else if (mark.tone === 'partial') { due++; done += 0.5; }
      else if (mark.tone === 'missed') due++;
    }));
    return due ? Math.round((done / due) * 100) : null;
  }

  /** A day of the month clicked: the day view opens on it (« Ce jour-là »). */
  openDay(date: string): void {
    // While a day is being picked, the cell's click is for the card under it (onCardClick).
    if (this.pick) return;
    if (this.narrow && this.currentView === 'month') {
      this.selectedDate = date;
      this.monthDay = this.monthDayOf(date);
      setTimeout(() => document.querySelector('.month-day')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
      return;
    }
    this.openDayView(date);
  }

  openDayView(date: string): void {
    const parsed = this.parseCalendarDate(date);
    if (!parsed) return;
    this.currentDate = parsed;
    this.setView('day');
  }

  /** The symbol of a state, in the brand's sober UI: ✓ done, ✗ missed, ◐ started, today, to come, rest, to fill. */
  statusIcon(tone: string | null | undefined): string {
    switch (tone) {
      case 'done': return 'check_circle';
      case 'missed': return 'cancel';
      case 'partial': return 'timelapse';
      case 'today': return 'today';
      case 'rest': return 'bedtime';
      case 'empty': return 'add_circle_outline';
      default: return 'schedule';
    }
  }

  /** A meal's or a task's state as a tone (the same symbols as the days). */
  mealTone(state: string): string {
    return state === 'AS_PLANNED' ? 'done' : state === 'SKIPPED' ? 'missed' : state === 'MODIFIED' ? 'partial' : 'planned';
  }

  taskTone(status: string): string {
    return status === 'DONE' ? 'done' : status === 'MISSED' ? 'missed' : 'planned';
  }

  exerciseTone(state: string): string {
    return state === 'DONE' ? 'done' : state === 'MISSED' ? 'missed' : state === 'PARTIAL' ? 'partial' : 'planned';
  }

  /** « Voir le lundi 3 novembre » for a day of the month (its button). */
  dayLabel(date: Date): string {
    return this.translate.instant('CALENDAR_OPEN_DAY', {
      date: date.toLocaleDateString(this.calendarLocale, { weekday: 'long', day: 'numeric', month: 'long' }),
    });
  }

  private calendarDay(date: Date): CalendarDay {
    const dateString = this.formatDateToYYYYMMDD(date);
    return {
      date,
      dateString,
      dayNumber: date.getDate(),
      isToday: this.isToday(date),
      weekdayLabel: date.toLocaleDateString(this.calendarLocale, { weekday: 'short' }).toUpperCase(),
      items: this.getItemsForDay(dateString),
      covered: false,
    };
  }

  /**
   * One row of days and the files over it (K4, `weekBands`). `seen` holds the files already drawn on the screen:
   * only their first piece carries the dates.
   */
  private buildWeek(days: (CalendarDay | null)[], seen: Set<string>, files: CalendarFile[] = this.visibleFiles): CalendarWeek {
    const { bands, lanes, covered } = weekBands(days.map((day) => day?.dateString || null), files, seen);
    days.forEach((day, col) => {
      if (day) day.covered = covered[col];
    });
    return {
      key: days.find(Boolean)?.dateString || '',
      days,
      bands,
      rows: ['auto', ...Array.from({ length: lanes }, () => (this.narrow ? '8px' : '32px')), 'minmax(0, 1fr)'].join(' '),
    };
  }

  trackWeek(_: number, week: CalendarWeek): string {
    return week.key;
  }

  trackBand(_: number, band: FileBand): string {
    return band.file.programId;
  }

  /** « 3 nov. – 30 nov. 2026 ». */
  fileDates(file: CalendarFile): string {
    const date = (value: string, withYear: boolean) => {
      const [year, month, day] = value.split('-').map(Number);
      return new Date(year, month - 1, day).toLocaleDateString(this.calendarLocale, {
        day: 'numeric',
        month: 'short',
        year: withYear ? 'numeric' : undefined,
      });
    };
    const sameYear = file.start.slice(0, 4) === file.end.slice(0, 4);
    return `${date(file.start, !sameYear)} – ${date(file.end, true)}`;
  }

  fileKind(file: CalendarFile): string {
    return this.translate.instant(file.resourceType === 'EXCEL' ? 'EXCEL_PROGRAM' : 'PDF_PROGRAM');
  }

  /** The band's hint: what it is, its dates, what a click does; on a day, whether the client ticked it. */
  fileHint(file: CalendarFile, date?: string): string {
    const hint = this.translate.instant('CALENDAR_FILE_HINT', { name: file.name, kind: this.fileKind(file), dates: this.fileDates(file) });
    const state = date ? this.fileDayText(file, date) : '';
    return state ? `${state} · ${hint}` : hint;
  }

  /**
   * Audit PDF/Excel du calendrier 2026-12-25 (point 1): whether the client ticked « J'ai fait » that day in his app
   * (the client's today). Before, a day of a file read the same, followed or not.
   */
  fileDay(file: CalendarFile, date: string): FileDayState {
    return fileDayState(file.plan, date, this.ruleToday);
  }

  /** « Fait (coché par le client) », « Non coché par le client », « Pas encore coché aujourd'hui »; nothing for a day to come. */
  fileDayText(file: CalendarFile, date: string): string {
    const state = this.fileDay(file, date);
    return state === 'coming' ? '' : this.translate.instant('CALENDAR_FILE_DAY_' + state.toUpperCase());
  }

  /** The small mark after the file's name on a day. */
  fileDayIcon(file: CalendarFile, date: string): string {
    const state = this.fileDay(file, date);
    return state === 'done' ? 'check_circle' : state === 'unticked' ? 'remove_circle_outline' : '';
  }

  /**
   * A file band clicked: inside the client profile, its tab opens the file (same preview); the calendar alone opens
   * it in a new tab (a PDF shows, an Excel file downloads).
   */
  openFileProgram(file: CalendarFile, kind: CalendarType = this.calendarType): void {
    if (this.openFile.observed) {
      this.openFile.emit({ type: kind, programId: file.programId, plan: file.plan });
      return;
    }
    // The calendar alone shows the file in the shared viewer (audit PDF/Excel 2026-11-23, lot 2).
    this.viewerFile = { plan: file.plan, kind: kind === 'workout' ? 'workout' : 'nutrition' };
  }

  hasSelectedClient(): boolean {
    return this.hideClientFilter || !!this.selectedClient;
  }


  private parseCalendarDate(dateStr?: string): Date | null {
    if (!dateStr) {
      return null;
    }

    const parts = dateStr.slice(0, 10).split('-').map((value) => Number(value));

    if (parts.length !== 3 || parts.some((value) => Number.isNaN(value))) {
      return null;
    }

    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  /**
   * A nutrition day opens in the client's editor on that day (CA-11), as « Remplir » of the client's tab does: the
   * editor keeps the client's rules (a day done or past is read-only) and its « Retour » comes back here.
   */
  viewNutrition(n: NutritionProgram): void {
    // The day's window over this calendar (« Tout le programme » in it opens the editor's page).
    this.openDayWindow('nutrition', n);
  }

  /** The program's editor on that day; « Retour » comes back to this calendar, on the same month. */
  private openEditor(commands: string[], dayNumber?: number | null): void {
    this.rememberPlace();
    void this.router.navigate(commands, { queryParams: { day: dayNumber || null, returnUrl: this.router.url } });
  }

  /** A day the client already did something on, or a past day, is read in the editor (K1, as the editor does). */
  isDayLocked(item: WorkoutProgram): boolean {
    return !!item.done
      || (!!item.date && item.date < this.ruleToday)
      || this.workoutRanges.some((range) => range.programId === item.programId && range.locked);
  }

  onPrev(): void {
    this.goPrev();
  }

  onNext(): void {
    this.goNext();
  }

  setCalendarType(type: CalendarType): void {
    this.calendarType = type;
    this.updateMonthGrid();
  }

  setView(view: CalendarViewMode): void {
    this.currentView = view;
    this.showPeriod();
  }

  get weekDays(): string[] {
    return ['WEEKDAY_MON', 'WEEKDAY_TUE', 'WEEKDAY_WED', 'WEEKDAY_THU', 'WEEKDAY_FRI', 'WEEKDAY_SAT', 'WEEKDAY_SUN'];
  }

  get currentDayString(): string {
    return this.formatDateToYYYYMMDD(this.currentDate);
  }

  get dayLabelWeekday(): string {
    return this.currentDate.toLocaleDateString(this.calendarLocale, {
      weekday: 'long',
    });
  }

  get dayLabelFull(): string {
    return this.currentDate.toLocaleDateString(this.calendarLocale, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }

  private canManageWorkoutDays(): boolean {
    return (
      !!this.coachId &&
      !!this.selectedClient &&
      this.selectedClient !== 'all'
    );
  }

  /** A workout day: opened in the program's editor on that day (L4, C5): changed there, or read there when done (K1). */
  openWorkoutCard(workout: WorkoutProgram, event?: Event): void {
    event?.stopPropagation();
    this.openWorkoutEditor(workout);
  }

  /**
   * « + » on a day (K2, K3, L4): the day already planned opens (one day per date: in the week, its panel); a date of a
   * program without its day opens that program's editor on it; a date outside every program offers a program of the
   * library or an empty one from that day (S26). `type`: the row clicked in the week (else the type shown).
   */
  addItem(dateStr: string, type: CalendarType = this.calendarType): void {
    // S6: the month could not be read, an empty day may not be empty (its box offers « Réessayer »).
    if (!this.canWrite(type) || this.periodFailed) return;
    if (!this.canManageWorkoutDays()) {
      this.toast.warning(this.translate.instant('SELECT_CLIENT_FIRST'));
      return;
    }
    if (type !== this.calendarType) this.setCalendarType(type);

    const [day] = this.getItemsForDay(dateStr);
    if (day) {
      if (this.currentView === 'week') this.selectDay(dateStr);
      else if (this.calendarType === 'nutrition') this.viewNutrition(day as NutritionProgram);
      else this.openWorkoutCard(day as WorkoutProgram);
      return;
    }

    const program = this.planCovering(this.calendarType === 'workout' ? this.workoutRanges : this.nutritionRanges, dateStr);
    if (!program) {
      // S5: a PDF / Excel program already covers that day: it is said and opened, no second program over its dates.
      const [file] = this.filesOn(dateStr, this.calendarType);
      if (file) {
        this.toast.info(this.translate.instant('CALENDAR_FILE_COVERS_DAY', { kind: this.fileKind(file), name: file.name }));
        this.openFileProgram(file, this.calendarType);
        return;
      }
      this.openAddChoice(dateStr, this.calendarType);
      return;
    }
    if (program.locked) {
      this.toast.info(this.translate.instant('ASSIGN_FLOW.LOCKED_ERROR'));
      return;
    }
    if (dateStr < this.ruleToday) {
      this.toast.info(this.translate.instant('CALENDAR_DAY_PAST'));
      return;
    }

    // The day is filled in the program's editor (L4), as every change of a day.
    const dayNumber = this.daysBetween(program.start, dateStr) + 1;
    if (this.calendarType === 'nutrition') {
      this.viewNutrition({ programId: program.programId, planKind: program.planKind, dayNumber } as NutritionProgram);
      return;
    }
    this.openDayWindow('workout', { programId: program.programId, dayNumber } as WorkoutProgram);
  }

  /* ---- S26: « + » on a day without program, two choices: a program of the library, or an empty program. ---- */

  /** The choice open (its kind, its start, its line « Entraînement · à partir du lundi 3 février »), or null. */
  addChoice: { kind: CalendarType; date: string; label: string } | null = null;
  /** « Assigner un programme de la bibliothèque »: the assignment window of the libraries and the client profile. */
  libraryAssign: { kind: CalendarType; start: string; client: AssignClient } | null = null;

  /**
   * Calendar check 2026-12-25 (S26): before, « + » only created an empty program, the library was out of reach from the
   * calendar. A day in the past starts today (A2, the client's day: S7), as the creation window does.
   */
  openAddChoice(date: string, kind: CalendarType = this.calendarType): void {
    if (!this.canWrite(kind) || !this.canManageWorkoutDays()) return;
    this.cardMenu = null;
    this.copyWeekMenu = false;
    const start = date && date >= this.ruleToday ? date : this.ruleToday;
    const when = this.longDate(this.parseCalendarDate(start) || new Date());
    this.addChoice = {
      kind,
      date: start,
      label: this.translate.instant('CALENDAR_ADD_CHOICE_FROM', {
        kind: this.translate.instant(kind === 'workout' ? 'CALENDAR_ROW_WORKOUT' : 'CALENDAR_ROW_NUTRITION'),
        date: when,
      }),
    };
  }

  /** The coach's choice: the library's window from that day, or the creation window of an empty program. */
  chooseAdd(way: 'library' | 'empty'): void {
    const choice = this.addChoice;
    this.addChoice = null;
    if (!choice || !this.canWrite(choice.kind) || !this.canManageWorkoutDays()) return;
    if (way === 'library') {
      this.libraryAssign = { kind: choice.kind, start: choice.date, client: this.assignClient() };
      return;
    }
    if (choice.kind !== this.calendarType) this.setCalendarType(choice.kind);
    this.openCreateProgramModal(choice.date);
  }

  /** The client chosen, as the assignment window shows it (name, email, photo); the window assigns to them only. */
  private assignClient(): AssignClient {
    const known = this.selectedClientRecord;
    return {
      id: String(this.selectedClient),
      firstName: this.getSelectedClientName(),
      lastName: '',
      email: known?.email || '',
      avatarUrl: this.clientPhoto || undefined,
    };
  }

  /** A program of the library assigned (the window said it, with « Annuler », and the calendar reads its months again). */
  onLibraryAssigned(): void {
    const kind = this.libraryAssign?.kind;
    // The client profile's copy of the programs is out of date.
    if (kind && this.selectedClient) this.profileCache.forget(kind === 'workout' ? 'workouts' : 'nutrition', this.selectedClient);
  }

  /** The day clicked (S19): the new program's editor opens on it. */
  private createProgramDay = '';

  openCreateProgramModal(dateStr: string): void {
    if (!this.canManageWorkoutDays()) {
      this.toast.warning(this.translate.instant('SELECT_CLIENT_FIRST'));
      return;
    }

    this.createProgramName = '';
    // Réglages › Préférences › « Durée d'un nouveau programme » (2026-12-09; 4 weeks unless chosen), workout and
    // nutrition alike, as in the library.
    this.createProgramDurationWeeks = this.coachSettingsService.getProgramWeeks();
    // A day in the past cannot start a program (A2): it starts today (the client's day, S7).
    this.createProgramStartDate = dateStr && dateStr >= this.ruleToday ? dateStr : this.ruleToday;
    this.createProgramDay = this.createProgramStartDate;
    this.createProgramSaving = false;
    this.createProgramKind = this.createProgramKinds[0]?.kind || 'FOODS';
    this.createProgramPreviews = {};
    this.createProgramConfirmRows = null;
    this.createProgramConfirmed = false;
    this.showCreateProgramModal = true;
  }

  /** The coach confirmed what changes on the client's calendar. */
  confirmCreateProgram(): void {
    this.createProgramConfirmed = true;
    this.submitCreateProgramModal();
  }

  closeCreateProgramModal(): void {
    if (this.createProgramSaving) return;
    this.createProgramConfirmRows = null;
    this.createProgramConfirmed = false;

    this.showCreateProgramModal = false;
    this.createProgramName = '';
    this.createProgramDurationWeeks = this.coachSettingsService.getProgramWeeks();
    this.createProgramStartDate = '';
  }

  get createProgramDurationDays(): number {
    return this.normalizedCreateProgramDurationWeeks * 7;
  }

  get createProgramEndDate(): string {
    if (!this.createProgramStartDate) return '';
    return this.addDays(this.createProgramStartDate, this.createProgramDurationDays - 1);
  }

  get normalizedCreateProgramDurationWeeks(): number {
    const weeks = Number(this.createProgramDurationWeeks) || 4;
    return Math.max(1, Math.min(weeks, 52));
  }

  /** The nutrition kinds the coach allows (Paramètres), in the library's order. */
  get createProgramKinds(): { kind: NutritionPlanKind; title: string; text: string; icon: string }[] {
    const kinds: { kind: NutritionPlanKind; title: string; text: string; icon: string }[] = [];
    if (this.coachSettingsService.canCreateFullMealPlan()) {
      kinds.push({ kind: 'FOODS', title: 'FULL_MEAL_PLAN', text: 'FULL_MEAL_PLAN_DESCRIPTION', icon: 'restaurant_menu' });
    }
    if (this.coachSettingsService.canCreateMacroDailyPlan()) {
      kinds.push({ kind: 'DAY_MACROS', title: 'MACRO_TOTAL_DAY_PLAN', text: 'MACRO_TOTAL_DAY_DESCRIPTION', icon: 'today' });
    }
    if (this.coachSettingsService.canCreateMacroEachMealPlan()) {
      kinds.push({ kind: 'MEAL_MACROS', title: 'MACRO_EACH_MEAL_PLAN', text: 'MACRO_EACH_MEAL_DESCRIPTION', icon: 'pie_chart' });
    }
    return kinds;
  }

  get canCreateCalendarProgram(): boolean {
    return !!this.createProgramName.trim()
      && !!this.createProgramStartDate
      && !this.createProgramChecking
      && !this.createProgramSaving;
  }

  submitCreateProgramModal(): void {
    if (!this.canCreateCalendarProgram) return;
    if (!this.createProgramConfirmed) {
      const lines = (this.createProgramPreviews[String(this.selectedClient)]?.changes || [])
        .map(change => this.programSchedule.text(changeSentence(change, this.programSchedule.formatDate)));
      if (lines.length) {
        this.createProgramConfirmRows = [{ id: String(this.selectedClient), name: this.getSelectedClientName(), lines }];
        return;
      }
    }
    this.createProgramConfirmed = false;
    this.createProgramConfirmRows = null;

    if (this.calendarType === 'nutrition') {
      this.createEmptyNutritionProgram();
      return;
    }

    this.createEmptyWorkoutProgram();
  }

  private getSelectedClientRef(): any {
    const client = this.clients.find((item) => item.id === this.selectedClient);
    return client || { id: this.selectedClient };
  }

  /** Photos whose link did not answer: the initials show instead. */
  private failedPhotos = new Set<string>();

  /** The selected client's photo (profile input, else the list of clients), '' when none or broken. */
  get clientPhoto(): string {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const client: any = this.clients.find((item) => item.id === this.selectedClient);
    const url = String(this.embeddedClientPhoto || client?.avatarUrl || client?.image || '').trim();
    return url && url.toLowerCase() !== 'not found' && !this.failedPhotos.has(url) ? url : '';
  }

  onClientPhotoError(url: string): void {
    this.failedPhotos.add(url);
  }

  /** « KA » for Khalil Arfaoui: the avatar without a photo. */
  get clientInitials(): string {
    return this.getSelectedClientName()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join('');
  }

  /** Under « Superset » / « Circuit » in the day panel: « 2 exercices enchaînés », « 3 exercices · 3 tours ». */
  groupHint(lines: ExerciseLine[], start: number): string {
    const group: ExerciseLine[] = [];
    for (let i = start; i < lines.length; i++) {
      if (!lines[i]?.link) break;
      group.push(lines[i]);
      if (lines[i].link === 'end') break;
    }
    const count = this.translate.instant('CALENDAR_GROUP_COUNT', { count: group.length });
    const rounds = Math.max(0, ...group.map((line) => line.sets.length));
    return lines[start]?.groupKind === 'CIRCUIT' && rounds > 1
      ? `${count} · ${this.translate.instant('CALENDAR_GROUP_ROUNDS', { count: rounds })}`
      : count;
  }

  getSelectedClientName(): string {
    const client = this.clients.find((item) => item.id === this.selectedClient);
    const name = client
      ? displayFullName(client.firstName, client.lastName) || displayName(client.name)
      : displayName(this.embeddedClientName.trim());
    return name || this.translate.instant('CLIENT');
  }

  private createEmptyWorkoutProgram(): void {
    const startDate = this.createProgramStartDate;
    const days = Array.from({ length: this.createProgramDurationDays }, (_, index) =>
      this.buildEmptyWorkoutDay(startDate, index)
    );

    const payload: WorkoutPlan = {
      name: this.createProgramName.trim(),
      details: '',
      startDate,
      endDate: this.createProgramEndDate,
      client: this.getSelectedClientRef(),
      workoutDays: days,
      isWorkoutPlanTemplate: false,
      workoutPlanMode: 'NORMAL',
    };

    this.createProgramSaving = true;
    this.workoutService.createWorkout(payload).subscribe({
      next: (created: any) => {
        this.createProgramSaving = false;
        const dayNumber = this.createdProgramDay();
        this.closeCreateProgramModal();
        this.afterProgramCreated('workout', created, dayNumber);
      },
      error: (err) => {
        console.error('Error creating calendar workout program', err);
        this.createProgramSaving = false;
        this.toast.error(this.translate.instant('CREATE_WORKOUT_PROGRAM_ERROR'));
      },
    });
  }

  private buildEmptyWorkoutDay(startDate: string, index: number): any {
    const date = this.addDays(startDate, index);
    const dateObject = new Date(`${date}T00:00:00`);

    return {
      id: crypto.randomUUID?.() || `${Date.now()}-${index}`,
      date,
      dayOfWeek: dateObject.toLocaleDateString('en-US', { weekday: 'long' }),
      restDay: false,
      dayNumber: index + 1,
      title: `Day ${index + 1}`,
      description: '',
      workoutSessions: [],
      status: 'PENDING',
    };
  }

  private createEmptyNutritionProgram(): void {
    const startDate = this.createProgramStartDate;
    const mealDays = Array.from({ length: this.createProgramDurationDays }, (_, index) =>
      this.buildEmptyNutritionDay(startDate, index)
    );

    const payload: MealPlan = {
      name: this.createProgramName.trim(),
      details: '',
      startDate,
      endDate: this.createProgramEndDate,
      date: null,
      // The kind chosen: the same tracking mode as the library's 3 editors (the calendar then opens the right one).
      trackingMode: this.createProgramKind === 'DAY_MACROS' ? 'TOTAL_FOR_DAY' : this.createProgramKind === 'MEAL_MACROS' ? 'EACH_MEAL' : null,
      mealDays,
      coach: null,
      client: this.getSelectedClientRef(),
    };

    this.createProgramSaving = true;
    const planKind = this.createProgramKind;
    this.nutritionService.createNutritionPlan(payload).subscribe({
      next: (created: any) => {
        this.createProgramSaving = false;
        const dayNumber = this.createdProgramDay();
        this.closeCreateProgramModal();
        this.afterProgramCreated('nutrition', created, dayNumber, planKind);
      },
      error: (err) => {
        console.error('Error creating calendar nutrition program', err);
        this.createProgramSaving = false;
        this.toast.error(this.translate.instant('CREATE_NUTRITION_PROGRAM_ERROR'));
      },
    });
  }

  private buildEmptyNutritionDay(startDate: string, index: number): MealDay {
    const date = this.addDays(startDate, index);
    const dateObject = new Date(`${date}T00:00:00`);

    return {
      id: crypto.randomUUID?.() || `${Date.now()}-${index}`,
      date,
      dayOfWeek: dateObject.toLocaleDateString('en-US', { weekday: 'long' }),
      cheatMeal: false,
      refeedDay: false,
      description: '',
      title: `Day ${index + 1}`,
      showDescription: false,
      dayTargets: {
        calories: 0,
        proteinG: 0,
        carbsG: 0,
        fatG: 0,
      },
      meals: [],
    } as MealDay;
  }

  get weightUnitLabel(): string {
    return this.coachSettingsService.getWeightUnit();
  }

  /** S19: the day clicked as a day of the new program; its first day when the coach moved the start after it. */
  private createdProgramDay(): number {
    const start = this.createProgramStartDate;
    const day = this.createProgramDay;
    if (!start || !day || day < start || day > this.createProgramEndDate) return 1;
    return this.daysBetween(start, day) + 1;
  }

  /**
   * Calendar check 2026-12-25 (S19): a program created here says « Programme créé » (with what changed on the client's
   * other programs, if anything did) and its day opens at once in the editor's window over the calendar. Before, there
   * was often no message at all and the coach had to guess he must click a day to fill it.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private afterProgramCreated(kind: CalendarType, created: any, dayNumber: number, planKind?: NutritionPlanKind): void {
    // The client profile's copy of the programs is out of date.
    if (this.selectedClient) this.profileCache.forget(kind === 'workout' ? 'workouts' : 'nutrition', this.selectedClient);
    const details = ((created?.scheduleChanges || []) as ScheduleChange[])
      .map((change) => this.programSchedule.text(doneLine(change, this.programSchedule.formatDate)));
    // One message; it reads the calendar again (changed$), the screen kept until the months are back.
    this.programSchedule.announceCalendarChange(null, this.translate.instant('CALENDAR_PROGRAM_CREATED'), details);
    if (created?.id) this.openDayWindow(kind, { programId: String(created.id), dayNumber, planKind } as NutritionProgram);
  }

  /* ---- S27: « Importer un PDF / Excel » from the « Fichiers » view: the client profile's import window. ---- */

  onFileListAction(action: ProgramFileAction): void {
    if (action?.type === 'import') this.importFile(action.kind === 'NUTRITION' ? 'nutrition' : 'workout');
  }

  /**
   * Inside the client profile: its import window opens at once (on the tab of that kind). The calendar alone: the client
   * profile opens on that tab with its import window (`openImport`), the calendar keeps its place for the way back.
   */
  importFile(kind: CalendarType): void {
    if (!this.selectedClient || !this.canWrite(kind)) return;
    if (this.profileAction.observed) {
      this.profileAction.emit({ type: 'import', kind });
      return;
    }
    this.rememberPlace();
    void this.router.navigate(['/clients/profil-client', this.selectedClient], {
      queryParams: { tab: kind === 'workout' ? 'workouts' : 'nutrition', openImport: kind },
    });
  }

}
