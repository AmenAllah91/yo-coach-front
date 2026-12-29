import { CheckinWhenRequest, whenLine, whenProblem } from '../../forms/checkin-when/checkin-when';
import { CheckinWhenEditComponent } from '../../forms/checkin-when/checkin-when-edit.component';
import { CheckinsPausedComponent } from '../../forms/checkin-when/checkins-paused.component';
import { ToastService } from 'app/service/toast.service';
import { ClientThemeService } from 'app/core/service/client-theme.service';
import { NutritionService } from 'app/service/nutrition.service';
import { WorkoutService } from 'app/service/workout.service';
import { CoachSettingsService } from 'app/service/coach-settings.service';
import { DEFAULT_PROGRAM_WEEKS, PROGRAM_WEEK_CHOICES } from '@shared/models/coach-defaults';
import { ActivatedRoute, Router } from '@angular/router';
import { Component, HostListener, Input, OnDestroy, ViewChild, forwardRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Client, ClientService } from 'app/service/client.service';
import { UsersService } from 'app/service/users.service';

import { ChoosePlanTypeModalComponent, NutritionPlanChoice } from 'app/components/nutrition/choose-plan-type-modal/choose-plan-type-modal.component';
import { SectionLoaderComponent } from '@shared/components/section-loader/section-loader.component';
import { WorkoutsClientTabComponent } from './workouts-client-tab/workouts-client-tab.component';
import { NutritionClientTabComponent } from './nutrition-client-tab/nutrition-client-tab.component';
import { ModalAssignToclientComponent } from '../modal-assign-toclient/modal-assign-toclient.component';
import { AssignSelectModalComponent } from './assign-select-modal/assign-select-modal.component';
import { FormSelectionModalComponent } from './form-selection-modal/form-selection-modal.component';
import { ClientFileActionsComponent } from './client-file-actions/client-file-actions.component';
import { FenkoAskButtonComponent, FenkoAskChoice } from 'app/components/yomate/fenko-ask-button.component';
import {
  AssignmentsApiService, CHECKIN_HAS_ANSWERS, checkinHasAnswers, CheckinBulkResult, correctionPending, FormAssignment,
} from '../../forms/services/assignments-api.service';
import { Subject, takeUntil, from, of, Observable, forkJoin, distinctUntilChanged, debounceTime, catchError } from 'rxjs';
import { FormsApiService, Form, SendingPaused } from '../../forms/services/forms-api.service';
import { CheckinDetailComponent, CheckinReviewed } from '../../forms/checkin-detail/checkin-detail.component';
import { SignupAnswers, SubmissionsApiService } from '../../forms/services/submissions-api.service';
import { CoachWebsiteLead, WebsiteService } from 'app/service/website.service';
import { CoachDashboardService } from 'app/service/coach-dashboard.service';
import { ClientGlance, GlanceReason, adherenceLevel, adherenceTrend, daysSince, glanceReasons } from 'app/template/client-glance';
import { ChatUnreadService } from 'app/service/chat-unread.service';
import { ClientLimits, ClientProfileSaved, ClientSection, ClientSheet, ClientSheetService } from 'app/service/client-sheet.service';
import { ClientNote, ClientNotesService } from 'app/service/client-notes.service';
import { switchMap, finalize, map, mergeMap } from 'rxjs/operators';
import { ClientScheduleItemDto } from '../../../models/client-schedule.model';
import { CalendarClientsComponent } from '../../calendar/calendar-clients/calendar-clients.component';
import { ProgressPicturesComponent } from 'app/components/progress-pictures-module/progress-pictures/progress-pictures.component';
import { BodyMeasurementsComponent } from 'app/components/body-measurements/body-measurements.component';
import { BodyMeasurement, BodyMeasurementsService } from 'app/service/body-measurements.service';
import { FeatherModule } from 'angular-feather';
import { MyTasksComponent } from '../my-tasks/my-tasks.component';
import { MyAssignmentsComponent } from '../../forms/my-assignments-component/my-assignments.component';
import { ClientProfileCacheService } from 'app/service/client-profile-cache.service';
import { ChatService } from 'app/service/chat.service';
import { ChatComponent } from '../../chat/chat/chat.component';
import { ClientWorkoutsComponent } from '../client-workouts/client-workouts.component';
import { ClientNavPanelComponent } from '../client-nav-panel/client-nav-panel.component';
import { ClientTasksTabComponent } from './client-tasks-tab/client-tasks-tab.component';
import { arLocaleOr, enOrAr, intlLocale, normalizeLang } from '@shared/i18n/app-lang';

const CLIENT_NAV_OPEN_KEY = 'clientNavPanelOpen';
import { ClientNutritionComponent } from '../client-nutrition/client-nutrition.component';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { AssignScheduleComponent } from '@shared/components/assign-schedule/assign-schedule.component';
import { AssignConfirmComponent, AssignConfirmRow } from '@shared/components/assign-confirm/assign-confirm.component';
import { ProgramScheduleService } from 'app/service/program-schedule.service';
import { ClientSchedulePreview, ProgramOverview, addDaysIso, changeSentence, isEmptyWorkoutProgram, isProgramEmptyError, localDate, todayIso } from '@shared/models/program-schedule';
import { FileDropDirective } from '@shared/file-drop.directive';
import { PROGRAM_FILE_ACCEPT, nameAfterFileChange, programFileBaseName, programFileProblem, programFileUploadErrorKey } from '@shared/models/program-file-check';
import { ClientHeaderStatus, ClientProfilePanelComponent } from '../shared/client-profile-panel.component';
import { ClientActivityDetailComponent } from './client-activity/client-activity-detail.component';
import { RecentActivitiesComponent } from '../../coach-dashboard/recent-activities/recent-activities.component';
import { ClientTodayComponent, TodayExercise, TodayStatus, TodayWorkoutView } from './overview/client-today.component';
import { ClientProgressGlanceComponent } from './overview/client-progress-glance.component';
import { ClientTrendsComponent } from './overview/client-trends.component';
import { ClientWinsComponent } from './overview/client-wins.component';
import { ClientFenkoReviewComponent } from './overview/client-fenko-review.component';
import { ClientNotesComponent } from './overview/client-notes.component';
import { TeamModule, TeamSpaceService } from '../../../service/team-space.service';
import { TeamReadOnlyBannerComponent } from '../../team/team-read-only-banner.component';
import { ClientTeamAssigneesComponent } from '../../team/client-team-assignees.component';
import { allExercises, capitalizeFirst, estimatedWorkoutMinutes, exerciseCardImage } from '../shared/client-plan-utils';
import { isWarmupSetType } from '@shared/models/exercise-groups';
import { isRepeatingSend, plannedSendDate, scheduleRhythm } from '../../forms/schedule-rhythm';
import { displayFullName } from '@shared/models/display-name';
import { DisplayNamePipe } from 'app/pipes/display-name.pipe';
import { plannedMeals } from '@shared/models/calendar-day';
import {
  NutritionActivity,
  NutritionActivityStatus,
  WorkoutActivity,
  buildNutritionActivities,
  buildWorkoutActivities,
  nutritionDayStatusLabel,
  workoutActivityDuration,
  workoutActivityMode,
  workoutActivityStatusLabel,
} from './client-activity/client-activity';
import { AiQuotaComponent } from 'app/components/ai-quota/ai-quota.component';
import { WorkoutAiDialogComponent, workoutPrefillFromClient } from '../../program-library/workout-ai-dialog/workout-ai-dialog.component';
import { WorkoutAiDraft, workoutDraftWeeks } from '../../../service/workout-ai.service';
import { SignupAnswersComponent } from './signup-answers/signup-answers.component';
import { ClientPaymentsTabComponent } from './client-payments-tab/client-payments-tab.component';
import { ExerciseProgressComponent } from '@shared/components/exercise-progress/exercise-progress.component';

type TabId =
  | 'dashboard'
  | 'workouts'
  | 'nutrition'
  | 'checkins'
  | 'chat'
  | 'measurements'
  | 'pictures'
  | 'progress'
  | 'tasks'
  | 'payments'
  | 'calendar';

/** Sections grouped under the "Progress" main tab (sub-tabs). */
const PROGRESS_TABS: readonly TabId[] = ['measurements', 'pictures', 'progress'];

/**
 * Audit équipe 2026-12-28: the team module of each tab (the read-only banner, the tabs an address may open in a team
 * space). The overview mixes several parts (each says it itself, the notes included); the payments are the head coach's.
 */
const TAB_MODULES: Partial<Record<TabId, TeamModule[]>> = {
  workouts: ['TRAINING'], nutrition: ['NUTRITION'], calendar: ['TRAINING', 'NUTRITION'], chat: ['CHAT'],
  checkins: ['TRACKING'], tasks: ['TRACKING'], measurements: ['TRACKING'], progress: ['TRACKING'], pictures: ['PHOTOS'],
};
const NO_TAB_MODULES: TeamModule[] = [];




type TodaysWorkout = TodayWorkoutView;

interface NutritionMacroShares {
  items: { label: string; grams: number; color: string; percent: number }[];
  gradient: string;
}

interface ActiveNutritionPlan {
  name: string;
  dailyCalories: number;
  protein: number;
  carbs: number;
  fat: number;
  mealCount?: number;
}

/** The « Toute l'activité » filters: OVERDUE is a past workout the client did not log (« Non renseignée »). */
type WorkoutActivityFilter = 'ALL' | 'COMPLETED' | 'IN_PROGRESS' | 'OVERDUE' | 'MISSED' | 'UPCOMING';

export interface ScheduledCheckIn {
  id: string;
  formName: string;
  frequency: 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'onetime';
  selectedDays: string[];
  sendTime: string;
  endDate: string;
  status: 'active';
  nextSendDate: string;
  createdDate: string;
  description?: string;
  questions?: Array<{ id: string; label: string; type: string; required: boolean }>;
}
/** Where a check-in of the « Check-ins » list stands (2026-12-03). */
type CheckinListKind = 'late' | 'due' | 'missed' | 'to_review' | 'reviewed';
interface CheckinListItem { key: string; kind: CheckinListKind; assignment: FormAssignment; }

type ClientPreviewSection = 'workouts' | 'nutrition' | 'tasks' | 'chat' | 'checkins' | 'settings' | 'measurements' | 'pictures';
/** Équipe 2026-12-29: the module behind each part of « Voir comme mon client » (none: always shown). */
const PREVIEW_MODULES: Partial<Record<ClientPreviewSection, TeamModule>> = {
  workouts: 'TRAINING', nutrition: 'NUTRITION', tasks: 'TRACKING', chat: 'CHAT', checkins: 'TRACKING',
  measurements: 'TRACKING', pictures: 'PHOTOS',
};

import { isFilePlan } from '@shared/models/program-file-check';
import { IfFeatureOnDirective } from '@shared/feature-switch/if-feature-on.directive';
@Component({
  selector: 'app-profil-client',
  standalone: true,
  imports: [FileDropDirective, IfFeatureOnDirective, CheckinWhenEditComponent, CheckinsPausedComponent, TeamReadOnlyBannerComponent, FenkoAskButtonComponent,
    CommonModule,
    FormsModule,
    ClientPaymentsTabComponent,
    SectionLoaderComponent,
    ChoosePlanTypeModalComponent,
    WorkoutsClientTabComponent,
    NutritionClientTabComponent,
    ModalAssignToclientComponent,
    AssignSelectModalComponent,
    FormSelectionModalComponent,
    ClientFileActionsComponent,
    CalendarClientsComponent,
    ProgressPicturesComponent,
    ExerciseProgressComponent,
    ClientTodayComponent,
    ClientProgressGlanceComponent,
    ClientTrendsComponent,
    ClientWinsComponent,
    ClientFenkoReviewComponent,
    ClientNotesComponent,
    ClientTeamAssigneesComponent,
    BodyMeasurementsComponent,
    DisplayNamePipe,
    forwardRef(() => ChatComponent), // ChatComponent also imports this component: lazy reference breaks the cycle
    ClientWorkoutsComponent,
    ClientNutritionComponent,
    ClientNavPanelComponent,
    ClientTasksTabComponent,
    MyTasksComponent,
    WorkoutAiDialogComponent,
    AiQuotaComponent,
    MyAssignmentsComponent,
    FeatherModule,
    TranslateModule,
    AssignScheduleComponent,
    AssignConfirmComponent,
    ClientProfilePanelComponent,
    ClientActivityDetailComponent,
    SignupAnswersComponent,
    CheckinDetailComponent,
    RecentActivitiesComponent,
  ],
  templateUrl: './profil-client.component.html',
  styleUrls: ['./profil-client.component.scss', './client-activity/client-activity.scss'],
})
export class ProfilClientComponent implements OnDestroy {
  /** Template access (Arabic of the English branch). */
  protected readonly enOrAr = enOrAr;
  protected readonly arLocaleOr = arLocaleOr;
  profileLoading = true;
  /**
   * The client could not be read (2026-12-24): « Impossible de charger ce client » + « Réessayer » in place of the page,
   * never the previous client's file under the new client's address.
   */
  clientLoadError = false;
  private seededClientId: string | null = null;
  private clientHeaderLoaded = false;
  private measurementsLoaded = false;
  private workoutDashboardLoaded = false;
  private nutritionDashboardLoaded = false;
  clientPickerOpen = false;
  clientSearch = '';
  coachClients: Client[] = [];
  loadingCoachClients = false;
  private coachClientsLoaded = false;
  clientNavOpen = this.readClientNavPreference();

  onClientNavOpenChange(open: boolean): void {
    this.clientNavOpen = open;
    try {
      localStorage.setItem(CLIENT_NAV_OPEN_KEY, String(open));
    } catch {}
    if (open) this.loadCoachClients();
  }

  private readClientNavPreference(): boolean {
    try {
      return localStorage.getItem(CLIENT_NAV_OPEN_KEY) !== 'false';
    } catch {
      return true;
    }
  }

  backToClients(): void {
    this.router.navigate(['/clients']);
  }

  @ViewChild(WorkoutsClientTabComponent) workoutsTab: WorkoutsClientTabComponent;
  @ViewChild(NutritionClientTabComponent) nutritionTab: NutritionClientTabComponent;
  /** IA-33: AI program for this client (questions prefilled from the profile). */
  @ViewChild(WorkoutAiDialogComponent) workoutAi?: WorkoutAiDialogComponent;
  /** « ⋮ » of the header: archive, reactivate, remove (2026-12-09), also asked by the archived notice. */
  @ViewChild(ClientFileActionsComponent) fileActions?: ClientFileActionsComponent;

  activeTab: TabId = 'dashboard';
  /** Team of coaches (TEAM-10): in a head coach's space, the tabs of the modules opened to the assistant only. */
  readonly teamSpace = inject(TeamSpaceService);
  /**
   * Tabs opened for the current client. A tab is created on its first visit, then kept (hidden) while the coach
   * stays on this client: coming back to it is instant, without loading again. `clientKey` changes with the client,
   * which creates the opened tabs again for the new one (the chat included: it marks the conversation as read).
   */
  private openedTabs = new Set<TabId>(['dashboard']);
  clientKey: string[] = [];
  /** First page of each check-ins list received for this client (the section loader shows before). */
  submissionsLoaded = false;
  assignedLoaded = false;
  /** Form names do not change while on the profile: each form is asked once. */
  private formNames = new Map<string, string>();
  clientPreviewOpen = false;
  clientPreviewFiles = false;
  clientPreviewDevice: 'desktop' | 'mobile' = 'mobile';
  clientPreviewSection: ClientPreviewSection = 'workouts';
  /**
   * Same entries, order and icons as the client's own menu (sidebar items of ROLE_CLIENT). Équipe 2026-12-29: an
   * assistant sees only the parts of his modules (PREVIEW_MODULES).
   */
  get clientPreviewMenu(): Array<{ key: ClientPreviewSection; title: string; icon: string }> {
    return this.clientPreviewItems.filter((item) => this.previewSectionOpen(item.key));
  }

  /** A part of « Voir comme mon client » the assistant may read (always true in one's own space). */
  previewSectionOpen(section: ClientPreviewSection): boolean {
    const module = PREVIEW_MODULES[section];
    return !module || this.teamSpace.canRead(module);
  }

  private readonly clientPreviewItems: Array<{ key: ClientPreviewSection; title: string; icon: string }> = [
    { key: 'workouts', title: 'WORKOUTS', icon: 'dumbbell' },
    { key: 'nutrition', title: 'NUTRITION', icon: 'apple' },
    { key: 'tasks', title: 'TASKS', icon: 'check-square' },
    { key: 'chat', title: 'CHAT', icon: 'message-square' },
    { key: 'checkins', title: 'MY_CHECK_INS', icon: 'message-square' },
    { key: 'settings', title: 'SETTINGS', icon: 'settings' },
    { key: 'measurements', title: 'BODY_MEASUREMENTS', icon: 'activity' },
    { key: 'pictures', title: 'SIDEBAR_PROGRESS', icon: 'camera' },
  ];
  clientPreviewSidebarOpen = false;
  private checkinsLoaded = false;

  /** « Voir le suivi » of a tab: the calendar opens on that tab's calendar (workout or nutrition) and day. */
  calendarFocus: { type: 'workout' | 'nutrition'; date: string | null } | null = null;

  openCalendarAt(type: 'workout' | 'nutrition', date?: string | null): void {
    this.calendarFocus = { type, date: date || null };
    this.setTab('calendar');
  }

  /**
   * A PDF / Excel program clicked in the calendar: the same preview as « Ouvrir » in its tab (no copy of it), opened
   * in the click itself with the plan the calendar has (the file is read by the program's id), so the browser does
   * not block the window.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  openCalendarFile(file: { type: 'workout' | 'nutrition'; programId: string; plan?: any }): void {
    const tab = file.type === 'workout' ? this.workoutsTab : this.nutritionTab;
    if (tab && file.plan?.id) {
      tab.previewFile(file.plan);
      return;
    }
    if (tab) {
      tab.onProgramAction({ type: 'open', programId: file.programId });
      return;
    }
    // The tab is not created yet (a few hundred ms after the profile opens): the coach opens it from there.
    this.setTab(file.type === 'workout' ? 'workouts' : 'nutrition');
  }

  /**
   * From the calendar's day panel (lot C): « Envoyer un message » opens the Discussion tab, a check-in its answers; its
   * « Fichiers » view (calendar check 2026-12-25, S27): the tab of that kind with its import window.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onCalendarAction(action: { type: 'chat' } | { type: 'checkins' } | { type: 'checkin'; assignment: any }
    | { type: 'import'; kind: 'workout' | 'nutrition' }): void {
    if (action.type === 'chat') {
      this.openChatPanel();
      return;
    }
    if (action.type === 'import') {
      this.setTab(action.kind === 'workout' ? 'workouts' : 'nutrition');
      this.openFileImport(action.kind);
      return;
    }
    // A check-in not sent yet (2026-12-09): the Check-ins tab, where its line says when it leaves.
    if (action.type === 'checkins') {
      this.setTab('checkins');
      return;
    }
    this.showCheckin(action.assignment as FormAssignment);
  }

  /**
   * « Send message »: the header chat panel opens on this client's conversation, the page stays. {@code draft}: a text
   * ready in the message field (a missed workout), the coach changes it or sends it.
   */
  openChatPanel(draft?: string | null): void {
    // Audit équipe 2026-12-28: an assistant without the messages has no chat to open (the server refuses it).
    if (!this.teamSpace.canRead('CHAT')) return;
    if (this.clientId) this.chatService.openPanelWithClient(this.clientId, draft || undefined);
  }

  /** The team modules of the open tab (same arrays each time: the banner's input does not change for nothing). */
  get activeTabModules(): TeamModule[] {
    return TAB_MODULES[this.activeTab] ?? NO_TAB_MODULES;
  }

  /**
   * Audit équipe 2026-12-28: an address may open, in a team space, only a tab the assistant can read; never the head
   * coach's payments. Everything in one's own space.
   */
  private tabOpenInTeam(tab: TabId): boolean {
    if (!this.teamSpace.isTeamSpace()) return true;
    if (tab === 'payments') return false;
    const modules = TAB_MODULES[tab];
    return !modules || modules.some((module) => this.teamSpace.canRead(module));
  }

  /** « Questionnaires » (check-ins, tasks, measurements) in « Lecture » for an assistant: nothing sent or changed here. */
  get trackingLocked(): boolean {
    return !this.teamSpace.canEdit('TRACKING');
  }

