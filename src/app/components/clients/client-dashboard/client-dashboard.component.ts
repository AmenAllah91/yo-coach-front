import { IfFeatureOnDirective } from '@shared/feature-switch/if-feature-on.directive';
import { PaymentBannerComponent } from '../../payments/my-payments/payment-banner.component';
import { Component, EventEmitter, Input, OnDestroy, OnInit, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { FeatherModule } from 'angular-feather';
import { TranslateService } from '@ngx-translate/core';
import { Subscription, catchError, distinctUntilChanged, forkJoin, from, map, of, skip, switchMap, timeout } from 'rxjs';
import { ProgramPauseState } from 'app/service/program-pause.state';
import { AuthService } from '@config/auth.service';
import { TeamSpaceService } from 'app/service/team-space.service';
import { WorkoutService } from 'app/service/workout.service';
import { NutritionService } from 'app/service/nutrition.service';
import { ChatService } from 'app/service/chat.service';
import { UsersService } from 'app/service/users.service';
import { ChatUnreadService } from 'app/service/chat-unread.service';
import { ClientTasksService, TaskCalendarItem } from 'app/service/client-tasks.service';
import { CoachPublicProfile, CoachSettingsService } from 'app/service/coach-settings.service';
import { DocumentService } from 'app/service/document.service';
import { ClientThemeService } from 'app/core/service/client-theme.service';
import { AssignmentsApiService, FormAssignment } from 'app/components/forms/services/assignments-api.service';
import { CoachFeedbackCardComponent } from 'app/components/forms/coach-feedback-card/coach-feedback-card.component';
import { ClientTaskRowComponent } from '../shared/client-task-row.component';
import { CoachProfileSheetComponent } from '../shared/coach-profile-sheet.component';
import { NutritionMacrosSummaryComponent } from '../shared/nutrition-macros-summary.component';
import { MoodOfTheDayComponent } from '../shared/mood-of-the-day.component';
import { isHabit, isTaskDone, openClientTask } from '../shared/client-task-utils';
import { fileProgramWeek, isFilePlan, programFileTypeOfPlan } from '@shared/models/program-file-check';
import { isoDate } from '@shared/models/program-schedule';
import { arLocaleOr, enOrAr } from '@shared/i18n/app-lang';
import { loadErrorText } from '@shared/models/http-error-message';

/** A file program covering today (audit PDF/Excel 2026-11-23, G3). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface TodayFile { plan: any; type: 'PDF' | 'EXCEL'; week: number; weeks: number; }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function todayFileOf(plans: any[], today: Date): TodayFile | null {
  const day = isoDate(today);
  for (const plan of plans || []) {
    if (!isFilePlan(plan)) continue;
    const week = fileProgramWeek(plan, day);
    if (week) return { plan, type: programFileTypeOfPlan(plan), ...week };
  }
  return null;
}
import {
  allExercises, capitalizeFirst, clientVisibleMeals, consumedTotals, dateKey, estimatedWorkoutMinutes, findPlanDay,
  initials, instantDay, isMealReported, isRestDay, planDate, programWeek, targetTotals, titleCase, workoutDayTitle,
  workoutSetCount, workoutThumbnails,
} from '../shared/client-plan-utils';

interface PlanDayItem { plan: any; day: any; }
interface HomeCoach { id: string; name: string; }

/** Where a card of the Home leads, inside « Voir comme mon client » (the preview opens that part itself). */
export type ClientHomePreviewTarget = 'workouts' | 'nutrition' | 'tasks' | 'checkins' | 'chat';

/** Last dashboard of the session: a revisit shows it at once, the fresh answer replaces it. */
let HOME_SNAPSHOT: {
  clientId: string; workout: PlanDayItem | null; nutrition: PlanDayItem | null;
  checkIn: FormAssignment | null; coach: HomeCoach | null; tasks: TaskCalendarItem[];
} | null = null;

/**
 * Client Home, same content and logic as the mobile ClientHomeScreen: greeting, coach card, today's plan
 * (workout or rest day, nutrition), today's tasks and habits, and the check-in due today.
 */
@Component({
  selector: 'app-client-dashboard',
  standalone: true,
  imports: [PaymentBannerComponent, IfFeatureOnDirective, CommonModule, FeatherModule, ClientTaskRowComponent, CoachProfileSheetComponent, NutritionMacrosSummaryComponent, CoachFeedbackCardComponent, MoodOfTheDayComponent],
  templateUrl: './client-dashboard.component.html',
  styleUrl: './client-dashboard.component.scss',
})
export class ClientDashboardComponent implements OnInit, OnDestroy {
  /** Template access (Arabic of the English branch). */
  protected readonly enOrAr = enOrAr;
  protected readonly arLocaleOr = arLocaleOr;

  /**
   * « Voir comme mon client » (2026-12-30): the coach sees this Home with the client's data, read only. Nothing is
   * written (habits, mood, read comments), and a card opens the matching part of the preview (previewOpen).
   */
  @Input() previewMode = false;
  @Input() previewClientId = '';
  @Input() previewFirstName = '';
  /** Fiche client D5: the nutrition or the tasks the coach turned off for this client, left out as in his phone app. */
  @Input() hideNutrition = false;
  @Input() hideTasks = false;
  @Output() previewOpen = new EventEmitter<ClientHomePreviewTarget>();
  status: 'loading' | 'loaded' | 'error' = 'loading';
  errorMessage = '';
  firstName = '';
  clientId = '';

  todayWorkoutItem: PlanDayItem | null = null;
  todayNutritionItem: PlanDayItem | null = null;
  todayWorkoutFile: TodayFile | null = null;
  todayNutritionFile: TodayFile | null = null;
  todayCheckIn: FormAssignment | null = null;
  /** Sent check-ins whose coach comment is not read yet, newest first (« Votre coach a répondu »). */
  unreadFeedback: FormAssignment[] = [];
  coach: HomeCoach | null = null;
  todayHabits: TaskCalendarItem[] = [];
  todayTasks: TaskCalendarItem[] = [];
  toggling = new Set<string>();
  unreadMessages = 0;

  coachProfile: CoachPublicProfile | null = null;
  coachPhotoUrl = '';
  coachPhotoFailed = false;
  showCoachProfile = false;
  coachProfileLoading = false;
  toast = '';

  private loadRequest = 0;
  private subscriptions = new Subscription();
  private loadSubscriptions = new Subscription();
  private readonly pause = inject(ProgramPauseState);
  private readonly teamSpace = inject(TeamSpaceService);
  private toastTimer?: ReturnType<typeof setTimeout>;

  constructor(
    private router: Router,
    private auth: AuthService,
    private translate: TranslateService,
    private workoutService: WorkoutService,
    private nutritionService: NutritionService,
    private chatService: ChatService,
    private chatUnread: ChatUnreadService,
    private tasksApi: ClientTasksService,
    private coachSettings: CoachSettingsService,
    private documents: DocumentService,
    private assignments: AssignmentsApiService,
    private theme: ClientThemeService,
    private users: UsersService,
  ) {}

  get fr(): boolean { return this.translate.currentLang?.startsWith('fr') ?? false; }
  private get locale(): string { return this.fr ? 'fr-FR' : arLocaleOr('en-US'); }

  /** 2026-12-19: the coach's subscription is blocked: one card « Programme en pause » for today's workout and meals. */
  get programsPaused(): boolean { return !this.previewMode && this.pause.paused$.value; }

  async ngOnInit(): Promise<void> {
    this.theme.ensureLoaded();
    if (this.previewMode) {
      this.clientId = this.previewClientId;
      this.firstName = (this.previewFirstName || '').trim();
      if (!this.clientId) { this.status = 'error'; this.errorMessage = this.somethingWentWrong; return; }
      this.load();
      return;
    }
    // The pause starts or ends (the coach is blocked / unblocked): today's plan is read again.
    this.subscriptions.add(this.pause.paused$.pipe(distinctUntilChanged(), skip(1)).subscribe(() => {
      if (this.clientId) this.load();
    }));
    this.subscriptions.add(this.chatUnread.unreadCounts$.subscribe(counts => {
      this.unreadMessages = Array.from(counts.values()).reduce((total, count) => total + count, 0);
    }));
    const user = await this.auth.getCurrentUserDetails();
    this.firstName = (user?.firstName || '').trim();
    this.clientId = user?.id || sessionStorage.getItem('userId') || '';
    if (!this.clientId) { this.status = 'error'; this.errorMessage = this.somethingWentWrong; return; }
    if (HOME_SNAPSHOT?.clientId === this.clientId) {
      this.todayWorkoutItem = HOME_SNAPSHOT.workout; this.todayNutritionItem = HOME_SNAPSHOT.nutrition;
      this.todayCheckIn = HOME_SNAPSHOT.checkIn; this.coach = HOME_SNAPSHOT.coach;
      this.splitTasks(HOME_SNAPSHOT.tasks);
      this.status = 'loaded';
    }
    this.load();
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
    this.loadSubscriptions.unsubscribe();
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }

  // -------------------------------------------------------------------------
  // Loading (mobile ClientHomeProvider.load)
  // -------------------------------------------------------------------------
  load(): void {
    const request = ++this.loadRequest;
    this.loadSubscriptions.unsubscribe();
    this.loadSubscriptions = new Subscription();
    if (this.status !== 'loaded') this.status = 'loading';
    this.errorMessage = '';
    const today = new Date();

    // Tasks are requested in parallel but applied after the main dashboard: a slow task endpoint must never
    // keep Home on a spinner, and a failure leaves the rest usable.
    const tasks$ = this.tasksApi.calendar(this.clientId, dateKey(today), dateKey(today), true).pipe(
      timeout(10_000), map(response => response.items || []), catchError(() => of([] as TaskCalendarItem[])));

    // Like the tasks: after the dashboard, a failure keeps what was shown. The preview leaves the client's unread
    // comments alone (they are his to read).
    const feedback$ = this.previewMode ? of(null) : this.assignments.pageMyAssignments(0, 10, 'reviewedAt', 'DESC', undefined, true, ['SUBMITTED', 'REVIEWED']).pipe(
      timeout(10_000),
      map(page => (page?.content || []).filter(item => !!String(item.coachFeedback || '').trim() && !item.feedbackSeenAt)),
      catchError(() => of(null)));

    const workout$ = this.workoutService.getWorkoutPlansByClient(this.clientId).pipe(
      map(plans => ({ item: findPlanDay(plans as any[], 'workoutDays', today), file: todayFileOf(plans as any[], today) })));
    const nutrition$ = this.nutritionService.getNutritionPlanByClientId(this.clientId).pipe(
      map(plans => {
        const list = Array.isArray(plans) ? plans : [];
        return { item: findPlanDay(list, 'mealDays', today), file: todayFileOf(list, today) };
      }));
    // The preview reads this client's check-ins as his coach (the client's own list is the client's account).
    const checkIns$ = this.previewMode
      ? this.assignments.pageOwnerAssignmentsByAssigneeIdStatuses(0, 20, 'assignedAt', 'DESC', this.clientId, [], undefined, true, true)
      : this.assignments.pageMyAssignments(0, 20, 'assignedAt', 'DESC', undefined, true);
    const checkIn$ = checkIns$.pipe(map(page => this.checkInDueToday(page?.content || [])));
    // 2026-12-24: the client's own conversation with the coach, not a group (its name is the group's). A new client
    // has one from the first day (the chat service opens it); its name may be empty: the coach's name is then read.
    const coach$ = this.previewMode ? this.previewCoach$() : this.chatService.getConversations(0, 10).pipe(
      switchMap(page => {
        const content = page?.content || [];
        const conversation = content.find(item => !item.isGroup) || null;
        const coachId = conversation?.coachId || content[0]?.coachId || '';
        const name = conversation?.name?.trim() || '';
        if (name) return of({ id: coachId, name } as HomeCoach);
        if (!coachId) return of(null);
        return this.users.getUserById(coachId, true, true).pipe(
          map(user => {
            const full = `${user?.firstName || ''} ${user?.lastName || ''}`.trim();
            return full ? { id: coachId, name: full } as HomeCoach : null;
          }),
          catchError(() => of(null)));
      }),
      catchError(() => of(null)));

    // The plan services answer from their cache first, then fresh: forkJoin keeps the last answer of each.
    this.loadSubscriptions.add(forkJoin({ workout: workout$, nutrition: nutrition$, checkIn: checkIn$, coach: coach$ })
      .pipe(timeout(20_000)).subscribe({
      next: result => {
        if (request !== this.loadRequest) return;
        this.todayWorkoutItem = result.workout.item;
        this.todayNutritionItem = result.nutrition.item;
        this.todayWorkoutFile = result.workout.file;
        this.todayNutritionFile = result.nutrition.file;
        this.todayCheckIn = result.checkIn;
        this.coach = this.previewMode ? this.coachFromPlans() ?? result.coach : result.coach ?? this.coachFromPlans();
        this.status = 'loaded';
        if (!this.previewMode) this.saveSnapshot();
        this.loadCoachProfile();
        this.loadSubscriptions.add(tasks$.subscribe(items => {
          if (request !== this.loadRequest) return;
          this.splitTasks(items);
          if (!this.previewMode) this.saveSnapshot();
        }));
        this.loadSubscriptions.add(feedback$.subscribe(items => {
          if (request !== this.loadRequest || !items) return;
          this.unreadFeedback = items;
        }));
      },
      error: error => {
        if (request !== this.loadRequest) return;
        this.status = 'error';
        // 2026-12-25: never Angular's technical text (« Http failure response for … »).
        this.errorMessage = loadErrorText(error, this.somethingWentWrong);
      },
    }));
  }

  /**
   * The preview's coach card: the coach of the client's plans, else the coach looking (in his own space; in a team
   * space the person looking is an assistant, not the client's coach).
   */
  private previewCoach$() {
    if (this.teamSpace.isTeamSpace()) return of(null as HomeCoach | null);
    return from(this.auth.getCurrentUserDetails()).pipe(
      map(user => {
        const name = `${user?.firstName || ''} ${user?.lastName || ''}`.trim();
        return user?.id && name ? { id: user.id, name } as HomeCoach : null;
      }),
      catchError(() => of(null as HomeCoach | null)));
  }

  private splitTasks(items: TaskCalendarItem[]): void {
    this.todayHabits = items.filter(item => isHabit(item));
    this.todayTasks = items.filter(item => !isHabit(item));
  }

  private saveSnapshot(): void {
    HOME_SNAPSHOT = {
      clientId: this.clientId, workout: this.todayWorkoutItem, nutrition: this.todayNutritionItem,
      checkIn: this.todayCheckIn, coach: this.coach, tasks: [...this.todayHabits, ...this.todayTasks],
    };
  }

  /** Mobile getLatestCheckInIfDueToday: the first open assignment due today. */
  private checkInDueToday(items: FormAssignment[]): FormAssignment | null {
    const today = dateKey(new Date());
    return items.find(item => item.status !== 'SUBMITTED' && item.status !== 'CANCELED' && item.status !== 'REVIEWED'
      && !!item.dueAt && dateKey(instantDay(item.dueAt) || new Date(0)) === today) || null;
  }

  private coachFromPlans(): HomeCoach | null {
    const coach = this.todayWorkoutItem?.plan?.coach || this.todayNutritionItem?.plan?.coach;
    const name = `${coach?.firstName || ''} ${coach?.lastName || ''}`.trim();
    return name ? { id: coach?.id || '', name } : null;
  }

  get coachId(): string {
    return this.coach?.id || this.todayWorkoutItem?.plan?.coach?.id || this.todayWorkoutItem?.plan?.clientCoachId
      || this.todayNutritionItem?.plan?.coach?.id || '';
  }

  get displayCoachName(): string {
    if (this.coach?.name.trim()) return titleCase(this.coach.name);
    const coach = this.todayWorkoutItem?.plan?.coach;
    const name = `${coach?.firstName || ''} ${coach?.lastName || ''}`.trim();
    return name ? titleCase(name) : (this.fr ? 'Votre coach' : enOrAr('Your Coach'));
  }

  get coachInitials(): string { return initials(this.displayCoachName); }

  /** Public profile with a fresh photo url (mobile loadCoachPublicProfile). */
  private loadCoachProfile(): void {
    const coachId = this.coachId.trim();
    if (!coachId || this.coachProfile) return;
    this.loadSubscriptions.add(this.coachSettings.getConfigForCoach(coachId, true).subscribe({
      next: config => {
        const profile = config?.publicProfile || null;
        this.coachProfile = profile;
        const stored = profile?.photoVisible ? (profile.photoUrl || '').trim() : '';
        this.coachPhotoUrl = stored;
        if (stored) {
          this.loadSubscriptions.add(this.documents.refreshStoredFileUrl(stored).subscribe({
            next: fresh => {
              const url = (fresh || '').trim();
              if (url && this.coachProfile) { this.coachPhotoUrl = url; this.coachProfile = { ...this.coachProfile, photoUrl: url }; }
            },
            error: () => {},
          }));
        }
      },
      error: () => {},
    }));
  }

  // -------------------------------------------------------------------------
  // Greeting
  // -------------------------------------------------------------------------
  get greeting(): string {
    const hour = new Date().getHours();
    const word = hour < 12 ? (this.fr ? 'Bonjour' : enOrAr('Good morning'))
      : hour < 18 ? (this.fr ? 'Bon après-midi' : enOrAr('Good afternoon')) : (this.fr ? 'Bonsoir' : enOrAr('Good evening'));
    return this.firstName ? `${word}, ${this.firstName}` : word;
  }

  get todayLabel(): string {
    const text = new Intl.DateTimeFormat(this.locale, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date());
    return text ? text[0].toUpperCase() + text.slice(1) : text;
  }

  // -------------------------------------------------------------------------
  // Today's workout
  // -------------------------------------------------------------------------
  get hasWorkout(): boolean {
    const day = this.todayWorkoutItem?.day;
    return !!day && !isRestDay(day) && allExercises(day).length > 0;
  }

  get workoutStatus(): string { return String(this.todayWorkoutItem?.day?.status || 'PENDING').toUpperCase(); }
  get workoutCompleted(): boolean { return this.workoutStatus === 'COMPLETED'; }
  get workoutInProgress(): boolean { return this.workoutStatus === 'IN_PROGRESS' || this.workoutStatus === 'PAUSED'; }
  get workoutMinutes(): number { return estimatedWorkoutMinutes(this.todayWorkoutItem?.day); }
  get workoutTitle(): string { return workoutDayTitle(this.todayWorkoutItem?.day, this.fr); }
  get workoutThumbs(): string[] { return workoutThumbnails(this.todayWorkoutItem?.day, 3, (url) => this.documents.freshUrl(url)); }
  get workoutSubtitle(): string {
    const item = this.todayWorkoutItem!;
    const week = programWeek(item.plan?.startDate, planDate(item.day?.date) || new Date());
    return `${capitalizeFirst(item.plan?.name)} · ${this.fr ? 'Semaine' : enOrAr('Week')} ${week}`;
  }
  get workoutCounts(): string {
    const exercises = allExercises(this.todayWorkoutItem?.day).length;
    const sets = workoutSetCount(this.todayWorkoutItem?.day);
    const plural = exercises > 1 ? 's' : '';
    return this.fr ? `${exercises} exercice${plural} · ${sets} séries` : enOrAr(`${exercises} exercise${plural} · ${sets} sets`);
  }
  get workoutButtonLabel(): string {
    if (this.workoutCompleted) return this.fr ? 'Voir la séance' : enOrAr('View workout');
    if (this.workoutInProgress) return this.fr ? 'Reprendre la séance' : enOrAr('Continue workout');
    return this.fr ? 'Commencer la séance' : enOrAr('Start workout');
  }

  openWorkout(): void {
    if (this.previewMode) { this.previewOpen.emit('workouts'); return; }
    const item = this.todayWorkoutItem;
    this.router.navigate(['/clients/client-workouts'], {
      queryParams: { dayId: item?.day?.id || null, planId: item?.plan?.id || null },
    });
  }

  // -------------------------------------------------------------------------
  // Today's nutrition
  // -------------------------------------------------------------------------
  get hasNutrition(): boolean {
    return !!this.todayNutritionItem && clientVisibleMeals(this.todayNutritionItem.day).length > 0;
  }

  get nutritionPlanLabel(): string { return capitalizeFirst(this.todayNutritionItem?.plan?.description); }
  get meals(): any[] { return clientVisibleMeals(this.todayNutritionItem?.day); }
  get consumed() { return consumedTotals(this.todayNutritionItem?.day); }
  get target() { return targetTotals(this.todayNutritionItem?.day); }
  get reportedMeals(): number { return this.meals.filter(meal => isMealReported(this.todayNutritionItem?.day, meal)).length; }
  get nextMealName(): string {
    const next = this.meals.find(meal => !isMealReported(this.todayNutritionItem?.day, meal));
    return next ? capitalizeFirst(next.name) : '';
  }

  /** A file program of today: its page opens the file directly. */
  openTodayFile(file: TodayFile, kind: 'workout' | 'nutrition'): void {
    if (this.previewMode) { this.previewOpen.emit(kind === 'workout' ? 'workouts' : 'nutrition'); return; }
    void this.router.navigate([kind === 'workout' ? '/clients/client-workouts' : '/clients/client-nutrition'], {
      queryParams: { planId: file.plan?.id || null },
    });
  }

  todayFileTitle(file: TodayFile): string {
    if (this.fr) return file.type === 'EXCEL' ? 'Programme Excel de votre coach' : 'Programme PDF de votre coach';
    return file.type === 'EXCEL' ? 'Excel program from your coach' : 'PDF program from your coach';
  }

  todayFileWeek(file: TodayFile): string {
    return this.fr ? `Semaine ${file.week} sur ${file.weeks}` : enOrAr(`Week ${file.week} of ${file.weeks}`);
  }

  openNutrition(): void {
    if (this.previewMode) { this.previewOpen.emit('nutrition'); return; }
    const item = this.todayNutritionItem;
    this.router.navigate(['/clients/client-nutrition'], {
      queryParams: { dayId: item?.day?.id || null, planId: item?.plan?.id || null },
    });
  }

  // -------------------------------------------------------------------------
  // Tasks
  // -------------------------------------------------------------------------
  get tasks(): TaskCalendarItem[] { return this.hideTasks ? [] : [...this.todayHabits, ...this.todayTasks]; }
  get doneTasks(): number { return this.tasks.filter(task => isTaskDone(task)).length; }
  get checkInRepresentedByTask(): boolean {
    const id = this.todayCheckIn?.id;
    return !!id && this.todayTasks.some(task => task.formAssignmentId === id);
  }
  get showCheckInRow(): boolean { return !!this.todayCheckIn && !this.checkInRepresentedByTask; }

  /** Optimistic: the checkmark flips at once, the request runs after, and the previous state comes back on failure. */
  toggleHabit(habit: TaskCalendarItem): void {
    if (this.previewMode || this.toggling.has(habit.occurrenceId)) return;
    this.toggling.add(habit.occurrenceId);
    const done = isTaskDone(habit);
    const index = this.todayHabits.findIndex(item => item.occurrenceId === habit.occurrenceId);
    const previous = index >= 0 ? this.todayHabits[index] : null;
    if (previous) {
      this.todayHabits = this.todayHabits.map((item, i) => i === index
        ? { ...item, status: done ? 'UPCOMING' : 'DONE', completedValue: done ? undefined : item.goalValue } : item);
    }
    this.subscriptions.add(this.tasksApi.setHabitCompletion(habit.id, habit.date, !done, done ? undefined : habit.goalValue).subscribe({
      next: () => { this.toggling.delete(habit.occurrenceId); this.saveSnapshot(); },
      error: () => {
        this.toggling.delete(habit.occurrenceId);
        if (previous) this.todayHabits = this.todayHabits.map(item => item.occurrenceId === habit.occurrenceId ? previous : item);
        this.showToast(this.fr ? "Impossible de mettre à jour l'habitude." : enOrAr('Could not update the habit.'));
      },
    }));
  }

  openTask(task: TaskCalendarItem): void {
    if (this.previewMode) { this.previewOpen.emit(task.formAssignmentId ? 'checkins' : 'tasks'); return; }
    void openClientTask(this.router, task);
  }
  seeAllTasks(): void {
    if (this.previewMode) { this.previewOpen.emit('tasks'); return; }
    void this.router.navigate(['/tasks']);
  }

  /** The client read the comment: the card goes at once, the server keeps the date. */
  feedbackSeen(item: FormAssignment): void {
    if (this.previewMode) return;
    this.unreadFeedback = this.unreadFeedback.filter(other => other.id !== item.id);
    this.assignments.markFeedbackSeen(item.id).subscribe({ error: () => {} });
  }

  openCheckIn(): void {
    if (this.previewMode) { this.previewOpen.emit('checkins'); return; }
    void this.router.navigate(['/assignments/me'], { queryParams: { assignmentId: this.todayCheckIn?.id || null } });
  }

  // -------------------------------------------------------------------------
  // Coach
  // -------------------------------------------------------------------------
  openCoachProfile(): void {
    if (!this.coachId) return;
    this.showCoachProfile = true;
    this.coachProfileLoading = !this.coachProfile;
    if (this.coachProfile) return;
    this.subscriptions.add(this.coachSettings.getConfigForCoach(this.coachId, true).subscribe({
      next: config => { this.coachProfile = config?.publicProfile || null; this.coachProfileLoading = false; },
      error: () => { this.coachProfileLoading = false; },
    }));
  }

  /** Like the mobile Home: straight into the conversation with the coach (back leaves the chat). */
  openCoachConversation(): void {
    this.showCoachProfile = false;
    if (this.previewMode) { this.previewOpen.emit('chat'); return; }
    void this.router.navigate(['/chat'], { queryParams: { coach: 1 } });
  }

  // -------------------------------------------------------------------------
  private get somethingWentWrong(): string { return this.fr ? 'Une erreur est survenue' : enOrAr('Something went wrong'); }

  protected moodFailed(message: string): void { this.showToast(message); }

  private showToast(message: string): void {
    this.toast = message;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => (this.toast = ''), 3500);
  }

  trackByOccurrence = (_: number, task: TaskCalendarItem) => task.occurrenceId;
}