  setTab(tab: TabId) {
    this.activeTab = tab;
    this.loadTabData(tab);
    this.syncTabInUrl(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    this.scrollActiveTabIntoView();
  }

  /**
   * The address follows the open tab (?tab=pictures, nothing for the overview). Before, it kept the tab the profile
   * was opened with: a reload, or any later change of the address, brought back that old tab (e.g. Nutrition).
   */
  private syncTabInUrl(tab: TabId): void {
    const wanted = tab === 'dashboard' ? null : tab;
    if ((this.route.snapshot.queryParamMap.get('tab') || null) === wanted) return;
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: wanted },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** Phones: the tab strip slides sideways; the active tab is centred in it so it is never cut off. */
  private scrollActiveTabIntoView(): void {
    setTimeout(() => {
      const strip = document.querySelector<HTMLElement>('.profile-tabs-bar .profile-tabs');
      const active = strip?.querySelector<HTMLElement>('.tab-link.active');
      if (!strip || !active || strip.scrollWidth <= strip.clientWidth) return;
      strip.scrollTo({ left: active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2, behavior: 'smooth' });
    });
  }

  /** "Progress" is a main tab grouping these sections, shown as sub-tabs on a second row. */
  get isProgressTab(): boolean {
    return PROGRESS_TABS.includes(this.activeTab);
  }

  /** "Progress" opens on the measurements; clicking it again keeps the current sub-tab. */
  openProgress(): void {
    // Team of coaches: an assistant with « Photos » but not « Tracking » lands on the pictures.
    if (!this.isProgressTab) this.setTab(this.teamSpace.canRead('TRACKING') ? 'measurements' : 'pictures');
  }

  /** Height of the profile chat: it fills the window below the tabs, the message bar is visible without scrolling. */
  chatPaneHeight: number | null = null;

  @HostListener('window:resize')
  onWindowResize(): void {
    if (this.activeTab === 'chat') this.fitChatPane(false);
  }

  /**
   * Below the tabs when there is room (computer); on a short screen (phone, tall profile header) the chat takes the
   * screen under the app bar and the page scrolls to it. scroll=false on resize (a phone keyboard resizes the window).
   */
  private fitChatPane(scroll = true): void {
    const measure = (withScroll: boolean) => {
      // The chat box itself (it has a top margin inside the chat component).
      const chat = document.querySelector<HTMLElement>('app-profil-client .chat-profile-pane.active .chat-root')
        || document.querySelector<HTMLElement>('app-profil-client .chat-profile-pane.active app-chat');
      if (!chat) return;
      const top = chat.getBoundingClientRect().top + window.scrollY;
      const pane = chat.closest<HTMLElement>('.chat-profile-pane');
      // The pane top does not move while the chat loads; the chat box sits a fixed offset below it.
      const paneTop = pane ? pane.getBoundingClientRect().top + window.scrollY : top;
      const offset = Math.max(0, top - paneTop);
      const appBar = document.querySelector<HTMLElement>('app-header .navbar')?.getBoundingClientRect().height || 0;
      const roomBelow = Math.round(window.innerHeight - top - 12);
      if (roomBelow >= 420) {
        this.chatPaneHeight = roomBelow;
        return;
      }
      this.chatPaneHeight = Math.max(320, Math.round(window.innerHeight - appBar - offset - 12));
      if (withScroll) setTimeout(() => window.scrollTo({ top: Math.max(0, paneTop - appBar), behavior: 'smooth' }), 50);
    };
    // Once the tab is shown, and again when the page has settled (chat toolbar, smooth scroll back to the top).
    setTimeout(() => measure(false));
    setTimeout(() => measure(scroll), 450);
  }


  userid = sessionStorage.getItem('userId');
  clientId: string = '';
  /** 2026-12-29 (Fenko lot 2): what Fenko is asked from the client's file. */
  readonly fenkoClientChoices: FenkoAskChoice[] = [
    { label: 'YOMATE.ASK_CLIENT_REVIEW', request: 'YOMATE.SUGGEST_CLIENT_REVIEW' },
    { label: 'YOMATE.ASK_CLIENT_MESSAGE', request: 'YOMATE.SUGGEST_CLIENT_MESSAGE_FOR' },
    { label: 'YOMATE.ASK_CLIENT_ADAPT', request: 'YOMATE.SUGGEST_CLIENT_ADAPT' },
  ];
  /** « Suivi du programme »: the table shown (planned against done). */
  trackingTab: 'workouts' | 'nutrition' = 'workouts';
  client!: Client;
  private chatService = inject(ChatService);

  /** The name as shown (« khalil arfaoui » → « Khalil Arfaoui »): display only, the client's data stays as typed. */
  get fullName(): string {
    return displayFullName(this.client?.firstName, this.client?.lastName);
  }

  get filteredCoachClients(): Client[] {
    const search = this.clientSearch.trim().toLowerCase();
    if (!search) return this.coachClients;

    return this.coachClients.filter((client) =>
      `${client.firstName || ''} ${client.lastName || ''} ${client.email || ''}`
        .toLowerCase()
        .includes(search)
    );
  }

  get clientInitials(): string {
    return `${this.client?.firstName?.[0] || ''}${this.client?.lastName?.[0] || ''}`.toUpperCase() || '--';
  }

  get selectedClientPickerPhoto(): string {
    const selectedClient = this.coachClients.find((client) => client.id === this.clientId);
    return this.getClientPickerPhoto(selectedClient || this.client);
  }

  get profilePhotoUrl(): string {
    return this.getClientPickerPhoto(this.client);
  }

  /** Shown when the client has no photo (or the link of their photo does not answer). */
  readonly defaultAvatarUrl = 'assets/avatar.png';

  /** Age from the birth date, null when unknown. */
  get clientAge(): number | null {
    const birth = this.safeDate((this.client as any)?.birthDate);
    if (!birth) return null;
    const now = new Date();
    let age = now.getFullYear() - birth.getFullYear();
    if (now.getMonth() < birth.getMonth() || (now.getMonth() === birth.getMonth() && now.getDate() < birth.getDate())) age--;
    return age > 0 && age < 120 ? age : null;
  }

  get clientGenderKey(): string {
    const gender = String((this.client as any)?.gender || '').toUpperCase();
    if (gender.startsWith('M') || gender === 'HOMME') return 'GENDER_MALE';
    if (gender.startsWith('F')) return 'GENDER_FEMALE';
    return '';
  }


  /** Weight shown in the header: last measurement, else the weight given at onboarding. */
  get headerCurrentWeight(): number | null {
    if (this.currentWeight !== null) return this.currentWeight;
    const value = Number((this.client as any)?.currentWeight);
    return Number.isFinite(value) && value > 0 ? value : null;
  }

  /** Last day with a workout up to today (client workout dates). */
  get lastWorkoutDate(): Date | null {
    const today = this.clientToday().getTime();
    const past = (this.client?.workoutDates || [])
      .map((value) => this.safeDate(value))
      .filter((date): date is Date => !!date && this.startOfDay(date).getTime() <= today)
      .sort((a, b) => b.getTime() - a.getTime());
    return past[0] || null;
  }

  /** Full text of the header info line (shown on hover when the line is cut). */
  get headerFactsTitle(): string {
    const parts: string[] = [];
    if (this.clientAge !== null) parts.push(this.translate.instant('PROFILE_AGE_YEARS', { age: this.clientAge }));
    if (this.clientGenderKey) parts.push(this.translate.instant(this.clientGenderKey));
    if (this.headerCurrentWeight !== null) parts.push(this.formatWeight(this.headerCurrentWeight));
    if (this.clientTargetWeight !== null) parts.push(`${this.translate.instant('GOAL_WEIGHT')} ${this.formatWeight(this.clientTargetWeight)}`);
    return parts.join(' · ');
  }

  get dateLocale(): string {
    return intlLocale(this.translate.currentLang, 'en-US');
  }

  /* ---------- Header: status, current program, this week; the « Profil du client » panel ---------- */

  profilePanelOpen = false;
  heroPhotoFailed = false;
  headerWorkout: ProgramOverview | null = null;
  headerNutrition: ProgramOverview | null = null;

  get heroFr(): boolean {
    return normalizeLang(this.translate.currentLang) === 'fr';
  }

  /** A text written here as an English / French pair (Arabic looked up by its English). */
  tr(en: string, fr: string): string {
    return this.heroFr ? fr : enOrAr(en);
  }

  /**
   * Same as the client list: Active or Archived. « Invited » is only a pending invitation, which has no profile yet:
   * `activated` is the account's block flag, not an invitation state.
   */
  get headerStatus(): ClientHeaderStatus {
    return this.clientArchived ? 'ARCHIVED' : 'ACTIVE';
  }

  get headerStatusLabel(): string {
    const fr = this.heroFr;
    switch (this.headerStatus) {
      case 'ARCHIVED': return fr ? 'Archivé' : enOrAr('Archived');
      default: return fr ? 'Actif' : enOrAr('Active');
    }
  }

  /** The program going on (training first): a nutrition plan alone shows with its own icon (fiche client 2026-12-29). */
  get heroProgram(): { name: string; week: number; weeks: number; nutrition: boolean } | null {
    const nutrition = !this.headerWorkout?.current;
    const current = this.headerWorkout?.current || this.headerNutrition?.current;
    if (!current) return null;
    return { name: current.program.name, week: current.week, weeks: current.weeks, nutrition };
  }

  /** The first weigh-in, else the weight given at onboarding. */
  get panelStartWeight(): string {
    const onboarding = Number((this.client as any)?.currentWeight);
    const start = this.startWeight ?? (Number.isFinite(onboarding) && onboarding > 0 ? onboarding : null);
    return start !== null ? this.formatWeight(start) : '--';
  }

  /**
   * The language menu of the preview: the client's own app language (fiche client 2026-12-29: always the French flag
   * and « Langue », whatever the client reads), French when the server did not send it.
   */
  get clientPreviewLanguage(): { flag: string; text: string } {
    const language = String(this.sheet?.language || '').toLowerCase();
    if (language.startsWith('en')) return { flag: 'assets/images/flags/us.jpg', text: 'English' };
    if (language.startsWith('ar')) return { flag: 'assets/images/flags/arabic.svg', text: 'العربية' };
    return { flag: 'assets/images/flags/french.jpg', text: 'Français' };
  }

  openProfilePanel(): void {
    this.profilePanelOpen = true;
    this.loadListLastActivity();
    // Fiche client lot B (2026-12-29): the signup answers are shown in the profile too (read with the
    // questionnaires otherwise, which an assistant without « Questionnaires » never opens).
    if (!this.signupAnswers && !this.checkinsLoaded) this.loadSignupAnswers();
  }

  private readonly clientSheets = inject(ClientSheetService);
  private readonly clientNotesApi = inject(ClientNotesService);

  /**
   * Fiche client lot B (2026-12-29): « Suivi depuis le … », the client's local time and language, and his injuries and
   * limits (the coach's text, else his signup answer). Null while it is read, or if it could not be.
   */
  sheet: ClientSheet | null = null;
  /** The pinned private notes, shown under the header whatever the tab. */
  pinnedNotes: ClientNote[] = [];
  limitsEditing = false;
  limitsDraft = '';
  limitsSaving = false;
  readonly limitsMaxLength = 1000;

  get limitsText(): string {
    return (this.sheet?.limits?.text || '').trim();
  }

  get limitsFromSignup(): boolean {
    return !!this.sheet?.limits?.fromSignup && !!this.limitsText;
  }

  /** Same hands as the private notes; an archived or former client is read only. */
  get canEditLimits(): boolean {
    return !!this.client && !this.clientArchived && !this.clientFormer && this.teamSpace.canEdit('NOTES');
  }

  /** The profile fields: the head coach only (an assistant is refused by the server), an active client. */
  get canEditProfile(): boolean {
    return !!this.client && !this.clientArchived && !this.clientFormer && !this.teamSpace.isTeamSpace() && !this.client?.demo;
  }

  private loadSheet(): void {
    const clientId = this.clientId;
    this.sheet = null;
    this.pinnedNotes = [];
    this.limitsEditing = false;
    this.limitsSaving = false;
    if (!clientId) return;
    this.clientSheets.sheet(clientId).pipe(takeUntil(this.destroy$)).subscribe({
      next: (sheet) => {
        if (clientId !== this.clientId) return;
        const coachDay = this.clientToday().getTime();
        this.sheet = sheet;
        if (this.clientToday().getTime() !== coachDay) this.refreshClientDay();
      },
      // An older server or a refusal: the header stays as before (no strip).
      error: () => undefined,
    });
    if (!this.teamSpace.canRead('NOTES')) return;
    this.clientNotesApi.notes(clientId).pipe(takeUntil(this.destroy$)).subscribe({
      next: (notes) => {
        if (clientId === this.clientId) this.onNotesChanged(notes || []);
      },
      error: () => undefined,
    });
  }

  /** The notes card changed (added, edited, pinned, deleted): the pinned ones on top follow. */
  onNotesChanged(notes: ClientNote[]): void {
    this.pinnedNotes = notes.filter((note) => note.pinned);
  }

  startLimitsEdit(): void {
    if (!this.canEditLimits) return;
    this.limitsDraft = this.limitsText;
    this.limitsEditing = true;
  }

  saveLimits(): void {
    const clientId = this.clientId;
    if (!this.canEditLimits || this.limitsSaving || !clientId) return;
    const text = this.limitsDraft.trim();
    this.limitsSaving = true;
    this.clientSheets.setLimits(clientId, text).pipe(takeUntil(this.destroy$)).subscribe({
      next: (limits: ClientLimits) => {
        if (clientId !== this.clientId) return;
        this.sheet = { ...(this.sheet || { coachingSince: null, timeZone: null, language: null }), limits: limits?.text ? limits : null };
        this.limitsEditing = false;
        this.limitsSaving = false;
      },
      error: () => {
        if (clientId === this.clientId) this.limitsSaving = false;
        this.toastService.error(this.translate.instant('CLIENT_LIMITS_SAVE_ERROR'));
      },
    });
  }

  /** Fiche client D5 (2026-12-29): « Nutrition · Photos de progression », the parts off for this client; '' none. */
  get hiddenSectionsText(): string {
    const hidden = this.clientFormer ? [] : this.sheet?.hiddenSections || [];
    const keys: Record<string, string> = {
      NUTRITION: 'CLIENT_SECTION_NUTRITION', TASKS: 'CLIENT_SECTION_TASKS', PHOTOS: 'CLIENT_SECTION_PHOTOS',
    };
    return hidden.filter((s) => keys[s]).map((s) => this.translate.instant(keys[s])).join(' · ');
  }

  onSectionsSaved(hidden: ClientSection[]): void {
    if (!this.sheet) return;
    this.sheet = { ...this.sheet, hiddenSections: hidden };
  }

  /** The coach corrected the profile (lot B): the header, the weight card and the panel show it at once. */
  onProfileSaved(saved: ClientProfileSaved): void {
    if (!this.client || !saved) return;
    this.client = { ...this.client, ...saved } as Client;
    this.profileCache.forget('client', this.clientId);
  }

  private readonly coachDashboard = inject(CoachDashboardService);
  private readonly chatUnread = inject(ChatUnreadService);

  /** Unread messages by client (their own conversation), for the badge of « Envoyer un message ». */
  private unreadByClient = new Map<string, number>();

  /** Fiche client 2026-12-29: unread messages of this client on « Envoyer un message » (as Trainerize, Everfit). */
  get clientUnread(): number {
    return this.unreadByClient.get(this.clientId) || 0;
  }

  /** « Dernière activité » of the client list (fiche client 2026-12-29: the panel said another day than the list). */
  listLastActivityAt: string | null = null;
  private listLastActivityOf = '';

  // ------------------------------------------------------------------ lot C: the header at a glance (2026-12-29)

  /** The 4 figures under the name and the reasons « à surveiller », with the client list's own rules. */
  glance: ClientGlance | null = null;
  glanceReasons: GlanceReason[] = [];

  private loadGlance(): void {
    const clientId = this.clientId;
    this.glance = null;
    this.glanceReasons = [];
    if (!clientId) return;
    this.coachDashboard.getClientGlance(clientId).pipe(takeUntil(this.destroy$)).subscribe({
      next: (glance) => {
        if (clientId !== this.clientId || !glance) return;
        this.glance = glance;
        this.glanceReasons = this.clientArchived ? [] : glanceReasons(glance);
        // The profile panel's « Dernière activité » is the same figure (no second request).
        this.listLastActivityAt = glance.lastActivity || null;
        this.listLastActivityOf = clientId;
      },
      // An older server or a refusal: the header stays as before.
      error: () => undefined,
    });
  }

  /** The adherence is shown when the server sent it (not to an assistant without « Entraînement »). */
  get glanceAdherenceShown(): boolean {
    return this.glance?.planned != null;
  }

  get glanceAdherenceLevel(): string {
    return adherenceLevel(this.glance?.planned ? this.glance.rate : null);
  }

  get glanceTrend(): 'up' | 'down' | null {
    return adherenceTrend(this.glance);
  }

  get glanceTrendTitle(): string {
    const trend = this.glanceTrend;
    if (!trend || this.glance?.previousRate == null) return '';
    return this.translate.instant(trend === 'up' ? 'CLIENT_GLANCE_TREND_UP' : 'CLIENT_GLANCE_TREND_DOWN',
      { previous: this.glance.previousRate });
  }

  get glanceLastActivityLabel(): string {
    const days = daysSince(this.glance?.lastActivity);
    if (days === null) return this.translate.instant('LAST_ACTIVITY_NEVER');
    if (days === 0) return this.translate.instant('LAST_ACTIVITY_TODAY');
    if (days === 1) return this.translate.instant('LAST_ACTIVITY_YESTERDAY');
    return this.translate.instant('LAST_ACTIVITY_DAYS', { count: days });
  }

  get glanceLastActivityLate(): boolean {
    return !!this.glance?.inactive;
  }

  get glanceCheckinsLabel(): string {
    const toReview = this.glance?.toReview || 0;
    if (toReview === 1) return this.translate.instant('CLIENT_GLANCE_TO_REVIEW_ONE');
    if (toReview > 1) return this.translate.instant('CLIENT_GLANCE_TO_REVIEW_MANY', { count: toReview });
    const next = this.shortDate(this.glance?.nextCheckInAt);
    return next ? this.translate.instant('CLIENT_GLANCE_NEXT_SEND', { date: next })
      : this.translate.instant('CLIENT_GLANCE_NONE_PLANNED');
  }

  get glancePaymentLabel(): string {
    const until = this.shortDate(this.glance?.paidUntil);
    switch (this.glance?.paymentState) {
      case 'PAID': return this.translate.instant('CLIENT_GLANCE_PAID_UNTIL', { date: until });
      case 'EXPIRED': return this.translate.instant('CLIENT_GLANCE_PAID_ENDED', { date: until });
      case 'PROCESSING': return this.translate.instant('CLIENT_GLANCE_PAYMENT_PROCESSING');
      default: return this.translate.instant('CLIENT_GLANCE_PAYMENT_PENDING');
    }
  }

  /** The button of a reason, when the coach (or the assistant) may do it here. */
  glanceActionOpen(reason: GlanceReason): boolean {
    if (reason.action === 'assign') return this.teamSpace.canEdit('TRAINING');
    if (reason.action === 'message') return this.teamSpace.canRead('CHAT');
    return this.teamSpace.canRead('TRACKING');
  }

  glanceAct(reason: GlanceReason): void {
    if (!this.glanceActionOpen(reason)) return;
    if (reason.action === 'assign') this.openAssignProgramModal('WORKOUT');
    else if (reason.action === 'message') this.openChatPanel();
    else this.setTab('checkins');
  }

  private loadListLastActivity(): void {
    const clientId = this.clientId;
    if (!clientId || this.listLastActivityOf === clientId) return;
    this.listLastActivityOf = clientId;
    this.listLastActivityAt = null;
    this.coachDashboard.getClientStats([clientId]).subscribe({
      next: (stats) => {
        if (this.clientId !== clientId) return;
        this.listLastActivityAt = stats.find((row) => row.clientId === clientId)?.lastActivityAt || null;
      },
      // The programs' own value stays (an assistant, an older server).
      error: () => (this.listLastActivityOf = ''),
    });
  }

  /** Both « Programmes » tabs (shared with the prefetch): what the header and the profile panel show. */
  private loadHeaderOverviews(): void {
    const clientId = this.clientId;
    if (!clientId) return;
    this.headerWorkout = this.programSchedule.overviewSnapshot('WORKOUT', clientId);
    this.headerNutrition = this.programSchedule.overviewSnapshot('NUTRITION', clientId);
    this.programSchedule.overview('WORKOUT', clientId).subscribe({
      next: overview => { if (this.clientId === clientId) this.onHeaderOverview(() => (this.headerWorkout = overview)); },
      error: () => {},
    });
    this.programSchedule.overview('NUTRITION', clientId).subscribe({
      next: overview => { if (this.clientId === clientId) this.onHeaderOverview(() => (this.headerNutrition = overview)); },
      error: () => {},
    });
  }

  onHeaderPhotoError(event: Event): void {
    const image = event.target as HTMLImageElement;
    if (!image.src.endsWith(this.defaultAvatarUrl)) image.src = this.defaultAvatarUrl;
    this.onProfilePhotoError();
  }

  getClientPickerPhoto(client: Client): string {
    const url = String(client.avatarUrl || client.image || '').trim();
    return url && url.toLowerCase() !== 'not found' ? url : '';
  }

  onClientPickerPhotoError(client: Client): void {
    client.avatarUrl = '';
    client.image = '';
  }

  onSelectedClientPickerPhotoError(): void {
    const selectedClient = this.coachClients.find((client) => client.id === this.clientId);
    if (selectedClient) this.onClientPickerPhotoError(selectedClient);
    if (this.client) this.onClientPickerPhotoError(this.client);
  }

  onProfilePhotoError(): void {
    if (this.client) this.onClientPickerPhotoError(this.client);
  }

  isSelectedClient(client: Client): boolean {
    return !!client.id && client.id === this.clientId;
  }

  toggleClientPicker(event: Event): void {
    event.stopPropagation();
    this.clientPickerOpen = !this.clientPickerOpen;
    if (this.clientPickerOpen) {
      this.clientSearch = '';
      this.loadCoachClients();
    }
  }

  selectProfileClient(client: Client): void {
    if (!client.id || client.id === this.clientId) {
      this.clientPickerOpen = false;
      return;
    }

    this.clientPickerOpen = false;
    this.clientSearch = '';
    // Show the known identity right away; loadClientData refreshes it silently.
    this.client = client;
    this.seededClientId = String(client.id);
    this.router.navigate(['/clients/profil-client', client.id], {
      queryParams: { tab: this.activeTab === 'dashboard' ? null : this.activeTab },
    });
  }

  private loadCoachClients(): void {
    if (this.coachClientsLoaded || this.loadingCoachClients || !this.userid) return;
    // A list kept from a previous profile shows at once (even a few minutes old); a stale one is refreshed behind it.
    const known = this.profileCache.coachClientsSnapshot(this.userid);
    if (known) {
      this.coachClients = known.clients;
      this.coachClientsLoaded = true;
      if (known.fresh) return;
    }

    this.loadingCoachClients = !known;
    // The client panel fills in behind the profile: it never shows the page loader.
    this.clientService.getListClientsByCoachWithoutPagination(this.userid, true).subscribe({
      next: (response) => {
        const clients = Array.isArray(response) ? response : response?.content || [];
        const previous = new Map<string, Client>((known?.clients || []).map((c: Client) => [String(c.id), c]));
        // Keep the photos already fetched so the rows do not flash back to initials.
        const validClients: Client[] = clients
          .filter((client: Client) => !!client.id)
          .map((client: Client) => ({ ...client, avatarUrl: client.avatarUrl || previous.get(String(client.id))?.avatarUrl || '' }));

        this.coachClients = validClients;
        this.coachClientsLoaded = true;
        this.loadingCoachClients = false;
        this.profileCache.rememberCoachClients(this.userid!, validClients);

        // The clients endpoint does not include the account avatar. Fetch the missing ones a few at a time and
        // fill each row as its photo arrives (photos shared with the client list page): the list never waits for them.
        const missing = validClients.filter((client) => !client.avatarUrl && !client.image);
        from(missing)
          .pipe(
            mergeMap(
              (client) => this.usersService.getAvatarUrl(client.id!).pipe(map((avatarUrl) => ({ client, avatarUrl }))),
              4,
            ),
            takeUntil(this.destroy$),
          )
          .subscribe(({ client, avatarUrl }) => {
            client.avatarUrl = avatarUrl;
          });
      },
      error: () => {
        if (!known) this.coachClients = [];
        this.loadingCoachClients = false;
      },
    });
  }

  get clientTargetWeight(): number | null {
    const value = (this.client as any)?.targetWeight;

    if (value === null || value === undefined || value === '') {
      return null;
    }

    const parsed = Number(value);

    return Number.isNaN(parsed) ? null : parsed;
  }


  get bodyweightMeasurements(): BodyMeasurement[] {
    return this.bodyMeasurements
      .filter((item) => item.measurementType === 'BODYWEIGHT')
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }

  get startWeight(): number | null {
    const items = this.bodyweightMeasurements;
    return items.length ? items[0].value : null;
  }

  get currentWeight(): number | null {
    const items = this.bodyweightMeasurements;
    return items.length ? items[items.length - 1].value : null;
  }

  formatWeight(valueKg: number | null | undefined): string {
    return this.coachSettingsService.formatWeight(valueKg);
  }

  loadBodyMeasurements(force = true): void {
    if (!this.clientId) {
      return;
    }
    const clientId = this.clientId;
    if (force) {
      this.profileCache.forget('measurements', clientId);
    } else {
      const known = this.profileCache.snapshot<BodyMeasurement[]>('measurements', clientId);
      if (known) {
        this.bodyMeasurements = known;
        this.measurementsLoaded = true;
        this.finishProfileLoading();
        if (this.profileCache.isFresh('measurements', clientId)) return;
      }
    }

    this.profileCache.load<BodyMeasurement[]>('measurements', this.userid || '', clientId).subscribe({
      next: (items) => {
        if (clientId !== this.clientId) return;
        this.bodyMeasurements = items || [];
        this.measurementsLoaded = true;
        this.finishProfileLoading();
      },
      error: (err) => {
        if (clientId !== this.clientId) return;
        console.error('Failed to load body measurements:', err);
        this.bodyMeasurements = [];
        this.measurementsLoaded = true;
        this.finishProfileLoading();
      },
    });
  }

  showAssignSelectModal = false;
  assignType: 'WORKOUT' | 'NUTRITION' | 'CHECKIN' = 'WORKOUT';

  showProgramSelectionModal = false;
  showNutritionSelectionModal = false;
  showNutritionExistingTypeModal = false;
  nutritionSelectionMode: 'ALL' | 'APP' | 'FILES' = 'ALL';
  showChooseModal = false;
  showWorkoutTypeModal = false;
  workoutFileEnabled = true;
  nutritionFileEnabled = true;
  showFileWorkoutImportModal = false;
  showClientWorkoutCreateModal = false;
  clientWorkoutProgramName = '';
  clientWorkoutDurationWeeks = DEFAULT_PROGRAM_WEEKS;
  clientWorkoutStartDate = '';
  /** A start proposed by the « Programmes » tab (the first day of a gap); none: today or the continuity. */
  assignPresetStart: string | null = null;
  /** The same choices as Réglages › « Durée d'un nouveau programme », so the coach's length is always one of them. */
  readonly workoutDurationOptions = PROGRAM_WEEK_CHOICES;
  showClientNutritionCreateModal = false;
  clientNutritionProgramName = '';
  clientNutritionDurationWeeks = DEFAULT_PROGRAM_WEEKS;
  clientNutritionStartDate = '';
  selectedClientNutritionPlanType: NutritionPlanChoice | null = null;

  /* Affectation (backlog-programmes.md A5/A6): what changes on the client's calendar before a creation or an import. */
  schedulePreviews: Record<string, ClientSchedulePreview> = {};
  scheduleChecking = false;
  scheduleConfirm: 'WORKOUT_CREATE' | 'NUTRITION_CREATE' | 'WORKOUT_FILE' | 'NUTRITION_FILE' | null = null;
  scheduleConfirmRows: AssignConfirmRow[] = [];
  scheduleConfirmName = '';
  scheduleConfirmStart = '';
  private scheduleConfirmed = false;
  private cachedClientIds: string[] = [];

  /** This client, as a stable list for the schedule (a new array at each check would ask the server again). */
  get profileClientIds(): string[] {
    const id = this.clientId ? String(this.clientId) : '';
    if ((this.cachedClientIds[0] || '') !== id) this.cachedClientIds = id ? [id] : [];
    return this.cachedClientIds;
  }

  /**
   * Before a creation or an import that changes the client's calendar: shows the confirmation and returns true (the
   * caller stops); once confirmed, the caller runs again and goes on.
   */
  private askScheduleConfirm(kind: 'WORKOUT_CREATE' | 'NUTRITION_CREATE' | 'WORKOUT_FILE' | 'NUTRITION_FILE',
                             programName: string, startDate: string): boolean {
    if (this.scheduleConfirmed) {
      this.scheduleConfirmed = false;
      this.scheduleConfirm = null;
      return false;
    }
    const lines = (this.schedulePreviews[String(this.clientId)]?.changes || [])
      .map(change => this.programSchedule.text(changeSentence(change, this.programSchedule.formatDate)));
    if (!lines.length) return false;
    this.scheduleConfirmRows = [{ id: String(this.clientId), name: this.fullName, lines }];
    this.scheduleConfirmName = programName;
    this.scheduleConfirmStart = startDate;
    this.scheduleConfirm = kind;
    return true;
  }

  onScheduleConfirmed(): void {
    const kind = this.scheduleConfirm;
    this.scheduleConfirmed = true;
    if (kind === 'WORKOUT_CREATE') this.createClientWorkoutProgram();
    else if (kind === 'NUTRITION_CREATE') this.createClientNutritionProgram();
    else if (kind === 'WORKOUT_FILE') this.saveAndAssignProfileFileWorkout();
    else if (kind === 'NUTRITION_FILE') this.saveAndAssignProfileFileNutrition();
  }

  onScheduleBack(): void {
    this.scheduleConfirm = null;
    this.scheduleConfirmed = false;
  }

  private resetScheduleState(): void {
    this.schedulePreviews = {};
    this.scheduleChecking = false;
    this.scheduleConfirm = null;
    this.scheduleConfirmed = false;
  }

  profileImportWorkoutFile: File | null = null;
  profileImportWorkoutName = '';
  profileImportWorkoutDetails = '';
  profileImportStartDate = '';
  profileImportEndDate = '';
  profileImportSaving = false;
  profileImportError = '';
  readonly programFileAccept = PROGRAM_FILE_ACCEPT;
  /** Upload progress of the file being sent (0-100, audit PDF/Excel 2026-11-23, lot 3). */
  uploadPercent = 0;

  showNutritionFileImportModal = false;
  profileImportNutritionFile: File | null = null;
  profileImportNutritionName = '';
  profileImportNutritionDetails = '';
  profileImportNutritionStartDate = '';
  profileImportNutritionEndDate = '';
  profileImportNutritionSaving = false;
  profileImportNutritionError = '';

  assignedAssignments: FormAssignment[] = [];
  /** Each request has its own flag: the received list ending first no longer hides the loading of the other one. */
  private loadingSubmissions = false;
  private loadingAssigned = false;
  private assigningForm = false;
  /** The received or the waiting check-ins could not be read: an error with « Réessayer », never « Aucun check-in ». */
  submissionsError = false;
  assignedError = false;

  get loadingAssignments(): boolean {
    return !!(this.loadingSubmissions || this.loadingAssigned || this.assigningForm);
  }

  get checkinsLoadError(): boolean {
    return !!(this.submissionsError || this.assignedError);
  }

  /** Every received check-in of the client (answered), newest first. */
  allSubmissions: FormAssignment[] = [];
  /** Form id, empty = every form. */
  submissionFormFilter = '';
  submissionForms: { id: string; name: string }[] = [];
  private readonly SUBMISSIONS_FETCH_SIZE = 200;
  private readonly SUBMISSIONS_MAX_EXTRA_PAGES = 4;

  /** « En attente » in three groups (see loadAssignedPage). */
  assignedLate: FormAssignment[] = [];
  assignedDue: FormAssignment[] = [];
  assignedMissed: FormAssignment[] = [];
  /** The missed group is folded until the coach opens it. */
  showMissed = false;
  /** Same limit as the coach's check-in inbox (CheckinInboxService.MISSED_AFTER_DAYS in CE). */
  private readonly MISSED_AFTER_DAYS = 7;
  nudgingId: string | null = null;
  /** Check-in to withdraw, or 'missed' for every missed one; asks first. */
  withdrawTarget: FormAssignment | 'missed' | null = null;
  withdrawing = false;
  /** Automatic sends not done yet (one line each above the list); already sent check-ins are in the list. */
  plannedItems: ClientScheduleItemDto[] = [];
  /** Automatic sends on hold for the coach's account (2026-12-22), read once. */
  sendingPaused: SendingPaused | null = null;
  private sendingPausedAsked = false;
  private readonly destroy$ = new Subject<void>();

  /**
   * « Check-ins » (2026-12-03): one list on the left (late, waiting, to review, reviewed, then the signup answers), the
   * chosen one read on the right with the same detail as the check-in inbox.
   */
  checkinFilter: 'all' | 'to_review' | 'late' = 'all';
  /** Reviewed check-ins shown before « Voir plus ». */
  reviewedShown = 10;
  /** Assignment id, 'signup', or null (nothing chosen yet). */
  selectedCheckinKey: string | null = null;
  /** Narrow screens: the chosen check-in over the list, « ← Retour » goes back. */
  checkinDetailOpen = false;
  /** A check-in from a link (notification, calendar) that is in none of the loaded lists. */
  private linkedCheckin: FormAssignment | null = null;
  /** The client's answers to the signup form, the last item of the list. */
  signupAnswers: SignupAnswers | null = null;
  /** The application this client sent through the coach's contact form before becoming a client (2026-12-21). */
  applicationAnswers: SignupAnswers | null = null;
  private applicationEmail = '';
  private readonly websiteService = inject(WebsiteService);
  /** The coach's logo could not be shown in « Voir comme mon client »: YoCoach's instead (2026-12-27). */
  previewLogoFailed = false;

  /** The coach's logo at the top of the client's menu in « Voir comme mon client », like the real menu (2026-12-27). */
  get previewCoachLogoUrl(): string | null {
    return this.previewLogoFailed ? null : ClientThemeService.current?.mobileLogoUrl?.trim() || null;
  }

  /** The coach's colors in « Voir comme mon client », read again at each opening (2026-12-27). */
  private readonly clientTheme = inject(ClientThemeService);

  preselectFormId: string | null = null;
  loadingScheduled = false;
  /** The automatic sends could not be read (the line above the list). */
  scheduledError = false;
  /** Stopping an automatic send failed: said in the confirmation window. */
  scheduledDeleteError: string | null = null;
  selectedSchedule: ClientScheduleItemDto | null = null;
  confirmScheduledDeleteOpen = false;
  deletingScheduled = false;
  selectedScheduledToDelete: ClientScheduleItemDto | null = null;

  todaysWorkout: TodaysWorkout | null = null;
  activeNutritionPlan: ActiveNutritionPlan | null = null;
  assignedWorkoutPrograms: any[] = [];
  workoutActivities: WorkoutActivity[] = [];
  workoutActivityFilter: WorkoutActivityFilter = 'ALL';
  readonly workoutActivityFilters: WorkoutActivityFilter[] = ['ALL', 'COMPLETED', 'IN_PROGRESS', 'OVERDUE', 'MISSED', 'UPCOMING'];
  readonly nutritionActivityFilters: ('ALL' | NutritionActivityStatus)[] = ['ALL', 'COMPLETED', 'IN_PROGRESS', 'NOT_LOGGED', 'OFF_PLAN'];
  workoutActivityVisibleCount = 10;
  showAllWorkoutActivity = false;
  selectedWorkoutActivity: WorkoutActivity | null = null;
  nutritionActivities: NutritionActivity[] = [];
  selectedNutritionActivity: NutritionActivity | null = null;
  showAllNutritionActivity = false;
  /** Day opened from a coach dashboard activity (?workoutDayId / ?nutritionDayId), once its plans are loaded. */
  private linkedWorkoutDayId: string | null = null;
  private linkedNutritionDayId: string | null = null;
  nutritionActivityFilter: 'ALL' | NutritionActivityStatus = 'ALL';
  nutritionActivityVisibleCount = 10;
  assignedNutritionPrograms: any[] = [];
  private pendingCreatedWorkoutToAssign: any | null = null;
  loadingDashboardPrograms = false;
  /** Programs or plans not read: the overview says so with « Réessayer » instead of « Aucun programme… Assignez ». */
  workoutProgramsError = false;
  nutritionProgramsError = false;

  get hasTodaysWorkout(): boolean {
    return !!this.todaysWorkout && this.todaysWorkout.exercises.length > 0;
  }

  get hasActiveNutritionPlan(): boolean {
    return !!this.activeNutritionPlan;
  }

  /** « Compare » on the overview: the comparison window opens right there, the coach stays on the overview. */
  showPicturesComparison = false;

  openPicturesComparison(): void {
    this.showPicturesComparison = true;
  }

  /** « See all pictures » in that window: the Pictures tab. */
  openAllPictures(): void {
    this.showPicturesComparison = false;
    this.setTab('pictures');
  }

  private isToday(date: Date | null | undefined): boolean {
    return !!date && this.isSameDate(date, this.clientToday());
  }

  get todayWorkoutActivity(): WorkoutActivity | null {
    return this.workoutActivities.find((activity) => this.isToday(activity.scheduledDate)) || null;
  }

  get todayNutritionActivity(): NutritionActivity | null {
    return this.nutritionActivities.find((activity) => this.isToday(activity.scheduledDate)) || null;
  }

  /** Chip of today's workout: only once the client did something (done, ongoing, missed). */
  get todayWorkoutStatus(): TodayStatus | null {
    const activity = this.todayWorkoutActivity;
    if (!activity) return null;
    const tone = activity.status === 'COMPLETED' || activity.status === 'COMPLETED_AFTER_WORKOUT' ? 'done'
      : activity.status === 'IN_PROGRESS' ? 'progress'
      : activity.status === 'MISSED' ? 'bad'
      : null;
    return tone ? { label: this.workoutActivityStatusLabel(activity), tone } : null;
  }

  /** Chip of today's nutrition: meals logged so far, or done / off plan. */
  get todayNutritionStatus(): TodayStatus | null {
    const activity = this.todayNutritionActivity;
    if (!activity) return null;
    if (activity.status === 'COMPLETED') return { label: this.nutritionDayStatusLabel(activity), tone: 'done' };
    if (activity.status === 'OFF_PLAN') return { label: this.nutritionDayStatusLabel(activity), tone: 'warn' };
    if (!activity.loggedMeals || !activity.plannedMeals) return null;
    const meals = this.heroFr ? 'repas' : activity.plannedMeals > 1 ? 'meals' : 'meal';
    return { label: `${activity.loggedMeals}/${activity.plannedMeals} ${meals}`, tone: 'progress' };
  }

  /** « Voir » on today's workout: the day's report when the client logged it, else the Workouts tab. */
  openTodayWorkout(): void {
    const activity = this.todayWorkoutActivity;
    if (activity && this.todayWorkoutStatus) this.openWorkoutActivity(activity);
    else this.setTab('workouts');
  }

  openTodayNutrition(): void {
    const activity = this.todayNutritionActivity;
    if (activity && this.todayNutritionStatus) this.openNutritionActivity(activity);
    else this.setTab('nutrition');
  }

  private macroSharesCache: { key: string; value: NutritionMacroShares } | null = null;

  /** Calorie share of each macro (protein/carbs 4 kcal/g, fat 9 kcal/g) for the dashboard donut; colors match the nutrition builder. */
  get nutritionMacroShares(): NutritionMacroShares | null {
    const plan = this.activeNutritionPlan;
    if (!plan) return null;
    const protein = Number(plan.protein) || 0;
    const carbs = Number(plan.carbs) || 0;
    const fat = Number(plan.fat) || 0;
    const key = `${protein}|${carbs}|${fat}`;
    if (this.macroSharesCache?.key === key) return this.macroSharesCache.value;

    const kcal = [protein * 4, carbs * 4, fat * 9];
    const total = kcal[0] + kcal[1] + kcal[2];
    const raw = total ? kcal.map((value) => (value / total) * 100) : [0, 0, 0];
    const percents = raw.map((value) => Math.round(value));
    if (total) {
      // Rounded shares must add up to 100: the rounding gap goes to the largest macro.
      const gap = 100 - percents.reduce((sum, value) => sum + value, 0);
      percents[percents.indexOf(Math.max(...percents))] += gap;
    }

    const defs = [
      { label: 'PROTEIN', grams: protein, color: '#44b4df' },
      { label: 'CARBS', grams: carbs, color: '#f59e0b' },
      { label: 'FAT', grams: fat, color: '#8b5cf6' },
    ];
    let start = 0;
    const stops = defs.map((def, index) => {
      const end = start + raw[index];
      const stop = `${def.color} ${start}% ${end}%`;
      start = end;
      return stop;
    });
    const value: NutritionMacroShares = {
      items: defs.map((def, index) => ({ ...def, percent: percents[index] })),
      gradient: total ? `conic-gradient(${stops.join(', ')})` : 'light-dark(#e5e7eb, #223455)',
    };
    this.macroSharesCache = { key, value };
    return value;
  }

  get latestWorkoutActivities(): WorkoutActivity[] {
    const today = this.clientToday().getTime();
    return this.workoutActivities
      .filter(activity =>
        activity.scheduledDate.getTime() <= today &&
        activity.status !== 'UPCOMING' &&
        activity.status !== 'NOT_STARTED'
      )
      .slice(0, 5);
  }

  get filteredWorkoutActivities(): WorkoutActivity[] {
    const filtered = this.workoutActivities.filter(activity => this.matchesWorkoutFilter(activity, this.workoutActivityFilter));
    // Upcoming: the next workout first (the others: the latest first).
    return this.workoutActivityFilter === 'UPCOMING' ? [...filtered].reverse() : filtered;
  }

  private matchesWorkoutFilter(activity: WorkoutActivity, filter: WorkoutActivityFilter): boolean {
    if (filter === 'ALL') return activity.status !== 'UPCOMING' && activity.status !== 'NOT_STARTED';
    if (filter === 'COMPLETED') return activity.status === 'COMPLETED' || activity.status === 'COMPLETED_AFTER_WORKOUT';
    if (filter === 'UPCOMING') return activity.status === 'UPCOMING' || activity.status === 'NOT_STARTED';
    return activity.status === filter;
  }

  /** The count shown on each filter of « Toute l'activité ». */
  workoutFilterCount(filter: WorkoutActivityFilter): number {
    return this.workoutActivities.filter(activity => this.matchesWorkoutFilter(activity, filter)).length;
  }

  nutritionFilterCount(filter: 'ALL' | NutritionActivityStatus): number {
    return filter === 'ALL'
      ? this.nutritionActivities.length
      : this.nutritionActivities.filter(activity => activity.status === filter).length;
  }

  workoutFilterLabel(filter: WorkoutActivityFilter): string {
    return this.translate.instant(`WORKOUT_ACTIVITY_STATUS_${filter === 'OVERDUE' ? 'NOT_LOGGED' : filter}`);
  }

  private lastSevenDays<T extends { scheduledDate: Date }>(items: T[]): T[] {
    const today = this.clientToday().getTime();
    // By the calendar, not 6 × 24 h: a day can last 23 or 25 hours when the clocks change.
    const fromDate = this.clientToday();
    fromDate.setDate(fromDate.getDate() - 6);
    const from = fromDate.getTime();
    return items.filter(item => {
      const time = this.startOfDay(item.scheduledDate).getTime();
      return time >= from && time <= today;
    });
  }

  /** The last 7 days at a glance: workouts due (today's only once started), done, missed, not logged. */
  get workoutWeekSummary(): { done: number; total: number; missed: number; notLogged: number } {
    const due = this.lastSevenDays(this.workoutActivities)
      .filter(activity => activity.status !== 'UPCOMING' && activity.status !== 'NOT_STARTED');
    return {
      done: due.filter(activity => activity.status === 'COMPLETED' || activity.status === 'COMPLETED_AFTER_WORKOUT').length,
      total: due.length,
      missed: due.filter(activity => activity.status === 'MISSED').length,
      notLogged: due.filter(activity => activity.status === 'OVERDUE').length,
    };
  }

  /**
   * Nutrition days of the last 7 days: reported (at least one meal, or the whole day) out of those due. Today counts
   * only once something is reported (it is not over); « notLogged » is the days the « Non renseigné » filter shows.
   */
  get nutritionWeekSummary(): { logged: number; total: number; notLogged: number } {
    const today = this.clientToday().getTime();
    const days = this.lastSevenDays(this.nutritionActivities)
      .filter(activity => activity.scheduledDate.getTime() < today || activity.loggedMeals > 0 || activity.status !== 'IN_PROGRESS');
    const notLogged = days.filter(activity => activity.status === 'NOT_LOGGED').length;
    return { logged: days.length - notLogged, total: days.length, notLogged };
  }

  get visibleWorkoutActivities(): WorkoutActivity[] {
    return this.filteredWorkoutActivities.slice(0, this.workoutActivityVisibleCount);
  }

  get canViewMoreWorkoutActivities(): boolean {
    return this.workoutActivityVisibleCount < this.filteredWorkoutActivities.length;
  }

  get latestNutritionActivities(): NutritionActivity[] {
    const today = this.clientToday().getTime();
    return this.nutritionActivities
      .filter(activity => activity.scheduledDate.getTime() <= today)
      .slice(0, 5);
  }

  get filteredNutritionActivities(): NutritionActivity[] {
    return this.nutritionActivities.filter(activity =>
      this.nutritionActivityFilter === 'ALL' || activity.status === this.nutritionActivityFilter
    );
  }

  get visibleNutritionActivities(): NutritionActivity[] {
    return this.filteredNutritionActivities.slice(0, this.nutritionActivityVisibleCount);
  }

  get canViewMoreNutritionActivities(): boolean {
    return this.nutritionActivityVisibleCount < this.filteredNutritionActivities.length;
  }

  private notificationAssignmentId: string | null = null;

  showCheckinModal = false;
  showFormSelectionModal = false;

  bodyMeasurements: BodyMeasurement[] = [];

  @Input() set clientIdInput(id: string) {
    if (id && id !== this.clientId) {
      this.clientId = id;
      this.loadClientData();
    }
  }

  get clientArchived(): boolean { return !!this.client?.clientStatus && this.client.clientStatus !== 'ACTIVE'; }

  /** 2026-11-23: no longer coached by this coach (left, or joined another coach): no « Reactivate ». */
  get clientFormer(): boolean { return !!this.client?.formerClient; }

  private canCoach(): boolean {
    if (!this.clientArchived) return true;
    this.toastService.error(this.translate.instant(this.clientFormer ? 'CLIENT_LEFT_COACH_ERROR' : 'ARCHIVED_CLIENT_NOTICE'));
    return false;
  }

  /** Archived or reactivated from « ⋮ » or the notice (same confirmation as the list): the file is read again. */
  onClientStatusChanged(client: Client): void {
    if (client) this.client = client;
    this.profileCache.forget('client', this.clientId);
    this.loadClientData();
  }

  /** Removed from the coach's list (nothing is erased): back to the client list. */
  onClientRemoved(): void {
    this.profileCache.forget('client', this.clientId);
    void this.router.navigate(['/clients']);
  }

  constructor(
    public programSchedule: ProgramScheduleService,
    private toastService: ToastService,
    private route: ActivatedRoute,
    private clientService: ClientService,
    private usersService: UsersService,
    private workoutService: WorkoutService,
    private router: Router,
    private nutritionService: NutritionService,
    private assignmentsApi: AssignmentsApiService,
    private formsApi: FormsApiService,
    private submissionsApi: SubmissionsApiService,
    private bodyMeasurementsService: BodyMeasurementsService,
    public coachSettingsService: CoachSettingsService,
    private translate: TranslateService,
    private profileCache: ClientProfileCacheService,
  ) {
    // The unread conversations, then whose they are (same reads as the dashboard's « Messages » card).
    this.chatUnread.unreadCounts$
      .pipe(
        map((counts) => [...counts.entries()].filter(([, count]) => count > 0)),
        distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
        debounceTime(150),
        switchMap((entries) => {
          if (!entries.length) return of(new Map<string, number>());
          const counts = new Map(entries);
          return this.coachDashboard.getConversations(entries.map(([id]) => id)).pipe(
            map((found) => {
              const byClient = new Map<string, number>();
              for (const conversation of found) {
                if (conversation.group || !conversation.clientId) continue;
                byClient.set(conversation.clientId, (byClient.get(conversation.clientId) || 0) + (counts.get(conversation.id) || 0));
              }
              return byClient;
            }),
            catchError(() => of(new Map<string, number>())),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe((byClient) => (this.unreadByClient = byClient));
    // After an assignment or an « Annuler » (backlog-programmes.md A7): the programs shown are read again.
    this.programSchedule.changed$.pipe(takeUntilDestroyed()).subscribe(() => {
      this.loadDashboardPrograms();
      this.loadHeaderOverviews();
      this.workoutsTab?.getWorkOutPlanByCoachAndClient(this.userid, this.clientId);
      this.nutritionTab?.getMealPlanByCoachAndClient(this.userid, this.clientId);
    });
    const seededClient = history.state?.profileClient as Client | undefined;
    if (seededClient?.id) {
      this.client = seededClient;
      this.seededClientId = String(seededClient.id);
    }

    this.route.paramMap.subscribe((params) => {
      const routeId = params.get('id') || '';
      if (routeId && routeId !== this.clientId) {
        this.clientId = routeId;
        this.loadClientData();
      }
    });

    this.route.queryParams.subscribe(params => {
      let tab = params['tab'] as TabId | undefined;
      // The profile has no Chat tab any more: an old ?tab=chat link opens the chat panel on the overview.
      if (tab === 'chat') {
        tab = 'dashboard';
        setTimeout(() => this.openChatPanel());
      }
      if (tab && !this.tabOpenInTeam(tab)) tab = 'dashboard';
      if (tab) {
        this.activeTab = tab;
        this.loadTabData(tab);
      }
      // « Voir comme mon client » from the list of clients: opened once, then taken out of the address.
      if (params['apercu'] === '1') {
        Promise.resolve().then(() => this.openClientPreview());
        this.router.navigate([], { relativeTo: this.route, queryParams: { apercu: null }, queryParamsHandling: 'merge', replaceUrl: true });
      }
      this.notificationAssignmentId = params['assignmentId'] || null;
      if (params['workoutDayId']) this.linkedWorkoutDayId = params['workoutDayId'];
      if (params['nutritionDayId']) this.linkedNutritionDayId = params['nutritionDayId'];
      this.openLinkedActivity();

      const openAssign = params['openAssign'] === '1';
      const preselectFormId = params['preselectFormId'];

      if (openAssign) {
        this.assignType = 'CHECKIN';
        this.showAssignSelectModal = false;
        Promise.resolve().then(() => {
          this.showFormSelectionModal = true;
        });
      }

      // Coach dashboard "Assign": the profile's own assignment flow, this client already selected.
      const openProgramAssign = params['openAssign'] === 'workout' ? 'WORKOUT'
        : params['openAssign'] === 'nutrition' ? 'NUTRITION' : null;
      if (openProgramAssign) {
        Promise.resolve().then(() => this.openAssignProgramModal(openProgramAssign));
      }

      // The calendar's « Fichiers » view (calendar check 2026-12-25, S27): the import window of that kind (its tab comes
      // with `tab`), the one of the « Fichiers » of the tab.
      const openImport = params['openImport'] === 'workout' || params['openImport'] === 'nutrition'
        ? params['openImport'] as 'workout' | 'nutrition' : null;
      if (openImport) {
        Promise.resolve().then(() => this.openFileImport(openImport));
      }

      if (typeof preselectFormId === 'string' && preselectFormId.trim() !== '') {
        this.preselectFormId = preselectFormId;
      }

      // IA-51: "First steps" guide: create the example client's program with the AI (free once).
      const openAi = params['openAssign'] === 'ai' || params['openAssign'] === 'ai-example';
      if (openAi) {
        Promise.resolve().then(() => {
          this.openClientWorkoutCreateModal();
          this.aiForExample = params['openAssign'] === 'ai-example';
        });
      }

      if (openAssign || openProgramAssign || openAi || preselectFormId || openImport) {
        this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { openAssign: null, openImport: null },
          queryParamsHandling: 'merge',
          replaceUrl: true
        });
      }
    });

    this.takePendingAssignAfterCreate();

    this.loadWorkoutFileSetting();
    if (this.clientNavOpen) this.loadCoachClients();
  }


  /**
   * A program created from this profile to be assigned (navigation state `assignAfterCreate`): read once, then taken
   * out of the browser history (2026-12-24), so a refresh (F5) or « Retour » never assigns it a second time.
   */
  private takePendingAssignAfterCreate(): void {
    const state = history.state;
    const assignAfterCreate = state?.assignAfterCreate;
    if (!assignAfterCreate) return;
    if (assignAfterCreate.type === 'workout' && assignAfterCreate.item) {
      this.pendingCreatedWorkoutToAssign = assignAfterCreate.item;
    }
    const { assignAfterCreate: _taken, ...rest } = state;
    try {
      history.replaceState(rest, '');
    } catch {
      // Without access to the history the state stays: nothing else to do.
    }
  }

  private loadWorkoutFileSetting(): void {
    this.coachSettingsService.loadConfig(true).subscribe({
      next: () => {
        this.workoutFileEnabled = this.coachSettingsService.shouldUseWorkoutFiles();
        this.nutritionFileEnabled = this.coachSettingsService.shouldUseNutritionFiles();

        if (!this.workoutFileEnabled) {
          this.showFileWorkoutImportModal = false;
    this.showNutritionFileImportModal = false;
        }

        if (!this.nutritionFileEnabled) {
          this.showNutritionFileImportModal = false;
          this.showNutritionExistingTypeModal = false;
          if (this.nutritionSelectionMode === 'FILES') {
            this.nutritionSelectionMode = 'APP';
          }
        }
      },
      error: () => {
        this.workoutFileEnabled = this.coachSettingsService.shouldUseWorkoutFiles();
        this.nutritionFileEnabled = this.coachSettingsService.shouldUseNutritionFiles();
      },
    });
  }

  private loadClientData(): void {
    if (!this.clientId) return;
    // The « Entraînement » and « Nutrition » tabs: read now, shown at once when the coach opens them.
    this.programSchedule.prefetchOverviews(this.clientId);
    this.heroPhotoFailed = false;
    this.profilePanelOpen = false;
    this.loadHeaderOverviews();
    const cachedClient = this.profileCache.snapshot<Client>('client', this.clientId);
    if (cachedClient && this.seededClientId !== String(this.clientId)) {
      this.client = cachedClient;
      this.seededClientId = String(this.clientId);
    }
    const hasSeededClient = this.seededClientId === String(this.clientId);
    // Another client with nothing known about them yet: the previous client's identity is never kept under the new
    // address (the header, « Assigner »… would act on the wrong person while the new one loads or if it fails).
    if (!hasSeededClient && this.client && String(this.client.id) !== String(this.clientId)) {
      this.client = undefined as unknown as Client;
    }
    this.clientLoadError = false;
    this.submissionsError = false;
    this.assignedError = false;
    this.scheduledError = false;
    this.loadingSubmissions = false;
    this.loadingAssigned = false;
    this.profileLoading = !hasSeededClient;
    this.clientHeaderLoaded = hasSeededClient;
    this.measurementsLoaded = false;
    this.workoutDashboardLoaded = false;
    this.nutritionDashboardLoaded = false;
    this.checkinsLoaded = false;
    this.submissionsLoaded = false;
    this.allSubmissions = [];
    this.submissionForms = [];
    this.submissionFormFilter = '';
    this.assignedLoaded = false;
    this.assignedAssignments = [];
    this.assignedLate = [];
    this.assignedDue = [];
    this.assignedMissed = [];
    this.plannedItems = [];
    this.signupAnswers = null;
    this.applicationAnswers = null;
    this.applicationEmail = '';
    this.checkinFilter = 'all';
    this.reviewedShown = 10;
    this.selectedCheckinKey = null;
    this.checkinDetailOpen = false;
    this.linkedCheckin = null;
    this.openedTabs = new Set<TabId>([this.activeTab]);
    this.clientKey = [this.clientId];
    if (!(hasSeededClient && this.profileCache.isFresh('client', this.clientId))) {
      this.getClientById(this.clientId, hasSeededClient);
    } else {
      this.applyClient(this.profileCache.snapshot<Client>('client', this.clientId)!, this.clientId);
    }
    this.loadBodyMeasurements(false);
    this.loadDashboardPrograms(false);
    this.loadTabData(this.activeTab);
    this.prefetchCheckins();
    this.loadSheet();
    this.loadGlance();
  }

  private checkinsPrefetch?: ReturnType<typeof setTimeout>;

  /**
   * Check-ins read in the background (2026-12-08): it was the slowest tab, read only on its first click, then its
   * list and the chosen check-in one after the other. Now the tab is drawn hidden shortly after the profile opens, so
   * the list and the chosen check-in are ready when the coach opens it; coming back to it reads nothing again.
   */
  private prefetchCheckins(): void {
    clearTimeout(this.checkinsPrefetch);
    const clientId = this.clientId;
    if (!clientId || this.checkinsLoaded || !this.teamSpace.canRead('TRACKING')) return;
    this.checkinsPrefetch = setTimeout(() => {
      if (clientId !== this.clientId || this.checkinsLoaded) return;
      this.openedTabs.add('checkins');
      this.loadTabData('checkins');
    }, 400);
  }

  isTabOpened(tab: TabId): boolean {
    return this.openedTabs.has(tab);
  }

  private loadTabData(tab: TabId): void {
    this.openedTabs.add(tab);
    if (tab === 'chat') this.fitChatPane();
    if (tab === 'checkins' && !this.checkinsLoaded) {
      this.checkinsLoaded = true;
      this.loadClientAssignments();
    }
  }

  getClientById(id: string, silent = false) {
    // Silent (identity already shown): shared with a prefetch from the list and kept for the next opening.
    // Kept for the next opening and shared with the tabs (measurements units) and a prefetch from the list.
    this.profileCache.load<Client>('client', this.userid || '', id).subscribe({
      next: (res) => {
        if (String(id) !== String(this.clientId)) return;
        this.applyClient(res, id);
      },
      error: (err) => {
        // An answer for a client the coach already left is dropped.
        if (String(id) !== String(this.clientId)) return;
        console.error('Failed to load client profile:', err);
        // Identity already shown for this very client (from the list): the page stays, only refreshed later.
        const known = !!this.client && String(this.client.id) === String(id);
        if (silent && known) {
          this.clientHeaderLoaded = true;
          this.finishProfileLoading();
          return;
        }
        this.client = undefined as unknown as Client;
        this.clientLoadError = true;
        this.profileLoading = false;
      },
    });
  }

  /** « Réessayer » of « Impossible de charger ce client »: the whole file is read again. */
  retryClientLoad(): void {
    if (!this.clientId) return;
    this.clientLoadError = false;
    this.profileCache.forget('client', this.clientId);
    this.loadClientData();
  }

  private applyClient(res: Client, id: string): void {
    const avatarUrl = this.client && String(this.client.id) === String(id) ? this.client.avatarUrl : undefined;
    this.client = avatarUrl && !res.avatarUrl ? { ...res, avatarUrl } : res;
    this.loadApplication(res.email);
    this.enrichProfilePhoto(id);
    this.clientHeaderLoaded = true;
    this.finishProfileLoading();
    this.assignPendingCreatedWorkoutIfNeeded();
  }

  private enrichProfilePhoto(id: string): void {
    this.usersService.getAvatarUrl(id).subscribe((avatarUrl) => {
      if (!this.client || !avatarUrl || String(this.client.id) !== String(id)) return;
      this.client = { ...this.client, avatarUrl };
    });
  }

  private finishProfileLoading(): void {
    // Only the identity request blocks opening the profile. Measurements and
    // program details enrich the already visible dashboard in the background.
    this.profileLoading = !this.clientHeaderLoaded;
    this.warmUpMainTabs();
  }

  /** Workouts and nutrition tabs prepared once per client, after the dashboard. */
  private tabsWarmedFor = '';

  /**
   * The two most used tabs are created (hidden) once the dashboard is loaded: their lists load in the background
   * and the first click on them is instant. The tabs stay as they are when the coach already opened them.
   */
  private warmUpMainTabs(): void {
    const clientId = this.clientId;
    if (!clientId || this.tabsWarmedFor === clientId || !this.workoutDashboardLoaded || !this.nutritionDashboardLoaded) return;
    this.tabsWarmedFor = clientId;
    setTimeout(() => {
      if (this.clientId !== clientId) return;
      this.openedTabs.add('workouts');
      this.openedTabs.add('nutrition');
      this.openedTabs.add('tasks');
    }, 400);
  }


  private loadDashboardPrograms(force = true): void {
    if (!this.clientId || !this.userid) {
      this.workoutDashboardLoaded = true;
      this.nutritionDashboardLoaded = true;
      this.finishProfileLoading();
      return;
    }
    const clientId = this.clientId;

    // Plans changed (or another client): the calendar tab shows them, it is created again on its next visit.
    if (this.activeTab !== 'calendar') this.openedTabs.delete('calendar');

    this.workoutProgramsError = false;
    this.nutritionProgramsError = false;
    if (force) {
      this.profileCache.forget('workouts', clientId);
      this.profileCache.forget('nutrition', clientId);
    }
    const knownWorkouts = force ? null : this.profileCache.snapshot<any[]>('workouts', clientId);
    const knownNutrition = force ? null : this.profileCache.snapshot<any[]>('nutrition', clientId);
    if (knownWorkouts) this.applyWorkoutPlans(knownWorkouts);
    else {
      this.todaysWorkout = null;
      this.workoutActivities = [];
    }
    if (knownNutrition) this.applyNutritionPlans(knownNutrition);
    else {
      this.activeNutritionPlan = null;
      this.nutritionActivities = [];
    }
    const workoutsFresh = !!knownWorkouts && this.profileCache.isFresh('workouts', clientId);
    const nutritionFresh = !!knownNutrition && this.profileCache.isFresh('nutrition', clientId);
    this.loadingDashboardPrograms = !nutritionFresh;

    // The assigned-plan lists already hold the full plans (days, sessions, meals and the client logs), with
    // the assignment dates computed by the server: the dashboard is built from them in one request each.
    if (!workoutsFresh) {
      this.profileCache.load<any[]>('workouts', this.userid, clientId).subscribe({
        next: (plans) => {
          if (clientId === this.clientId) this.applyWorkoutPlans(plans);
        },
        error: (err) => {
          if (clientId !== this.clientId) return;
          console.error('Failed to load today workout:', err);
          this.assignedWorkoutPrograms = [];
          this.todaysWorkout = null;
          this.workoutActivities = [];
          this.workoutProgramsError = true;
          this.workoutDashboardLoaded = true;
          this.finishProfileLoading();
        },
      });
    }

    if (!nutritionFresh) {
      this.profileCache.load<any[]>('nutrition', this.userid, clientId).subscribe({
        next: (plans) => {
          if (clientId !== this.clientId) return;
          this.applyNutritionPlans(plans);
          this.loadingDashboardPrograms = false;
        },
        error: (err) => {
          if (clientId !== this.clientId) return;
          console.error('Failed to load active nutrition plan:', err);
          this.assignedNutritionPrograms = [];
          this.activeNutritionPlan = null;
          this.nutritionActivities = [];
          this.loadingDashboardPrograms = false;
          this.nutritionProgramsError = true;
          this.nutritionDashboardLoaded = true;
          this.finishProfileLoading();
        },
      });
    }
  }

  /** « Réessayer » of the overview when the programs or plans could not be read. */
  retryDashboardPrograms(): void {
    this.loadDashboardPrograms(true);
  }

  private applyWorkoutPlans(plans: any[]): void {
    this.assignedWorkoutPrograms = this.sortPlansByStartDate(plans);
    this.todaysWorkout = this.extractTodaysWorkout(plans);
    this.workoutActivities = buildWorkoutActivities(plans);
    this.workoutDashboardLoaded = true;
    this.finishProfileLoading();
    this.openLinkedActivity();
  }

  private applyNutritionPlans(plans: any[]): void {
    this.assignedNutritionPrograms = this.sortPlansByStartDate(plans);
    this.activeNutritionPlan = this.extractTodaysNutrition(plans);
    this.nutritionActivities = buildNutritionActivities(plans);
    this.nutritionDashboardLoaded = true;
    this.finishProfileLoading();
    this.openLinkedActivity();
  }

  /** Opens the day a coach dashboard link points to; a day no longer in the plans leaves the dashboard as is. */
  private openLinkedActivity(): void {
    let handled = false;
    if (this.linkedWorkoutDayId && this.workoutDashboardLoaded) {
      const activity = this.workoutActivities.find(item => item.id === this.linkedWorkoutDayId);
      this.linkedWorkoutDayId = null;
      handled = true;
      if (activity) this.openWorkoutActivity(activity);
    }
    if (this.linkedNutritionDayId && this.nutritionDashboardLoaded) {
      const activity = this.nutritionActivities.find(item => item.id === this.linkedNutritionDayId);
      this.linkedNutritionDayId = null;
      handled = true;
      if (activity) this.openNutritionActivity(activity);
    }
    if (handled) {
      this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { workoutDayId: null, nutritionDayId: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    }
  }

  private extractTodaysWorkout(plans: any[]): TodaysWorkout | null {
    const today = this.clientToday();

    for (const plan of this.sortPlansByStartDate(plans)) {
      const days = plan?.workoutDays || [];
      const start = this.safeDate(plan?.startDate);

      for (let index = 0; index < days.length; index++) {
        const day = days[index];
        const dayDate = this.resolveProgramDayDate(day, start, index);

        if (!dayDate || !this.isSameDate(dayDate, today)) continue;
        if (day?.restDay === true) return null;

        const exercises = this.extractWorkoutExercises(day);
        if (!exercises.length) return null;

        const currentDay = index + 1;
        const totalDays = days.length || currentDay;

        return {
          programName: plan?.name || this.tr('Workout program', 'Programme d’entraînement'),
          currentWeek: Math.max(1, Math.ceil(currentDay / 7)),
          totalWeeks: Math.max(1, Math.ceil(totalDays / 7)),
          name: capitalizeFirst(day?.title || day?.name || day?.dayOfWeek) || `${this.heroFr ? 'Jour' : enOrAr('Day')} ${currentDay}`,
          exercises,
          totalSets: allExercises(day).reduce((sum: number, exercise: any) =>
            sum + (exercise?.sets || []).filter((set: any) => !isWarmupSetType(set?.type)).length, 0),
          minutes: estimatedWorkoutMinutes(day),
        };
      }
    }

    return null;
  }

  private extractWorkoutExercises(day: any): TodayExercise[] {
    return allExercises(day).map((exercise: any) => ({
      name: capitalizeFirst(exercise?.name || exercise?.exerciseRef?.name) || (this.heroFr ? 'Exercice' : enOrAr('Exercise')),
      volume: this.exerciseVolume(exercise),
      image: exerciseCardImage(exercise),
    }));
  }

  /** « 3 × 12 », « 3 × 8–12 », « 3 × 30 s » or « 20 min »: what the client has to do, warm-up sets left out. */
  private exerciseVolume(exercise: any): string {
    const sets: any[] = (exercise?.sets || []).filter((set: any) => !isWarmupSetType(set?.type));
    if (!sets.length) return exercise?.duration ? `${exercise.duration} min` : '';
    const range = (values: any[]): string | null => {
      const known = values.map((value) => Number(value)).filter((value) => Number.isFinite(value) && value > 0);
      if (!known.length) return null;
      const min = Math.min(...known);
      const max = Math.max(...known);
      return min === max ? `${min}` : `${min}–${max}`;
    };
    const timed = String(exercise?.measure || '').toUpperCase() === 'TIME';
    if (timed) {
      const seconds = range(sets.map((set) => set?.durationSec));
      if (seconds) return `${sets.length} × ${seconds} s`;
    } else if (exercise?.type === 'CARDIO') {
      const minutes = range(sets.map((set) => set?.duration));
      if (minutes) return sets.length > 1 ? `${sets.length} × ${minutes} min` : `${minutes} min`;
    } else {
      const reps = range(sets.map((set) => parseInt(String(set?.reps ?? ''), 10)));
      if (reps) return `${sets.length} × ${reps}`;
    }
    return `${sets.length} ${this.heroFr ? (sets.length > 1 ? 'séries' : 'série') : (sets.length > 1 ? 'sets' : 'set')}`;
  }

  private extractTodaysNutrition(plans: any[]): ActiveNutritionPlan | null {
    const today = this.clientToday();

    for (const plan of this.sortPlansByStartDate(plans)) {
      const days = plan?.mealDays || [];
      const start = this.safeDate(plan?.startDate);

      for (let index = 0; index < days.length; index++) {
        const day = days[index];
        const dayDate = this.resolveProgramDayDate(day, start, index);

        if (!dayDate || !this.isSameDate(dayDate, today)) continue;

        const targets = day?.dayTargets || {};
        const meals = plannedMeals(day);

        return {
          name: plan?.name || this.tr('Nutrition plan', 'Plan nutrition'),
          dailyCalories: Number(targets.calories || 0),
          protein: Number(targets.proteinG || 0),
          carbs: Number(targets.carbsG || 0),
          fat: Number(targets.fatG || 0),
          mealCount: meals.length,
        };
      }
    }

    return null;
  }

  private sortPlansByStartDate(plans: any[]): any[] {
    return [...(plans || [])].sort((a, b) => {
      const aDate = (this.safeDate(a?.endDate) || this.safeDate(a?.startDate))?.getTime() || 0;
      const bDate = (this.safeDate(b?.endDate) || this.safeDate(b?.startDate))?.getTime() || 0;
      return bDate - aDate;
    });
  }

  get latestWorkoutPrograms(): any[] {
    return (this.assignedWorkoutPrograms || []).slice(0, 3);
  }

  get latestNutritionPrograms(): any[] {
    return (this.assignedNutritionPrograms || []).slice(0, 3);
  }

  getProgramDisplayName(program: any): string {
    return program?.name || program?.programName || this.tr('Program', 'Programme');
  }

  getProgramDateRange(program: any): string {
    const start = this.formatShortDate(program?.startDate);
    const end = this.formatShortDate(program?.endDate);

    if (start && end) return `${start} - ${end}`;
    if (start) return this.heroFr ? `À partir du ${start}` : enOrAr(`From ${start}`);
    if (end) return this.heroFr ? `Jusqu’au ${end}` : enOrAr(`Until ${end}`);

    return this.tr('No dates set', 'Sans dates');
  }

  private formatShortDate(value: any): string {
    const date = this.safeDate(value);
    if (!date) return '';

    return date.toLocaleDateString(arLocaleOr('fr-FR'), {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  }

  private resolveProgramDayDate(day: any, planStart: Date | null, index: number): Date | null {
    const explicitDate = this.safeDate(day?.date);
    if (explicitDate) return explicitDate;
    if (!planStart) return null;

    const dayNumber = Number(day?.dayNumber || index + 1);
    const date = new Date(planStart);
    date.setDate(planStart.getDate() + Math.max(0, dayNumber - 1));
    return this.startOfDay(date);
  }

  private safeDate(value: any): Date | null {
    // « 2026-12-24 » is that day for the coach, wherever they are (not the day before west of London).
    const date = localDate(value);
    return date ? this.startOfDay(date) : null;
  }

  /**
   * Fiche client 2026-12-29 (M4): « aujourd'hui » is the client's own calendar day (sent with the programs' overview,
   * else from the time zone of the sheet), not the coach's: a client in Canada, in the evening in Tunisia, still has today's session to do. The
   * coach's day while the sheet is read, or for an unknown zone.
   */
  private clientToday(): Date {
    const now = new Date();
    // The client's day as the server reads it (the « Programmes » overview, as in the app), else from their zone.
    const serverDay = /^(\d{4})-(\d{2})-(\d{2})$/.exec(this.headerWorkout?.today || this.headerNutrition?.today || '');
    if (serverDay) return new Date(Number(serverDay[1]), Number(serverDay[2]) - 1, Number(serverDay[3]));
    const zone = this.sheet?.timeZone;
    if (zone) {
      try {
        const parts = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' })
          .formatToParts(now);
        const part = (type: string) => Number(parts.find((item) => item.type === type)?.value);
        const year = part('year');
        const month = part('month');
        const day = part('day');
        if (year && month && day) return new Date(year, month - 1, day);
      } catch {
        // An unknown zone: the coach's day.
      }
    }
    return this.startOfDay(now);
  }

  /** An overview arrived: when it says the client is on another day, today's session and meals are chosen again. */
  private onHeaderOverview(set: () => void): void {
    const before = this.clientToday().getTime();
    set();
    if (this.clientToday().getTime() !== before) this.refreshClientDay();
  }

  /** The sheet (and the client's time zone) arrived after the programs: today's session and meals are chosen again. */
  private refreshClientDay(): void {
    if (this.workoutDashboardLoaded) this.todaysWorkout = this.extractTodaysWorkout(this.assignedWorkoutPrograms);
    if (this.nutritionDashboardLoaded) this.activeNutritionPlan = this.extractTodaysNutrition(this.assignedNutritionPrograms);
  }

  private startOfDay(date: Date): Date {
    const copy = new Date(date);
    copy.setHours(0, 0, 0, 0);
    return copy;
  }

  private isSameDate(a: Date, b: Date): boolean {
    return a.getFullYear() === b.getFullYear()
      && a.getMonth() === b.getMonth()
      && a.getDate() === b.getDate();
  }

  // ───────────── Check-ins: one list, the chosen one read beside it ─────────────

  private ofForm(a: FormAssignment): boolean {
    return !this.submissionFormFilter || a.formId === this.submissionFormFilter;
  }

  /** Every check-in to review (the « À vérifier » chip), whatever the form filter. */
  get pendingSubmissionsCount(): number {
    return this.allSubmissions.filter(a => a.status !== 'REVIEWED').length;
  }

  /** Late check-ins (the « En retard » chip). */
  get lateCount(): number {
    return this.assignedLate.length;
  }

  /**
   * Forms of the client's check-ins (received and waiting), for the filter shown with two forms or more. Kept in a
   * field: a new array on every check would rebuild the options.
   */
  private refreshSubmissionForms(): void {
    const names = new Map<string, string>();
    [...this.allSubmissions, ...this.assignedAssignments].forEach(a => {
      if (a.formId && !names.has(a.formId)) names.set(a.formId, a.formName || '');
    });
    this.submissionForms = Array.from(names, ([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
    if (this.submissionFormFilter && !names.has(this.submissionFormFilter)) this.submissionFormFilter = '';
  }

  /** The list, in reading order: late, waiting, to review, reviewed (the oldest behind « Voir plus »). */
  get checkinItems(): CheckinListItem[] {
    const toReview = this.allSubmissions.filter(a => a.status !== 'REVIEWED' && this.ofForm(a));
    const item = (kind: CheckinListKind) => (a: FormAssignment): CheckinListItem => ({ key: a.id, kind, assignment: a });
    if (this.checkinFilter === 'to_review') return toReview.map(item('to_review'));
    const late = this.assignedLate.filter(a => this.ofForm(a)).map(item('late'));
    if (this.checkinFilter === 'late') return late;
    const reviewed = this.reviewedItems.slice(0, this.reviewedShown).map(item('reviewed'));
    return [...late, ...this.assignedDue.filter(a => this.ofForm(a)).map(item('due')), ...toReview.map(item('to_review')), ...reviewed];
  }

  private get reviewedItems(): FormAssignment[] {
    return this.allSubmissions.filter(a => a.status === 'REVIEWED' && this.ofForm(a));
  }

  /** Reviewed check-ins behind « Voir plus ». */
  get hiddenReviewedCount(): number {
    return this.checkinFilter === 'all' ? Math.max(0, this.reviewedItems.length - this.reviewedShown) : 0;
  }

  showMoreReviewed(): void {
    this.reviewedShown += 20;
  }

  /** Missed check-ins (late by more than a week): folded at the end of the list. */
  get missedItems(): CheckinListItem[] {
    if (this.checkinFilter !== 'all') return [];
    return this.assignedMissed.filter(a => this.ofForm(a)).map(a => ({ key: a.id, kind: 'missed' as const, assignment: a }));
  }

  get hasAnyCheckin(): boolean {
    return !!(this.allSubmissions.length || this.assignedAssignments.length || this.signupAnswers || this.applicationAnswers);
  }

  setCheckinFilter(filter: 'to_review' | 'late'): void {
    this.checkinFilter = this.checkinFilter === filter ? 'all' : filter;
  }

  trackCheckin = (_: number, item: CheckinListItem) => item.key;

  /** The chosen check-in (any list, or the one a link opened). */
  get selectedCheckin(): FormAssignment | null {
    const key = this.selectedCheckinKey;
    if (!key || key === 'signup' || key === 'application') return null;
    return this.allSubmissions.find(a => a.id === key)
      ?? this.assignedAssignments.find(a => a.id === key)
      ?? (this.linkedCheckin?.id === key ? this.linkedCheckin : null);
  }

  get signupSelected(): boolean {
    return this.selectedCheckinKey === 'signup' && !!this.signupAnswers;
  }

  get applicationSelected(): boolean {
    return this.selectedCheckinKey === 'application' && !!this.applicationAnswers;
  }

  /** Where a check-in stands: late, waiting, missed, to review, reviewed. */
  checkinKindOf(a: FormAssignment): CheckinListKind {
    if (a.status === 'REVIEWED') return 'reviewed';
    if (a.status === 'SUBMITTED') return 'to_review';
    return this.assignedGroupOf(a);
  }

  /** The next check-in to review after the chosen one (list order), for « Traité, suivant ». */
  get nextToReview(): FormAssignment | null {
    const toReview = this.allSubmissions.filter(a => a.status !== 'REVIEWED' && this.ofForm(a));
    const at = toReview.findIndex(a => a.id === this.selectedCheckinKey);
    const rest = at >= 0 ? [...toReview.slice(at + 1), ...toReview.slice(0, at)] : toReview;
    return rest.find(a => a.id !== this.selectedCheckinKey) ?? null;
  }

  selectCheckin(key: string): void {
    if (key !== this.selectedCheckinKey) this.closeCheckinEdit();
    this.selectedCheckinKey = key;
    this.checkinDetailOpen = true;
    // Narrow screens: the check-in replaces the list, read from its top.
    if (typeof window !== 'undefined' && window.matchMedia?.('(max-width: 900px)').matches) {
      setTimeout(() => document.querySelector('.ck-pane')?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
    }
  }

  closeCheckinDetail(): void {
    this.checkinDetailOpen = false;
  }

  selectNextToReview(): void {
    const next = this.nextToReview;
    if (next) this.selectCheckin(next.id);
  }

  /** A check-in from a link or the calendar: the Check-ins tab opens on it. */
  showCheckin(a: FormAssignment): void {
    if (!a?.id || (a.assigneeId && a.assigneeId !== this.clientId)) return;
    const known = this.allSubmissions.some(x => x.id === a.id) || this.assignedAssignments.some(x => x.id === a.id);
    if (!known) this.linkedCheckin = a;
    if (this.activeTab !== 'checkins') this.setTab('checkins');
    this.selectCheckin(a.id);
  }

  /** Once the lists are read: the first to review, else the newest received, else the first waiting, else the signup. */
  private chooseDefaultCheckin(): void {
    if (!this.submissionsLoaded || !this.assignedLoaded) return;
    if (this.selectedCheckinKey && (this.selectedCheckin || this.signupSelected || this.applicationSelected)) return;
    const first = this.allSubmissions.find(a => a.status !== 'REVIEWED')
      ?? this.allSubmissions[0]
      ?? this.assignedLate[0] ?? this.assignedDue[0] ?? this.assignedMissed[0];
    this.selectedCheckinKey = first ? first.id : this.signupAnswers ? 'signup' : this.applicationAnswers ? 'application' : null;
  }

  /** Reviewed (or its comment saved) on the right: the list follows, then the next one when asked. */
  onCheckinReviewed({ updated, goNext }: CheckinReviewed): void {
    const next = goNext ? this.nextToReview : null;
    this.allSubmissions = this.allSubmissions.map(a => a.id === updated.id ? { ...a, ...updated } : a);
    if (this.linkedCheckin?.id === updated.id) this.linkedCheckin = { ...this.linkedCheckin, ...updated };
    if (next && next.id !== updated.id) this.selectCheckin(next.id);
  }

  /** « 1 déc. »: the day a row is about (sent, or due for a waiting one). */
  checkinItemDate(item: CheckinListItem): string {
    const a = item.assignment;
    const received = item.kind === 'to_review' || item.kind === 'reviewed';
    return this.shortDate(received ? (a.submittedAt || a.assignedAt) : (a.dueAt || a.assignedAt));
  }

  checkinItemStatus(item: CheckinListItem): string {
    return this.statusKey(item.kind, item.assignment);
  }

  checkinKindStatus(a: FormAssignment): string {
    return this.statusKey(this.checkinKindOf(a), a);
  }

  private statusKey(kind: CheckinListKind, a: FormAssignment): string {
    switch (kind) {
      case 'late': return 'PROFILE_CHECKINS.CHIP_LATE';
      case 'missed': return 'PROFILE_CHECKINS.CHIP_MISSED';
      case 'to_review': return 'PROFILE_CHECKINS.CHIP_TO_REVIEW';
      case 'reviewed': return 'PROFILE_CHECKINS.CHIP_REVIEWED';
      default:
        if (a.correctionRequestedAt) return 'PROFILE_CHECKINS.CHIP_TO_FIX';
        return a.status === 'OPENED' ? 'PROFILE_CHECKINS.CHIP_OPENED' : 'PROFILE_CHECKINS.CHIP_SENT';
    }
  }

  /** The line under a row: the time and on time / late for an answered one, when it is due for a waiting one. */
  checkinItemWhen(item: CheckinListItem): string {
    const received = item.kind === 'to_review' || item.kind === 'reviewed';
    return received ? this.submissionTiming(item.assignment) : this.assignedSubtitle(item.assignment);
  }

  /** Above the chosen check-in: « 1 déc. · 18:40 · à l'heure », or « À rendre le 8 déc. · 2 jours de retard ». */
  checkinPaneWhen(a: FormAssignment): string {
    if (a.status === 'SUBMITTED' || a.status === 'REVIEWED') {
      return [this.shortDate(a.submittedAt || a.assignedAt), this.submissionTiming(a)].filter(Boolean).join(' · ');
    }
    const due = this.shortDate(a.dueAt);
    return [due ? this.translate.instant('PROFILE_CHECKINS.DUE_ON', { date: due }) : '', this.assignedSubtitle(a)]
      .filter(Boolean).join(' · ');
  }

  /** A send that repeats (FORM_SCHEDULE with a rhythm); else it leaves once, on its date (2026-12-09). */
  isRepeating(item: ClientScheduleItemDto | null | undefined): boolean {
    return isRepeatingSend(item);
  }

  /** The next automatic send of a plan: « mar. 9 déc., 08:00 » (the year when it is not this one). */
  plannedSendDate(item: ClientScheduleItemDto | null | undefined): string {
    return plannedSendDate(this.translate, item, this.clientFirstName, this.currentLang);
  }


  shortDay(value?: string | null): string {
    return this.shortDate(value);
  }

  /** The schedule window's question preview: one star per point. */
  getStarsArray(max: number = 5): number[] {
    return Array.from({ length: max }, (_, i) => i + 1);
  }

  /**
   * The application the client sent through the contact form, found by their e-mail (a coach's team member is
   * refused: nothing is shown). Shown like the signup answers.
   */
  private loadApplication(email?: string | null): void {
    const clientEmail = (email || '').trim().toLowerCase();
    if (!clientEmail || clientEmail === this.applicationEmail) return;
    this.applicationEmail = clientEmail;
    const clientId = this.clientId;
    this.websiteService.getApplicationByEmail(clientEmail).pipe(takeUntil(this.destroy$)).subscribe({
      next: (lead) => {
        if (clientId !== this.clientId) return;
        this.applicationAnswers = this.toSignupAnswers(lead);
        this.chooseDefaultCheckin();
      },
      error: () => undefined,
    });
  }

  private toSignupAnswers(lead: CoachWebsiteLead | null): SignupAnswers | null {
    const answers = lead?.answers ?? [];
    if (!answers.length) return null;
    return {
      formTitle: this.translate.instant('PROFILE_CHECKINS.APPLICATION_FORM'),
      submittedAt: lead!.createdAt,
      rows: answers.map((answer) => ({
        label: answer.label,
        type: answer.type === 'YES_NO' ? 'YES_NO' : answer.type === 'SCALE' ? 'STAR_RATING' : 'TEXT',
        value: answer.type === 'YES_NO' || answer.type === 'SCALE' ? null : answer.values.join(', '),
        rating: answer.type === 'SCALE' ? Number(answer.values[0]) : null,
        maxStars: answer.type === 'SCALE' ? (answer.scaleMax || 10) : null,
        yes: answer.type === 'YES_NO' ? answer.values[0] === 'YES' : null,
      })),
    } as SignupAnswers;
  }

  /** The signup answers (filled at onboarding), the last item of the list (and in the profile panel). */
  private loadSignupAnswers(): void {
    const clientId = this.clientId;
    if (!clientId) return;
    this.submissionsApi.getSignupAnswers(clientId, true).pipe(takeUntil(this.destroy$)).subscribe({
      next: (answers) => {
        if (clientId !== this.clientId) return;
        // Photos are not asked at signup: a photo question of the form is left out.
        const rows = (answers?.rows ?? []).filter(row => row.type !== 'PHOTO');
        this.signupAnswers = answers && rows.length ? { ...answers, rows } : null;
        this.chooseDefaultCheckin();
      },
      error: () => undefined,
    });
  }

  /** « Envoyé à 18:40 · à l'heure » / « 2 jours de retard » under a received check-in. */
  submissionTiming(a: FormAssignment): string {
    const sentRaw = a.submittedAt || a.assignedAt;
    const sent = sentRaw ? new Date(sentRaw) : null;
    if (!sent || Number.isNaN(sent.getTime())) return '';
    const time = `${String(sent.getHours()).padStart(2, '0')}:${String(sent.getMinutes()).padStart(2, '0')}`;
    const due = a.dueAt ? new Date(a.dueAt) : null;
    if (!a.submittedAt || !due || Number.isNaN(due.getTime())) {
      return this.translate.instant('PROFILE_CHECKINS.SENT_AT', { time });
    }
    // Whole days only: the due day counts until its end (older check-ins have a due time at midnight or at the send
    // time, so a check-in sent later that same day is on time).
    const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const days = Math.round((dayStart(sent) - dayStart(due)) / 86_400_000);
    if (days <= 0) {
      return `${time} · ${this.translate.instant('PROFILE_CHECKINS.ON_TIME')}`;
    }
    const late = days === 1
      ? this.translate.instant('PROFILE_CHECKINS.LATE_ONE')
      : this.translate.instant('PROFILE_CHECKINS.LATE_MANY', { count: days });
    return `${time} · ${late}`;
  }

  async loadClientAssignments(): Promise<void> {
    if (!this.clientId) return;

    // At once: one list for received and waiting check-ins, the automatic sends above it, the signup answers last.
    this.loadSubmissionsPage();
    this.loadAssignedPage();
    this.loadScheduledItems();
    this.loadSignupAnswers();
    this.loadSendingPaused();
  }

  /** « Envois en pause » (2026-12-22): asked once, an error reads as not paused. */
  private loadSendingPaused(): void {
    if (this.sendingPausedAsked) return;
    this.sendingPausedAsked = true;
    this.formsApi.getSendingPaused().pipe(takeUntil(this.destroy$)).subscribe((state) => (this.sendingPaused = state));
  }

  get isSendingPaused(): boolean {
    return !!this.sendingPaused?.paused;
  }

  /** The client's zone from a planned send (the server gives it there), for « (heure de Julie) ». */
  get clientTimeZone(): string | null {
    return this.plannedItems.find((item) => !!item.timeZone)?.timeZone ?? null;
  }

  /**
   * Every received check-in of the client, in one go (rows only, no questions): the "To review" ones go on top
   * and the filters count without asking the server again. A client rarely has more than a few dozen.
   */
  loadSubmissionsPage(): void {
    if (!this.clientId) return;

    this.loadingSubmissions = true;
    this.submissionsError = false;
    const clientId = this.clientId;
    const fetchPage = (index: number) => this.assignmentsApi.pageOwnerAssignmentsByAssigneeIdStatuses(
      index,
      this.SUBMISSIONS_FETCH_SIZE,
      'submittedAt',
      'DESC',
      clientId,
      ['SUBMITTED', 'REVIEWED'],
      undefined,
      true, // shown in place by the section loader
      true // rows only: no questions, form name included
    );

    fetchPage(0)
      .pipe(
        switchMap(first => {
          const extraPages = Math.min((first.totalPages || 1) - 1, this.SUBMISSIONS_MAX_EXTRA_PAGES);
          if (extraPages <= 0) return of([first]);
          return forkJoin([of(first), ...Array.from({ length: extraPages }, (_, i) => fetchPage(i + 1))]);
        }),
        takeUntil(this.destroy$)
      )
      .subscribe({
        next: (pages) => {
          if (clientId !== this.clientId) return;
          this.allSubmissions = pages.flatMap(res => res.content || []);
          this.refreshSubmissionForms();
          // An older server sends no names: they fill in afterwards.
          void this.attachFormNames(this.allSubmissions).then(() => this.refreshSubmissionForms());
          this.loadingSubmissions = false;
          this.submissionsLoaded = true;
          this.openLinkedCheckin();
          this.chooseDefaultCheckin();
        },
        error: () => {
          if (clientId !== this.clientId) return;
          this.submissionsError = true;
          this.loadingSubmissions = false;
          this.submissionsLoaded = true;
          this.openLinkedCheckin();
          this.chooseDefaultCheckin();
        },
      });
  }

  /** « Réessayer » of the Check-ins tab: only the list(s) that could not be read are asked again. */
  retryCheckins(): void {
    if (this.submissionsError) {
      this.submissionsLoaded = false;
      this.loadSubmissionsPage();
    }
    if (this.assignedError) {
      this.assignedLoaded = false;
      this.loadAssignedPage();
    }
  }

  openNutritionActivity(activity: NutritionActivity): void {
    this.selectedNutritionActivity = activity;
    this.syncActivityScrollLock();
  }

  closeNutritionActivity(): void {
    this.selectedNutritionActivity = null;
    this.syncActivityScrollLock();
  }

  openAllNutritionActivity(filter: 'ALL' | NutritionActivityStatus = 'ALL'): void {
    this.nutritionActivityFilter = filter;
    this.nutritionActivityVisibleCount = 10;
    this.showAllNutritionActivity = true;
    this.syncActivityScrollLock();
  }

  closeAllNutritionActivity(): void {
    this.showAllNutritionActivity = false;
    this.syncActivityScrollLock();
  }

  setNutritionActivityFilter(filter: 'ALL' | NutritionActivityStatus): void {
    this.nutritionActivityFilter = filter;
    this.nutritionActivityVisibleCount = 10;
  }

  viewMoreNutritionActivities(): void {
    this.nutritionActivityVisibleCount += 10;
  }

  nutritionDayStatusLabel(activity: NutritionActivity): string {
    return nutritionDayStatusLabel(this.translate, activity);
  }

  nutritionFilterLabel(filter: 'ALL' | NutritionActivityStatus): string {
    return this.translate.instant(filter === 'IN_PROGRESS' ? 'NUTRITION_FILTER_IN_PROGRESS' : `NUTRITION_ACTIVITY_STATUS_${filter}`);
  }

  nutritionActivityAction(status: NutritionActivityStatus): string {
    if (status === 'COMPLETED') return this.translate.instant('VIEW_REPORT');
    if (status === 'NOT_LOGGED') return this.translate.instant('VIEW_NUTRITION_DAY');
    return this.translate.instant('REVIEW_LOG');
  }

  nutritionActivityDescription(activity: NutritionActivity): string {
    if (activity.status === 'COMPLETED') return this.translate.instant('ALL_MEALS_LOGGED');
    if (activity.status === 'IN_PROGRESS') return this.translate.instant(activity.loggedMeals ? 'SOME_MEALS_LOGGED' : 'DAY_IN_PROGRESS');
    if (activity.status === 'OFF_PLAN') return this.translate.instant('LOGGED_AS_OFF_PLAN');
    return this.translate.instant('NO_MEALS_REPORTED');
  }

  openAllWorkoutActivity(filter: WorkoutActivityFilter = 'ALL'): void {
    this.workoutActivityFilter = filter;
    this.workoutActivityVisibleCount = 10;
    this.showAllWorkoutActivity = true;
    this.syncActivityScrollLock();
  }

  closeAllWorkoutActivity(): void {
    this.showAllWorkoutActivity = false;
    this.selectedWorkoutActivity = null;
    this.syncActivityScrollLock();
  }

  setWorkoutActivityFilter(filter: WorkoutActivityFilter): void {
    this.workoutActivityFilter = filter;
    this.workoutActivityVisibleCount = 10;
  }

  viewMoreWorkoutActivities(): void {
    this.workoutActivityVisibleCount += 10;
  }

  openWorkoutActivity(activity: WorkoutActivity): void {
    this.selectedWorkoutActivity = activity;
    this.syncActivityScrollLock();
  }

  closeWorkoutActivity(): void {
    this.selectedWorkoutActivity = null;
    this.syncActivityScrollLock();
  }

  /** Escape closes the activity window on top (detail, then report, then the lists). */
  @HostListener('document:keydown.escape')
  onActivityEscape(): void {
    if (this.selectedWorkoutActivity) this.closeWorkoutActivity();
    else if (this.selectedNutritionActivity) this.closeNutritionActivity();
    else if (this.showAllWorkoutActivity) this.closeAllWorkoutActivity();
    else if (this.showAllNutritionActivity) this.closeAllNutritionActivity();
  }

  /** While an activity window is open, the profile behind does not scroll (wheel or finger on the backdrop). */
  private syncActivityScrollLock(): void {
    const open = !!(this.selectedWorkoutActivity || this.selectedNutritionActivity
      || this.showAllWorkoutActivity || this.showAllNutritionActivity);
    document.body.style.overflow = open ? 'hidden' : '';
  }

  ngOnDestroy(): void {
    document.body.style.overflow = '';
    clearTimeout(this.checkinsPrefetch);
    // Stops what still runs for this page (photos of the client panel, a check-in opened from a link, lists).
    this.destroy$.next();
    this.destroy$.complete();
  }

  workoutActivityAction(activity: WorkoutActivity): string {
    if (activity.status === 'COMPLETED' || activity.status === 'COMPLETED_AFTER_WORKOUT') {
      return this.translate.instant('VIEW_RESULTS');
    }
    if (activity.status === 'IN_PROGRESS') return this.translate.instant('VIEW_PROGRESS');
    if (activity.status === 'MISSED') return this.translate.instant('VIEW_DETAILS');
    // OVERDUE: the client did not log it; the coach cannot « resolve » it, only look and write to them.
    return this.translate.instant('VIEW_WORKOUT');
  }

  workoutActivityStatusLabel(activity: Pick<WorkoutActivity, 'status'>): string {
    return workoutActivityStatusLabel(this.translate, activity);
  }

  workoutActivityMode(activity: WorkoutActivity): string {
    return workoutActivityMode(this.translate, activity);
  }

  workoutActivityDuration(activity: WorkoutActivity): string {
    return workoutActivityDuration(this.translate, activity);
  }

  /**
   * A notification link (?assignmentId=): the list opens on that check-in once both lists are read; one that is in
   * neither (canceled, another page) is read alone.
   */
  private openLinkedCheckin(): void {
    const id = this.notificationAssignmentId;
    if (!id || !this.submissionsLoaded || !this.assignedLoaded) return;
    this.notificationAssignmentId = null;
    this.router.navigate([], { relativeTo: this.route, queryParams: { assignmentId: null }, queryParamsHandling: 'merge', replaceUrl: true });
    const known = this.allSubmissions.find(a => a.id === id) ?? this.assignedAssignments.find(a => a.id === id);
    if (known) {
      this.showCheckin(known);
      return;
    }
    this.assignmentsApi.getById(id).pipe(takeUntil(this.destroy$)).subscribe({
      next: assignment => {
        if (assignment.assigneeId !== this.clientId || assignment.status === 'CANCELED') return;
        this.showCheckin(assignment);
      },
      error: err => console.error('Failed to open notification check-in:', err),
    });
  }

  /**
   * « En attente » (2026-11-23): every check-in sent and not answered yet, in one go (a client has a few), sorted in
   * three groups: late (1 to 7 days), due (today or later, or no date) and missed (late by more than 7 days, the same
   * limit as the coach's check-in inbox), the missed ones folded. The page argument is kept for the old callers.
   */
  loadAssignedPage(_page?: number): void {
    if (!this.clientId) return;

    this.loadingAssigned = true;
    this.assignedError = false;
    const clientId = this.clientId;
    const fetchPage = (index: number) => this.assignmentsApi.pageOwnerAssignmentsByAssigneeIdStatuses(
      index,
      this.SUBMISSIONS_FETCH_SIZE,
      'dueAt',
      'ASC',
      clientId,
      ['ASSIGNED', 'OPENED'],
      undefined,
      true, // shown in place by the section loader
      true // rows only: no questions, form name included
    );

    fetchPage(0).pipe(
      switchMap(first => {
        const extraPages = Math.min((first.totalPages || 1) - 1, this.SUBMISSIONS_MAX_EXTRA_PAGES);
        if (extraPages <= 0) return of([first]);
        return forkJoin([of(first), ...Array.from({ length: extraPages }, (_, i) => fetchPage(i + 1))]);
      }),
      takeUntil(this.destroy$)
    ).subscribe({
      next: (pages) => {
        if (clientId !== this.clientId) return;
        const rows = pages.flatMap(res => res.content || []);
        this.assignedAssignments = rows;
        this.refreshSubmissionForms();
        void this.attachFormNames(rows).then(() => this.refreshSubmissionForms());
        this.groupAssigned();
        this.loadingAssigned = false;
        this.assignedLoaded = true;
        this.openLinkedCheckin();
        this.chooseDefaultCheckin();
      },
      error: () => {
        if (clientId !== this.clientId) return;
        this.assignedError = true;
        this.loadingAssigned = false;
        this.assignedLoaded = true;
        this.openLinkedCheckin();
        this.chooseDefaultCheckin();
      },
    });
  }

  /** Days between the due day and today (local days): 1 = due yesterday, 0 = due today, −1 = due tomorrow. */
  private daysPastDue(a: FormAssignment, now = new Date()): number | null {
    const due = a.dueAt ? new Date(a.dueAt) : null;
    if (!due || Number.isNaN(due.getTime())) return null;
    const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    return Math.round((dayStart(now) - dayStart(due)) / 86_400_000);
  }

  /** Late (1 to 7 days), due (today or later, or no date) or missed (more than 7 days late). */
  assignedGroupOf(a: FormAssignment): 'late' | 'due' | 'missed' {
    const days = this.daysPastDue(a);
    if (days === null || days <= 0) return 'due';
    return days > this.MISSED_AFTER_DAYS ? 'missed' : 'late';
  }

  private groupAssigned(): void {
    const time = (a: FormAssignment) => (a.dueAt ? new Date(a.dueAt).getTime() : Number.MAX_SAFE_INTEGER);
    const rows = this.assignedAssignments;
    // Most late first; soonest first; the most recent missed first.
    this.assignedLate = rows.filter(a => this.assignedGroupOf(a) === 'late').sort((a, b) => time(a) - time(b));
    this.assignedDue = rows.filter(a => this.assignedGroupOf(a) === 'due').sort((a, b) => time(a) - time(b));
    this.assignedMissed = rows.filter(a => this.assignedGroupOf(a) === 'missed').sort((a, b) => time(b) - time(a));
  }

  private shortDate(value?: string | null): string {
    const date = value ? new Date(value) : null;
    if (!date || Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString(intlLocale(this.currentLang, 'en-GB'), { day: 'numeric', month: 'short' });
  }

  /** True when the coach already pressed « Relancer » today (one reminder a day). */
  nudgedToday(a: FormAssignment): boolean {
    if (!a.nudgedAt) return false;
    const nudged = new Date(a.nudgedAt);
    const now = new Date();
    return nudged.getFullYear() === now.getFullYear() && nudged.getMonth() === now.getMonth()
      && nudged.getDate() === now.getDate();
  }

  /** « Envoyé le 25 nov. · 3 jours de retard »: the due date is in the tile, never written twice. */
  assignedSubtitle(a: FormAssignment): string {
    const t = (key: string, params?: object) => this.translate.instant('PROFILE_CHECKINS.' + key, params);
    const parts: string[] = [];
    // The tile shows the due date (or the send date when there is none): the send date only when it is another day.
    const sent = this.shortDate(a.assignedAt);
    if (sent && a.dueAt && sent !== this.shortDate(a.dueAt)) parts.push(t('SENT_ON', { date: sent }));
    const days = this.daysPastDue(a);
    const group = this.assignedGroupOf(a);
    if (group === 'missed') parts.push(t('MISSED'));
    else if (group === 'late') parts.push(days === 1 ? t('LATE_ONE') : t('LATE_MANY', { count: days }));
    else if (days === null) parts.push(t('NO_DUE'));
    else if (days === 0) parts.push(t('DUE_TODAY'));
    else if (days === -1) parts.push(t('DUE_TOMORROW'));
    else parts.push(t('DUE_IN', { count: -days }));
    if (this.nudgedToday(a)) parts.push(t('NUDGED_TODAY'));
    return parts.join(' · ');
  }

  assignedStatus(a: FormAssignment): string {
    const group = this.assignedGroupOf(a);
    const key = group === 'late' ? 'PROFILE_CHECKINS.CHIP_LATE'
      : group === 'missed' ? 'PROFILE_CHECKINS.CHIP_MISSED'
      : a.status === 'OPENED' ? 'PROFILE_CHECKINS.CHIP_OPENED' : 'PROFILE_CHECKINS.CHIP_SENT';
    return this.translate.instant(key);
  }

  /** « Relancer »: one notification to the client about this check-in (the server allows one a day). */
  nudgeAssignment(a: FormAssignment, event: Event): void {
    event.stopPropagation();
    if (this.nudgingId || this.nudgedToday(a)) return;
    this.nudgingId = a.id;
    this.assignmentsApi.nudge(a.id)
      .pipe(finalize(() => (this.nudgingId = null)), takeUntil(this.destroy$))
      .subscribe({
        next: (updated) => {
          a.nudgedAt = updated?.nudgedAt ?? new Date().toISOString();
          this.showCheckinNotice('PROFILE_CHECKINS.NUDGE_SENT');
        },
        error: (err) => {
          if (err?.status === 409) {
            a.nudgedAt = new Date().toISOString();
            this.showCheckinNotice('PROFILE_CHECKINS.NUDGE_ALREADY', true);
          } else {
            this.showCheckinNotice(err?.status === 503 ? 'PROFILE_CHECKINS.NUDGE_UNAVAILABLE' : 'PROFILE_CHECKINS.ACTION_FAILED', true);
          }
        },
      });
  }

  // ── On the chosen check-in (2026-12-08): change its date, ask for a correction, put it back to review ──

  /** The small form open under the chosen check-in's title. */
  checkinEdit: 'date' | 'correction' | null = null;
  checkinEditDate = '';
  checkinEditNote = '';
  checkinEditBusy = false;

  /** Today as the date field reads it (« 2026-12-08 », local day): the earliest new date. */
  get todayInput(): string {
    return this.dateInput(new Date());
  }

  private dateInput(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  /** « Changer la date »: opens on its current day, or in two days for one late or without date. */
  openDateEdit(a: FormAssignment): void {
    const due = a.dueAt ? new Date(a.dueAt) : null;
    const soon = new Date();
    soon.setDate(soon.getDate() + 2);
    const start = due && !Number.isNaN(due.getTime()) && this.dateInput(due) >= this.todayInput ? due : soon;
    this.checkinEditDate = this.dateInput(start);
    this.checkinEdit = 'date';
  }

  openCorrectionEdit(): void {
    this.checkinEditNote = '';
    this.checkinEdit = 'correction';
  }

  closeCheckinEdit(): void {
    if (this.checkinEditBusy) return;
    this.checkinEdit = null;
  }

  saveDueDate(a: FormAssignment): void {
    const day = this.checkinEditDate;
    if (this.checkinEditBusy || !day || day < this.todayInput) return;
    this.checkinEditBusy = true;
    this.assignmentsApi.changeDueDate(a.id, day)
      .pipe(finalize(() => (this.checkinEditBusy = false)), takeUntil(this.destroy$))
      .subscribe({
        next: (updated) => {
          this.assignedAssignments = this.assignedAssignments.map(x => x.id === a.id
            ? { ...x, dueAt: updated?.dueAt ?? x.dueAt }
            : x);
          this.groupAssigned();
          this.checkinEdit = null;
          this.showCheckinNotice('PROFILE_CHECKINS.DATE_SAVED');
        },
        error: (err) => this.showCheckinNotice(err?.status === 409 ? 'PROFILE_CHECKINS.DATE_REFUSED' : 'PROFILE_CHECKINS.ACTION_FAILED', true),
      });
  }

  /** The answered check-in goes back to the client: it leaves « received » for « waiting », still chosen. */
  sendCorrectionRequest(a: FormAssignment): void {
    if (this.checkinEditBusy) return;
    this.checkinEditBusy = true;
    const note = this.checkinEditNote.trim() || null;
    this.assignmentsApi.requestCorrection(a.id, note)
      .pipe(finalize(() => (this.checkinEditBusy = false)), takeUntil(this.destroy$))
      .subscribe({
        next: (updated) => {
          const back: FormAssignment = { ...a, ...updated, formName: updated?.formName || a.formName };
          this.allSubmissions = this.allSubmissions.filter(x => x.id !== a.id);
          this.assignedAssignments = [...this.assignedAssignments.filter(x => x.id !== a.id), back];
          this.groupAssigned();
          this.refreshSubmissionForms();
          if (this.linkedCheckin?.id === a.id) this.linkedCheckin = back;
          this.checkinEdit = null;
          this.showCheckinNotice('PROFILE_CHECKINS.CORRECTION_SENT');
        },
        error: (err) => {
          this.showCheckinNotice('PROFILE_CHECKINS.ACTION_FAILED', true);
          if (err?.status === 409) this.loadClientAssignments();
        },
      });
  }

  /** « Remettre à relire »: one click, as easily undone (« Marquer comme traité »). */
  unreviewCheckin(a: FormAssignment): void {
    if (this.checkinEditBusy) return;
    this.checkinEditBusy = true;
    this.assignmentsApi.unreview(a.id)
      .pipe(finalize(() => (this.checkinEditBusy = false)), takeUntil(this.destroy$))
      .subscribe({
        next: () => {
          const back = (x: FormAssignment): FormAssignment => ({ ...x, status: 'SUBMITTED', reviewedAt: null });
          this.allSubmissions = this.allSubmissions.map(x => x.id === a.id ? back(x) : x);
          if (this.linkedCheckin?.id === a.id) this.linkedCheckin = back(this.linkedCheckin);
          this.showCheckinNotice('PROFILE_CHECKINS.UNREVIEWED');
        },
        error: () => this.showCheckinNotice('PROFILE_CHECKINS.ACTION_FAILED', true),
      });
  }

  /** Above a check-in sent back to correct, or corrected: « Correction demandée le 8 déc. ». */
  correctionLine(a: FormAssignment): string {
    const waiting = a.status === 'ASSIGNED' || a.status === 'OPENED';
    if (waiting && a.correctionRequestedAt) {
      return this.translate.instant('PROFILE_CHECKINS.CORRECTION_ASKED', { date: this.shortDate(a.correctionRequestedAt) });
    }
    if (!waiting && a.correctedAt) {
      return this.translate.instant('PROFILE_CHECKINS.CORRECTED_ON', { date: this.shortDate(a.correctedAt) });
    }
    return '';
  }

  /** G5 2026-12-25: a check-in holding the client's answers (sent back for a correction) is never withdrawn. */
  hasAnswers(a: FormAssignment | null | undefined): boolean {
    return checkinHasAnswers(a);
  }

  isCorrectionPending(a: FormAssignment | null | undefined): boolean {
    return correctionPending(a);
  }

  /** « Tout retirer »: the missed check-ins without answers only. */
  get withdrawableMissed(): FormAssignment[] {
    return this.assignedMissed.filter(a => !checkinHasAnswers(a));
  }

  /**
   * « Annuler la demande de correction » (G5 2026-12-25): the check-in is answered again (or reviewed), still chosen.
   * It leaves « waiting » for « received », the reverse of the request.
   */
  onCorrectionCanceled(updated: FormAssignment): void {
    const back: FormAssignment = { ...updated, correctionRequestedAt: null, correctionNote: null, correctedAt: null };
    this.assignedAssignments = this.assignedAssignments.filter(x => x.id !== back.id);
    this.allSubmissions = [back, ...this.allSubmissions.filter(x => x.id !== back.id)];
    this.groupAssigned();
    this.refreshSubmissionForms();
    if (this.linkedCheckin?.id === back.id) this.linkedCheckin = back;
    this.checkinEdit = null;
    this.showCheckinNotice('PROFILE_CHECKINS.CORRECTION_CANCELED');
  }

  /** Asks before withdrawing one check-in (« Retirer ») or every missed one (« Tout retirer »). */
  askWithdraw(target: FormAssignment | 'missed', event: Event): void {
    event.stopPropagation();
    this.withdrawTarget = target;
  }

  closeWithdraw(): void {
    if (this.withdrawing) return;
    this.withdrawTarget = null;
  }

  /** In the withdraw window: which check-in goes, « « Bilan hebdo », envoyé le 8 déc. » (withdrawn from its row). */
  get withdrawLine(): string {
    const target = this.withdrawTarget;
    if (!target || target === 'missed') return '';
    const title = target.formName || this.translate.instant('PROFILE_CHECKINS.UNNAMED_FORM');
    const sent = this.shortDate(target.assignedAt);
    return sent ? this.translate.instant('PROFILE_CHECKINS.WITHDRAW_WHAT', { title, date: sent }) : title;
  }

  confirmWithdraw(): void {
    const target = this.withdrawTarget;
    if (!target || this.withdrawing) return;
    this.withdrawing = true;
    const missed = target === 'missed' ? this.withdrawableMissed.map(a => a.id) : [];
    const req$: Observable<unknown> = target === 'missed'
      ? this.assignmentsApi.bulkCancel(missed)
      : this.assignmentsApi.cancel(target.id);
    req$.pipe(finalize(() => (this.withdrawing = false)), takeUntil(this.destroy$)).subscribe({
      next: (result) => {
        this.withdrawTarget = null;
        // G5: the server keeps a check-in holding answers, and says how many.
        const kept = (result as CheckinBulkResult | null)?.kept ?? [];
        if (kept.length) {
          this.toastService.error(this.translate.instant('PROFILE_CHECKINS.WITHDRAW_KEPT', { count: kept.length }));
        } else {
          this.showCheckinNotice('PROFILE_CHECKINS.WITHDRAWN');
        }
        const gone = (target === 'missed' ? missed : [target.id]).filter(id => !kept.includes(id));
        if (this.selectedCheckinKey && gone.includes(this.selectedCheckinKey)) {
          this.selectedCheckinKey = null;
          this.checkinDetailOpen = false;
        }
        this.loadAssignedPage();
      },
      error: (err) => {
        this.withdrawTarget = null;
        // G5: « Ce check-in contient déjà des réponses du client : il ne peut pas être retiré. »
        if (err?.error?.code === CHECKIN_HAS_ANSWERS && err?.error?.message) this.toastService.error(err.error.message);
        else this.showCheckinNotice('PROFILE_CHECKINS.ACTION_FAILED', true);
        this.loadAssignedPage();
      },
    });
  }

  private showCheckinNotice(key: string, error = false): void {
    const text = this.translate.instant(key);
    if (error) this.toastService.error(text);
    else this.toastService.success(text);
  }

  /**
   * Sent by mistake (2026-12-08): right after a check-in goes out now, « Annuler l'envoi » withdraws it in one click.
   * The client already got the notification, but the check-in leaves their app. A send planned for later has nothing
   * to withdraw yet: it is removed from its line above the list (« Voir »).
   */
  private offerUndoSend(created: FormAssignment[] | null | undefined, formTitle: string): void {
    const ids = (created ?? []).map(a => a?.id).filter((id): id is string => !!id);
    if (!ids.length) return;
    const clientId = this.clientId;
    this.toastService.show({
      type: 'success',
      title: this.translate.instant('PROFILE_CHECKINS.SENT_NOW', { title: formTitle }),
      hint: this.translate.instant('PROFILE_CHECKINS.UNDO_SEND_HINT'),
      actions: [{
        label: this.translate.instant('PROFILE_CHECKINS.UNDO_SEND'),
        icon: 'fa-undo',
        run: () => this.undoSend(ids, clientId),
      }],
      duration: 15000,
    });
  }

  /** Withdraws the check-ins just sent; works even after leaving the profile (a single request). */
  private undoSend(ids: string[], clientId: string): void {
    const req$: Observable<unknown> = ids.length === 1
      ? this.assignmentsApi.cancel(ids[0])
      : this.assignmentsApi.bulkCancel(ids);
    req$.subscribe({
      next: () => {
        this.showCheckinNotice('PROFILE_CHECKINS.SEND_UNDONE');
        if (clientId !== this.clientId) return;
        if (this.selectedCheckinKey && ids.includes(this.selectedCheckinKey)) {
          this.selectedCheckinKey = null;
          this.checkinDetailOpen = false;
        }
        this.loadAssignedPage();
      },
      error: () => this.showCheckinNotice('PROFILE_CHECKINS.ACTION_FAILED', true),
    });
  }

  /**
   * Form names of the rows. The server sends them with the list (one query); the list shows at once. Only a server
   * not updated yet sends none: then the missing forms are asked in the background and the names fill in.
   */
  private async attachFormNames(assignments: FormAssignment[]): Promise<void> {
    assignments.forEach(a => {
      if (a.formName) this.formNames.set(a.formId, a.formName);
    });
    const missingFormIds = Array.from(new Set(assignments.map(a => a.formId)))
      .filter(formId => !this.formNames.has(formId));

    if (missingFormIds.length) {
      await Promise.all(
        missingFormIds.map(formId =>
          this.formsApi.getFormById(formId, true).toPromise().then((f: any) => {
            this.formNames.set(formId, f?.name ?? f?.title ?? formId);
          }).catch(() => {
            // Not remembered: the next list asks for this form again.
          })
        )
      );
    }

    assignments.forEach(a => {
      a.formName = this.formNames.get(a.formId) ?? a.formName ?? '';
    });
  }

  /** Language of the check-in date tiles. */
  get currentLang(): string {
    return this.translate.currentLang;
  }

  /** "Every week · Mon, Wed at 09:00", "Every month · day 15", "One time"… */
  /** A label put inside a sentence: « Bilan hebdo, chaque lundi à 08:00 » (« every Monday » in English). */
  midSentence(label: string): string {
    if (!label) return label;
    return (this.currentLang || '').startsWith('fr') ? label.toLocaleLowerCase('fr') : label[0].toLocaleLowerCase() + label.slice(1);
  }

  /** The send « Modifier » is open for (2026-12-22). */
  editPlanned: ClientScheduleItemDto | null = null;

  /** « Julie » for « Julie Martin ». */
  get clientFirstName(): string {
    return (this.fullName || '').trim().split(/\s+/)[0] || '';
  }

  /** « Chaque lundi à 8 h », « Une seule fois, le mardi 23 décembre à 8 h ». */
  planLine(item: ClientScheduleItemDto): string {
    return whenLine(this.translate, item.schedule, item.dueAt, this.isRepeating(item), this.currentLang,
      item.timeZone, this.clientFirstName);
  }

  scheduleFrequencyLabel(item: ClientScheduleItemDto): string {
    return scheduleRhythm(this.translate, item);
  }

  /** "09:00:00" → "09:00". */
  shortTime(value?: string | null): string {
    return value ? String(value).slice(0, 5) : '';
  }

  isFileNutritionPlan(plan: any): boolean {
    return isFilePlan(plan);
  }

  openDirectWorkoutSelection(): void {
    if (!this.canCoach()) return;
    this.assignType = 'WORKOUT';
    this.showAssignSelectModal = false;
    this.showProgramSelectionModal = true;
  }

  /** {@code files}: « Voir comme mon client » on a file (audit PDF/Excel 2026-11-23, lot 3), the client's « Fichiers » tab. */
  openClientPreview(section: 'workouts' | 'nutrition' = 'workouts', files = false): void {
    this.clientPreviewFiles = files;
    // The phone first: most clients use the app (2026-12-20); « Ordinateur » stays one click away.
    this.clientPreviewDevice = 'mobile';
    // A part closed to the assistant opens the first one he may see (Équipe 2026-12-29).
    this.clientPreviewSection = this.previewSectionOpen(section) ? section : this.clientPreviewMenu[0]?.key ?? 'settings';
    this.clientPreviewSidebarOpen = false;
    this.clientPreviewOpen = true;
    this.previewLogoFailed = false;
    document.body.classList.add('client-preview-open');
    this.clientTheme.refresh(); // the colors published since the last opening, without reloading the page
  }

  closeClientPreview(): void {
    this.clientPreviewOpen = false;
    this.clientPreviewSidebarOpen = false;
    document.body.classList.remove('client-preview-open');
  }

  setClientPreviewDevice(device: 'desktop' | 'mobile'): void {
    this.clientPreviewDevice = device;
    this.clientPreviewSidebarOpen = device === 'desktop';
  }

  setClientPreviewSection(section: ClientPreviewSection): void {
    if (!this.previewSectionOpen(section)) return;
    this.clientPreviewSection = section;
    // As in the client app: the menu stays on a computer, the drawer closes on a phone.
    if (this.clientPreviewDevice === 'mobile') this.clientPreviewSidebarOpen = false;
  }

  /** {@code start}: a start to propose (the first day of a gap, from the « Programmes » tab). */
  openAssignProgramModal(type: 'WORKOUT' | 'NUTRITION', start?: string | null): void {
    if (!this.canCoach()) return;
    this.assignPresetStart = start || null;
    this.assignType = type;
    // The list opens directly, « + Créer un nouveau programme » on top (2026-12-09): no « existing or new » step.
    this.onExistingFromAssignModal();
  }

  /** « + Créer un nouveau … » on top of a list: the list closes, the creation of the same kind opens. */
  createFromAssignList(): void {
    this.showProgramSelectionModal = false;
    this.showNutritionSelectionModal = false;
    this.showFormSelectionModal = false;
    this.onCreateFromAssignModal();
  }

  onExistingFromAssignModal() {
    this.showAssignSelectModal = false;

    if (this.assignType === 'WORKOUT') {
      this.showProgramSelectionModal = true;
      return;
    }

    if (this.assignType === 'NUTRITION') {
      this.nutritionSelectionMode = 'ALL';
      this.showNutritionSelectionModal = true;
      return;
    }

    this.showFormSelectionModal = true;
  }


  closeNutritionExistingTypeModal(): void {
    this.showNutritionExistingTypeModal = false;
  }


  createNormalNutritionFromProfile(): void {
    this.showNutritionExistingTypeModal = false;
    this.selectedClientNutritionPlanType = null;
    this.showChooseModal = true;
  }

  importFileNutritionFromProfile(): void {
    if (this.nutritionFileEnabled === false) {
      return;
    }

    this.showChooseModal = false;

    this.showNutritionExistingTypeModal = false;
    this.openImportNutritionFileFromProfile();
  }

  openImportNutritionFileFromProfile(): void {
    if (!this.canCoach()) return;
    this.showNutritionFileImportModal = true;
    this.profileImportNutritionFile = null;
    this.profileImportNutritionName = '';
    this.profileImportNutritionDetails = '';
    // 4 weeks from today by default (audit PDF/Excel 2026-11-23, lot 3): the coach changes them if needed.
    this.profileImportNutritionStartDate = todayIso();
    this.profileImportNutritionEndDate = addDaysIso(this.profileImportNutritionStartDate, 27);
    this.profileImportNutritionError = '';
    this.profileImportNutritionSaving = false;
  }

  openExistingNutritionPrograms(mode: 'APP' | 'FILES'): void {
    if (!this.canCoach()) return;
    if (this.nutritionFileEnabled === false && mode === 'FILES') {
      return;
    }

    this.nutritionSelectionMode = mode;
    this.showNutritionExistingTypeModal = false;
    this.showNutritionSelectionModal = true;
  }

  onCreateFromAssignModal() {
    this.showAssignSelectModal = false;

    if (this.assignType === 'CHECKIN') {
      this.router.navigate(['/forms/create-form'], {
        queryParams: {
          returnTo: 'client-profile',
          clientId: this.clientId,
          openAssign: 1,
        },
      });
      return;
    }

    if (this.assignType === 'WORKOUT') {
      if (!this.workoutFileEnabled) {
        this.createNormalWorkoutFromProfile();
        return;
      }

      // Create New Program / Build a custom program => open the same type chooser as Workout Library.
      this.showWorkoutTypeModal = true;
      return;
    }

    if (this.assignType === 'NUTRITION') {
      // One window of 4 cards (2026-12-09): the 3 kinds of plan, or « Importer un fichier » when files are on.
      this.createNormalNutritionFromProfile();
      return;
    }
  }


  closeWorkoutTypeModal(): void {
    this.showWorkoutTypeModal = false;
  }

  createNormalWorkoutFromProfile(): void {
    this.showWorkoutTypeModal = false;
    this.openClientWorkoutCreateModal();
  }

  openClientNutritionCreateModal(): void {
    if (!this.canCoach()) return;
    this.clientNutritionProgramName = '';
    // Réglages › Préférences › « Durée d'un nouveau programme » (2026-12-09; 4 weeks unless chosen), as in the library.
    this.clientNutritionDurationWeeks = this.coachSettingsService.getProgramWeeks();
    this.clientNutritionStartDate = this.assignPresetStart || ''; // else the schedule picks today or the continuity (A2)
    this.resetScheduleState();
    this.showClientNutritionCreateModal = true;
  }

  onClientNutritionPlanTypeSelected(type: NutritionPlanChoice): void {
    this.selectedClientNutritionPlanType = type;
    this.showChooseModal = false;
    this.openClientNutritionCreateModal();
  }

  closeClientNutritionCreateModal(): void {
    this.showClientNutritionCreateModal = false;
    this.resetScheduleState();
    this.selectedClientNutritionPlanType = null;
  }

  get clientNutritionDurationDays(): number {
    return this.clientNutritionDurationWeeks * 7;
  }

  get clientNutritionEndDate(): string {
    return this.addDays(this.clientNutritionStartDate, this.clientNutritionDurationDays - 1);
  }

  get canCreateClientNutritionProgram(): boolean {
    return !!this.clientNutritionProgramName.trim()
      && !!this.clientNutritionStartDate
      && !this.scheduleChecking;
  }

  get profileNutritionReturnUrl(): string {
    return `${this.router.url.split('?')[0]}?tab=nutrition`;
  }

  createClientNutritionProgram(): void {
    const name = this.clientNutritionProgramName.trim();
    if (!name || !this.canCreateClientNutritionProgram || !this.selectedClientNutritionPlanType) return;

    // The server applies the rule when the program is saved (backlog-programmes.md A8); the coach sees it first.
    if (this.askScheduleConfirm('NUTRITION_CREATE', name, this.clientNutritionStartDate)) return;
    const resolvedStartDate = this.clientNutritionStartDate;

    this.showClientNutritionCreateModal = false;
    this.resetScheduleState();

    const queryParams = {
      name,
      durationWeeks: this.clientNutritionDurationWeeks,
      startDate: resolvedStartDate,
      endDate: this.clientNutritionEndDate,
      returnUrl: this.profileNutritionReturnUrl,
      assignAfterCreate: true,
    };

    if (this.selectedClientNutritionPlanType === 'full') {
      this.router.navigate([`/clients/create-full-plan/${this.clientId}`], { queryParams });
      return;
    }

    if (this.selectedClientNutritionPlanType === 'macro-total') {
      this.router.navigate([`/clients/create-macro-plan-total-day/${this.clientId}`], {
        queryParams: { ...queryParams, type: 'total' },
      });
      return;
    }

    this.router.navigate([`/clients/create-macro-plan/${this.clientId}`], {
      queryParams: { ...queryParams, type: 'each' },
    });
  }

  isFileWorkoutPlan(plan: any): boolean {
    const mode = String(plan?.workoutPlanMode || '').toUpperCase();
    const type = String(plan?.resourceType || '').toUpperCase();

    return (
      mode === 'FILE' ||
      type === 'PDF' ||
      type === 'EXCEL' ||
      type === 'XLS' ||
      type === 'XLSX' ||
      !!plan?.fileName ||
      !!plan?.originalFileName ||
      !!plan?.fileUrl
    );
  }

  openClientWorkoutCreateModal(): void {
    if (!this.canCoach()) return;
    this.clientWorkoutProgramName = '';
    // Réglages › Préférences › « Durée d'un nouveau programme » (2026-12-09; 4 weeks unless chosen), as in the library.
    this.clientWorkoutDurationWeeks = this.coachSettingsService.getProgramWeeks();
    this.clientWorkoutStartDate = this.assignPresetStart || ''; // else the schedule picks today or the continuity (A2)
    this.aiForExample = false;
    this.resetScheduleState();
    this.showClientWorkoutCreateModal = true;
  }

  get aiLanguage(): 'fr' | 'en' | 'ar' {
    const lang = (this.translate.currentLang || 'fr').slice(0, 2);
    return lang === 'en' || lang === 'ar' ? lang : 'fr';
  }

  /** IA-33: from the creation window: same start date, questions prefilled from the client's profile. */
  openClientWorkoutAi(): void {
    this.aiWorkoutStartDate = this.clientWorkoutStartDate;
    const exampleClient = this.aiForExample;
    this.closeClientWorkoutCreateModal();
    // Fiche client lot B (2026-12-29): the client's injuries and limits go with the request (the AI avoids them).
    const injuryOther = this.limitsText ? this.limitsText.slice(0, 300) : undefined;
    this.workoutAi?.open({ ...workoutPrefillFromClient(this.client), ...(injuryOther ? { injuryOther } : {}), exampleClient });
  }
  private aiWorkoutStartDate = '';
  /** IA-51: opened from the "First steps" guide for the example client (its first AI program is free). */
  aiForExample = false;

  /** The editor opens with the draft for this client (nothing saved until the coach saves it). */
  openClientWorkoutAiDraft(draft: WorkoutAiDraft): void {
    void this.router.navigate(['/clients/create-workout', this.clientId], {
      queryParams: { startDate: this.aiWorkoutStartDate || this.clientWorkoutStartDate, durationWeeks: workoutDraftWeeks(draft),
        returnUrl: this.router.url.split('?')[0] + '?tab=workouts' },
      state: { aiDraft: draft },
    });
  }

  closeClientWorkoutCreateModal(): void {
    this.showClientWorkoutCreateModal = false;
    this.resetScheduleState();
  }

  get clientWorkoutDurationDays(): number {
    return this.clientWorkoutDurationWeeks * 7;
  }

  get clientWorkoutEndDate(): string {
    return this.addDays(this.clientWorkoutStartDate, this.clientWorkoutDurationDays - 1);
  }

  get canCreateClientWorkoutProgram(): boolean {
    return !!this.clientWorkoutProgramName.trim()
      && !!this.clientWorkoutStartDate && !this.clientWorkoutSaving && !this.scheduleChecking;
  }

  clientWorkoutSaving = false;
  createClientWorkoutProgram(): void {
    const name = this.clientWorkoutProgramName.trim();
    if (!name || !this.canCreateClientWorkoutProgram || this.clientWorkoutSaving) return;
    if (this.askScheduleConfirm('WORKOUT_CREATE', name, this.clientWorkoutStartDate)) return;
    this.clientWorkoutSaving = true;
    const startDate = this.clientWorkoutStartDate;
    const workoutDays = Array.from({length: this.clientWorkoutDurationDays}, (_, index) => ({
      title: 'Day ' + (index % 7 + 1), dayNumber: index + 1, restDay: false,
      status: 'PENDING', workoutSessions: [], date: this.addDays(startDate, index)
    }));
    this.workoutService.createWorkout({name, details: '', startDate,
      endDate: this.addDays(startDate, this.clientWorkoutDurationDays - 1),
      client: {id: this.clientId}, workoutDays}).subscribe({
      next: created => {
        this.clientWorkoutSaving = false;
        // The server stopped or removed what was on those dates (backlog-programmes.md A8): say so.
        this.programSchedule.announceChanges((created as any)?.scheduleChanges, this.fullName);
        this.closeClientWorkoutCreateModal();
        void this.router.navigate(['/clients/create-workout', this.clientId, 'edit', created.id], {
          queryParams: {returnUrl: this.router.url.split('?')[0] + '?tab=workouts'}
        });
      },
      // A message at the bottom (2026-12-09), not the browser's grey window: the form stays open, filled in.
      error: () => { this.clientWorkoutSaving = false; this.toastService.error(this.translate.instant('WORKOUT_SAVE_ERROR')); }
    });
  }

  importFileWorkoutFromProfile(): void {
    // Do not redirect to Program Library from profile.
    // Open the import modal and save+assign ONLY to this client.
    this.showWorkoutTypeModal = false;
    this.openFileWorkoutImportModal();
  }

  /** The import window of a PDF / Excel program of that kind (from the calendar's « Fichiers » view, S27). */
  openFileImport(kind: 'workout' | 'nutrition'): void {
    if (kind === 'workout') this.openFileWorkoutImportModal();
    else this.openImportNutritionFileFromProfile();
  }

  openFileWorkoutImportModal(): void {
    if (!this.canCoach()) return;
    this.showFileWorkoutImportModal = true;
    this.profileImportWorkoutFile = null;
    this.profileImportWorkoutName = '';
    this.profileImportWorkoutDetails = '';
    // 4 weeks from today by default (audit PDF/Excel 2026-11-23, lot 3): the coach changes them if needed.
    this.profileImportStartDate = todayIso();
    this.profileImportEndDate = addDaysIso(this.profileImportStartDate, 27);
    this.profileImportError = '';
    this.profileImportSaving = false;
  }

  closeFileWorkoutImportModal(): void {
    if (this.profileImportSaving) return;
    this.showFileWorkoutImportModal = false;
    this.showNutritionFileImportModal = false;
    this.profileImportError = '';
  }

  browseProfileWorkoutFile(): void {
    const input = document.getElementById('profileWorkoutFileInput') as HTMLInputElement | null;
    input?.click();
  }

  onProfileWorkoutFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] || null;
    // The same file can be chosen again (after an error, or after « Changer »).
    input.value = '';
    if (file) this.setProfileWorkoutFile(file);
  }

  /** A file chosen or dropped on « Déposez votre fichier ici »: the same checks for both (audit 2026-12-23). */
  setProfileWorkoutFile(file: File): void {
    if (this.profileImportSaving) return;
    const problem = programFileProblem(file);
    if (problem) {
      this.profileImportError = this.translate.instant(problem);
      return;
    }
    // The name follows the new file unless the coach typed one himself.
    this.profileImportWorkoutName = nameAfterFileChange(this.profileImportWorkoutName, this.profileImportWorkoutFile, file);
    this.profileImportWorkoutFile = file;
    this.profileImportError = '';
  }

  clearProfileWorkoutFile(event?: Event): void {
    event?.stopPropagation();
    // The proposed name goes with the file; a name the coach typed stays.
    if ((this.profileImportWorkoutName || '').trim() === programFileBaseName(this.profileImportWorkoutFile)) this.profileImportWorkoutName = '';
    this.profileImportWorkoutFile = null;
    const input = document.getElementById('profileWorkoutFileInput') as HTMLInputElement | null;
    if (input) input.value = '';
  }

  canSaveProfileFileWorkout(): boolean {
    return !!this.profileImportWorkoutFile
      && !!this.profileImportWorkoutName?.trim()
      && !!this.profileImportStartDate
      && !!this.profileImportEndDate
      && this.profileImportEndDate >= this.profileImportStartDate
      && !this.scheduleChecking
      && !this.profileImportSaving;
  }

  saveAndAssignProfileFileWorkout(): void {
    if (!this.canCoach()) return;
    if (!this.canSaveProfileFileWorkout() || !this.profileImportWorkoutFile || !this.clientId) return;
    if (this.askScheduleConfirm('WORKOUT_FILE', this.profileImportWorkoutName.trim(), this.profileImportStartDate)) return;

    this.profileImportSaving = true;
    this.profileImportError = '';
    this.uploadPercent = 0;

    this.workoutService.createAndAssignFileWorkoutOnly(
      this.profileImportWorkoutFile,
      this.profileImportWorkoutName.trim(),
      this.profileImportWorkoutDetails?.trim() || undefined,
      this.clientId,
      this.profileImportStartDate,
      this.profileImportEndDate,
      percent => (this.uploadPercent = percent)
    ).subscribe({
      next: (created: any) => {
        this.profileImportSaving = false;
        this.programSchedule.announceChanges(created?.scheduleChanges, this.fullName);
        this.resetScheduleState();
        this.showFileWorkoutImportModal = false;
    this.showNutritionFileImportModal = false;
        this.closeAssignFlow();
        this.loadDashboardPrograms();
        this.workoutsTab?.getWorkOutPlanByCoachAndClient(this.userid, this.clientId);
      },
      error: (err) => {
        this.profileImportSaving = false;
        this.profileImportError = this.translate.instant(programFileUploadErrorKey(err));
      },
    });
  }



  closeNutritionFileImportModal(): void {
    if (this.profileImportNutritionSaving) return;
    this.showNutritionFileImportModal = false;
    this.profileImportNutritionError = '';
  }

  browseProfileNutritionFile(): void {
    const input = document.getElementById('profileNutritionFileInput') as HTMLInputElement | null;
    input?.click();
  }

  onProfileNutritionFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] || null;
    // The same file can be chosen again (after an error, or after « Changer »).
    input.value = '';
    if (file) this.setProfileNutritionFile(file);
  }

  /** A file chosen or dropped on « Déposez votre fichier ici »: the same checks for both (audit 2026-12-23). */
  setProfileNutritionFile(file: File): void {
    if (this.profileImportNutritionSaving) return;
    const problem = programFileProblem(file);
    if (problem) {
      this.profileImportNutritionError = this.translate.instant(problem);
      return;
    }
    // The name follows the new file unless the coach typed one himself.
    this.profileImportNutritionName = nameAfterFileChange(this.profileImportNutritionName, this.profileImportNutritionFile, file);
    this.profileImportNutritionFile = file;
    this.profileImportNutritionError = '';
  }

  clearProfileNutritionFile(event?: Event): void {
    event?.stopPropagation();
    // The proposed name goes with the file; a name the coach typed stays.
    if ((this.profileImportNutritionName || '').trim() === programFileBaseName(this.profileImportNutritionFile)) this.profileImportNutritionName = '';
    this.profileImportNutritionFile = null;
    const input = document.getElementById('profileNutritionFileInput') as HTMLInputElement | null;
    if (input) input.value = '';
  }

  canSaveProfileFileNutrition(): boolean {
    return !!this.profileImportNutritionFile
      && !!this.profileImportNutritionName?.trim()
      && !!this.profileImportNutritionStartDate
      && !!this.profileImportNutritionEndDate
      && this.profileImportNutritionEndDate >= this.profileImportNutritionStartDate
      && !this.scheduleChecking
      && !this.profileImportNutritionSaving;
  }

  saveAndAssignProfileFileNutrition(): void {
    if (!this.canCoach()) return;
    if (!this.canSaveProfileFileNutrition() || !this.profileImportNutritionFile || !this.client) return;
    if (this.askScheduleConfirm('NUTRITION_FILE', this.profileImportNutritionName.trim(), this.profileImportNutritionStartDate)) return;

    this.profileImportNutritionSaving = true;
    this.profileImportNutritionError = '';
    this.uploadPercent = 0;

    // One request, like the workout file (audit PDF/Excel 2026-11-23): before, the file was saved to the library then
    // assigned, and a refused assignment left « imported, but not assigned ».
    this.nutritionService.createAndAssignFileNutritionPlanOnly(
      this.profileImportNutritionFile,
      this.profileImportNutritionName.trim(),
      this.profileImportNutritionDetails?.trim() || undefined,
      this.clientId,
      this.profileImportNutritionStartDate,
      this.profileImportNutritionEndDate,
      percent => (this.uploadPercent = percent)
    ).subscribe({
      next: (assigned: any) => {
        this.profileImportNutritionSaving = false;
        this.programSchedule.announceChanges(assigned?.scheduleChanges, this.fullName);
        this.resetScheduleState();
        this.showNutritionFileImportModal = false;
        this.closeAssignFlow();
        this.loadDashboardPrograms();
        this.nutritionTab?.getMealPlanByCoachAndClient(this.userid, this.clientId);
      },
      error: (err) => {
        this.profileImportNutritionSaving = false;
        this.profileImportNutritionError = this.translate.instant(programFileUploadErrorKey(err));
      },
    });
  }


  backToAssignModal(): void {
    this.showProgramSelectionModal = false;
    this.showNutritionSelectionModal = false;
    this.showNutritionExistingTypeModal = false;
    this.showNutritionFileImportModal = false;
    this.showFormSelectionModal = false;
    this.showChooseModal = false;
    this.showAssignSelectModal = true;
  }

  closeChooseModal() {
    this.showChooseModal = false;
  }

  /** The assignment window assigned the program itself (backlog-programmes.md A7): the lists are read again. */
  onAssignedFromProfile(kind: 'WORKOUT' | 'NUTRITION'): void {
    this.loadDashboardPrograms();
    if (kind === 'WORKOUT') this.workoutsTab?.getWorkOutPlanByCoachAndClient(this.userid, this.clientId);
    else this.nutritionTab?.getMealPlanByCoachAndClient(this.userid, this.clientId);
  }

  private addDays(value: string, days: number): string {
    const date = new Date(`${value}T00:00:00`);
    date.setDate(date.getDate() + days);
    return this.toDateInputValue(date);
  }

  private toDateInputValue(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  getStars(max: number | undefined): number[] {
    const count = max || 5;
    return Array.from({ length: count }, (_, i) => i + 1);
  }


  private assignPendingCreatedWorkoutIfNeeded(): void {
    if (!this.pendingCreatedWorkoutToAssign || !this.client) return;

    const program = this.pendingCreatedWorkoutToAssign;
    this.pendingCreatedWorkoutToAssign = null;
    // Nothing to give (no exercise): said before asking the server, which refuses it too (PROGRAM_EMPTY).
    if (isEmptyWorkoutProgram(program)) {
      this.toastService.show({ type: 'warning', title: this.translate.instant('ASSIGN_FLOW.PROGRAM_EMPTY'), duration: 10000 });
      return;
    }

    // Today here (not in UTC: the day before between midnight and 1 am in Tunisia).
    const startDate = program.startDate || todayIso();
    const workoutDays = program.workoutDays || [];
    let endDate = program.endDate || startDate;

    if (!program.endDate && workoutDays.length) {
      endDate = addDaysIso(startDate, workoutDays.length - 1);
    }

    const item = {
      ...program,
      startDate,
      endDate,
      client: this.client,
      isWorkoutPlanTemplate: false,
    };

    this.workoutService.assignWorkout(item.id, item).subscribe({
      next: () => {
        // Created from the client profile only to assign it.
        // Remove the source from Workout Library after the assigned copy is saved.
        this.workoutService.deleteWorkout(program.id).subscribe({
          next: () => {
            this.loadDashboardPrograms();
            this.workoutsTab?.getWorkOutPlanByCoachAndClient(this.userid, this.clientId);
          },
          error: () => {
            this.loadDashboardPrograms();
            this.workoutsTab?.getWorkOutPlanByCoachAndClient(this.userid, this.clientId);
          },
        });
      },
      error: (err) => {
        if (isProgramEmptyError(err)) {
          this.toastService.show({ type: 'warning', title: this.translate.instant('ASSIGN_FLOW.PROGRAM_EMPTY'), duration: 10000 });
          return;
        }
        console.error('Failed to assign newly created workout:', err);
        this.toastService.error(this.tr(
          'The program was created but could not be assigned. It stays in « Programs »: assign it again from there.',
          'Le programme a été créé mais n’a pas pu être assigné. Il reste dans « Programmes » : assignez-le de nouveau.',
        ));
      },
    });
  }

  get isAnyOverlayOpen(): boolean {
    return (
      this.showAssignSelectModal ||
      this.showFormSelectionModal ||
      this.showProgramSelectionModal ||
      this.showNutritionSelectionModal ||
      this.showChooseModal ||
      this.showClientNutritionCreateModal ||
      !!this.selectedSchedule
    );
  }

  private closeAllOverlays(): void {
    this.closeScheduleDetail();
    this.showAssignSelectModal = false;
    this.showFormSelectionModal = false;
  }

  closeAssignFlow(): void {
    this.assignPresetStart = null;
    this.showAssignSelectModal = false;
    this.showFormSelectionModal = false;
    this.showProgramSelectionModal = false;
    this.showNutritionSelectionModal = false;
    this.showChooseModal = false;
    this.showClientNutritionCreateModal = false;
    this.resetScheduleState();
    this.selectedClientNutritionPlanType = null;
    this.showWorkoutTypeModal = false;
    this.showFileWorkoutImportModal = false;
    this.showNutritionFileImportModal = false;
    this.preselectFormId = null;
  }

  openCheckinModal() {
    if (!this.canCoach() || this.trackingLocked) return;
    this.closeAllOverlays();
    this.assignType = 'CHECKIN';
    // The list of check-ins opens directly, « + Créer un nouveau check-in » on top (2026-12-09).
    this.onExistingFromAssignModal();
  }

  onAssignFormFromModal(payload: { form: Form; when: CheckinWhenRequest }) {
    const { form, when } = payload;

    this.showFormSelectionModal = false;
    this.assigningForm = true;

    this.formsApi.ensurePublished(form.id).pipe(
      switchMap(() =>
        // « Quand ? » (2026-12-22): the client's own rhythm, never the template's.
        this.assignmentsApi.bulkAssign(form.id, { assigneeIds: [this.clientId], ...when })
      ),
      finalize(() => {
        this.assigningForm = false;
      })
    ).subscribe({
      next: (res) => {
        this.preselectFormId = null;
        if (this.activeTab !== 'checkins') this.setTab('checkins');
        // A scheduled form may send its first one later: it then shows in the automatic sends above the list.
        this.loadAssignedPage();
        this.loadScheduledItems();
        // Always a word after « Assigner » (2026-12-22): what was refused, else what is planned.
        const title = form.title || form.name || '';
        const problem = whenProblem(this.translate, res, this.clientFirstName);
        if (problem) this.toastService.warning(problem);
        else if (when.mode !== 'NOW') {
          this.toastService.success(this.translate.instant(res?.replaced?.length ? 'CIWHEN.DONE_REPLACED' : 'CIWHEN.DONE_PLANNED', { title }));
        }
        this.offerUndoSend(res?.created, title);
      },
      error: (err) => {
        console.error(err);
        this.assigningForm = false;
        this.toastService.error(this.translate.instant('ASSIGN_FAILED'));
      }
    });
  }

  onCloseFormModal() {
    this.showFormSelectionModal = false;
    this.preselectFormId = null;
  }

  get activeSchedulesCount(): number {
    return this.plannedItems.length;
  }

  openScheduleDetail(item: ClientScheduleItemDto): void {
    this.closeScheduledDelete();
    this.closeAllOverlays();
    this.selectedSchedule = item;
  }

  closeScheduleDetail(): void {
    this.selectedSchedule = null;
  }

  openDeleteScheduled(item: ClientScheduleItemDto, event?: MouseEvent): void {
    event?.stopPropagation();
    if (!item?.id) return;

    this.selectedScheduledToDelete = item;
    this.scheduledDeleteError = null;
    this.confirmScheduledDeleteOpen = true;
  }

  closeScheduledDelete(): void {
    if (this.deletingScheduled) return;
    this.confirmScheduledDeleteOpen = false;
    this.selectedScheduledToDelete = null;
    this.scheduledDeleteError = null;
  }

  /** « Supprimer le check-in « Bilan de la semaine » ? »: the window names the one that goes. */
  get scheduledDeleteTitle(): string {
    const name = (this.selectedScheduledToDelete?.formTitle || '').trim();
    if (!name) return this.tr('Delete this check-in?', 'Supprimer ce questionnaire ?');
    return this.heroFr ? `Supprimer le questionnaire « ${name} » ?` : enOrAr(`Delete the check-in « ${name} »?`);
  }

  /** A planned send stops every next one; a check-in already sent (due later) only leaves the client's list. */
  get scheduledDeleteText(): string {
    const item = this.selectedScheduledToDelete;
    if (item?.kind === 'ASSIGNED') {
      const due = this.shortDate(item.dueAt);
      if (due) {
        return this.heroFr
          ? `Le questionnaire à remplir pour le ${due} est retiré de la liste du client. Cela ne peut pas être annulé.`
          : enOrAr(`The check-in due on ${due} is removed from the client's list. This can not be undone.`);
      }
      return this.tr('The check-in is removed from the client\'s list. This can not be undone.',
        'Le questionnaire est retiré de la liste du client. Cela ne peut pas être annulé.');
    }
    return this.translate.instant('DELETE_SCHEDULED_CHECKIN_WARNING');
  }

  confirmScheduledDelete(): void {
    const item = this.selectedScheduledToDelete;
    if (!item?.id) return;

    if (this.selectedSchedule?.id === item.id) {
      this.selectedSchedule = null;
    }

    this.deletingScheduled = true;
    this.scheduledDeleteError = null;

    const req$ =
      item.kind === 'ASSIGNED'
        ? this.assignmentsApi.hardDelete(item.id)
        : this.formsApi.deleteClientScheduleItem(item.id);

    req$
      .pipe(finalize(() => (this.deletingScheduled = false)))
      .subscribe({
        next: () => {
          this.confirmScheduledDeleteOpen = false;
          this.selectedScheduledToDelete = null;
          this.loadScheduledItems();

          if (item.kind === 'ASSIGNED') {
            this.loadClientAssignments();
          }
        },
        error: (err) => {
          console.error(err);
          // Said in the window, which stays open with its buttons usable again. G5: a check-in holding answers is
          // refused with its own message.
          this.scheduledDeleteError = err?.error?.code === CHECKIN_HAS_ANSWERS && err?.error?.message
            ? err.error.message
            : this.tr('Could not delete it. Try again.', 'La suppression a échoué. Réessayez.');
        }
      });
  }

  /**
   * The automatic sends not done yet (kind PLANNED), one line each above the list. The server list also holds check-ins
   * already sent with a later due date (kind ASSIGNED, any status): they are in the list.
   */
  loadScheduledItems(): void {
    if (!this.clientId) return;

    this.loadingScheduled = true;
    this.scheduledError = false;
    const clientId = this.clientId;

    this.formsApi.getClientScheduleItems(clientId, true)
      .pipe(finalize(() => (this.loadingScheduled = false)), takeUntil(this.destroy$))
      .subscribe({
        next: (items) => {
          if (clientId !== this.clientId) return;
          this.plannedItems = (items ?? [])
            .filter(item => item.kind === 'PLANNED')
            .sort((a, b) => new Date(a.dueAt ?? 0).getTime() - new Date(b.dueAt ?? 0).getTime());
        },
        error: () => {
          if (clientId === this.clientId) this.scheduledError = true;
        },
      });
  }
}
