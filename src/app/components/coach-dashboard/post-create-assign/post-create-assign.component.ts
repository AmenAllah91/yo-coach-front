import { Component, DestroyRef, EventEmitter, Input, OnInit, Output, inject } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { AssignVisibilityNoteComponent } from '@shared/components/assign-visibility-note/assign-visibility-note.component';
import { ModalAssignToclientComponent } from '../../clients/modal-assign-toclient/modal-assign-toclient.component';
import { Observable, catchError, filter, finalize, map, of, switchMap } from 'rxjs';
import { ClientService } from '../../../service/client.service';
import { WorkoutService } from '../../../service/workout.service';
import { NutritionService } from '../../../service/nutrition.service';
import { CoachSettingsService } from '../../../service/coach-settings.service';
import { AssignmentsApiService } from '../../forms/services/assignments-api.service';
import { FormsApiService } from '../../forms/services/forms-api.service';
import { toDateInput } from '../shared/dashboard-format';

import { displayFullName } from '@shared/models/display-name';
import { nutritionDayStatus, workoutDayStatus } from '@shared/models/program-days';
import { isEmptyWorkoutProgram } from '@shared/models/program-schedule';
import { CreatedItem, createdNutritionId, createdWorkoutId, isEditorPage, isReturnPage } from './post-create-assign.rules';
import { wasAssignedInEditor } from '@shared/assigned-in-editor';
import { listenToCreated } from '@shared/created-to-assign';
import { CheckinWhenComponent } from '../../forms/checkin-when/checkin-when.component';
import { CheckinWhen, defaultWhen, whenError, whenFromSchedule, whenProblem, whenRequest } from '../../forms/checkin-when/checkin-when';
type AssignType = 'workout' | 'nutrition' | 'checkin';

interface PendingAssign {
  type: AssignType;
  item: any;
}

interface ClientOption {
  id: string;
  name: string;
}

/**
 * "Assign now?" after creating a workout, nutrition plan or check-in. On the dashboard: from its « Nouveau » menu
 * (navigation state {@code assignAfterCreate}). With {@code watchCreations} (once, in the main layout, 2026-12-09):
 * after creating one from its own page (Programmes, Plans nutrition, Check-ins), on the way back to the list. Each
 * follows its switch in Settings › Préférences.
 */
@Component({
  selector: 'app-post-create-assign',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, AssignVisibilityNoteComponent, ModalAssignToclientComponent, CheckinWhenComponent],
  templateUrl: './post-create-assign.component.html',
  styleUrl: './post-create-assign.component.scss',
})
export class PostCreateAssignComponent implements OnInit {
  @Output() assigned = new EventEmitter<void>();
  /** Watch the editors left (whole app) instead of reading the dashboard's navigation state. */
  @Input() watchCreations = false;

  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly destroyRef = inject(DestroyRef);

  pendingAssign: PendingAssign | null = null;
  showPrompt = false;
  showForm = false;
  /** Programs go through the one assignment window (backlog-programmes.md A1-A7); check-ins keep their form. */
  showProgramModal = false;
  clients: ClientOption[] = [];
  clientId = '';
  date = toDateInput(new Date());
  /** A check-in that repeats: « Jusqu'au … » / « Sans fin » instead of a date (2026-12-09). */
  /** « Quand ? » of a check-in (2026-12-22). */
  when: CheckinWhen = defaultWhen();
  /** Sends on hold for the coach's account (2026-12-22), read once for the first check-in. */
  sendingPaused = false;
  private sendingPausedAsked = false;
  saving = false;
  error: string | null = null;

  private coachId = '';

  constructor(
    private clientService: ClientService,
    private workoutService: WorkoutService,
    private nutritionService: NutritionService,
    private coachSettingsService: CoachSettingsService,
    private assignmentsApi: AssignmentsApiService,
    private formsApi: FormsApiService,
    private translate: TranslateService,
  ) {}

  ngOnInit(): void {
    this.coachId = sessionStorage.getItem('userId') || '';
    if (this.watchCreations) {
      this.watchEditors();
      return;
    }
    this.offerFromNavigationState();
  }

  /** The item the page was opened with (dashboard « Nouveau », a new check-in back on its list). */
  private offerFromNavigationState(): void {
    const created = history.state?.assignAfterCreate;
    if (!created?.type || !created?.item) return;
    history.replaceState({}, document.title, window.location.pathname + window.location.search);
    // A workout program without any exercise is not offered: it can not be assigned (PROGRAM_EMPTY).
    if (created.type === 'workout' && isEmptyWorkoutProgram(created.item)) return;
    this.offer(created.type, of(created.item));
  }

  /**
   * The program or plan an editor created during this visit, read from its address; offered when the coach comes back
   * to its list or to the dashboard, dropped when they go anywhere else.
   */
  private watchEditors(): void {
    let created: CreatedItem | null = null;
    // A nutrition file imported (Plans nutrition, or « Nouveau » on the Accueil): asked at once, on that page.
    this.destroyRef.onDestroy(listenToCreated((imported) => this.offer(imported.type, of(imported.item))));
    const stop = this.location.onUrlChange((url) => {
      const id = createdWorkoutId(this.router.url, url);
      if (id) created = { type: 'workout', id };
    });
    this.destroyRef.onDestroy(stop);
    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd), takeUntilDestroyed(this.destroyRef))
      .subscribe((end) => {
        const url = end.urlAfterRedirects;
        const nutritionId = createdNutritionId(url);
        if (nutritionId) {
          created = { type: 'nutrition', id: nutritionId };
          return;
        }
        // A new check-in: its editor comes back to the list with it (the dashboard reads its own).
        if (isReturnPage('checkin', url)) this.offerFromNavigationState();
        if (!created || isEditorPage(created.type, url)) return;
        // Created from the dashboard « Nouveau » menu (or a client's profile): the editor comes back with the item in
        // its navigation state and that page asks itself; asking here too would open the question twice.
        const state = this.router.getCurrentNavigation()?.extras?.state ?? history.state;
        if (state?.assignAfterCreate) {
          created = null;
          return;
        }
        const left = created;
        created = null;
        // Already given to clients with « Assigner » in its editor: not asked again.
        if (isReturnPage(left.type, url) && !wasAssignedInEditor(left.id)) this.offer(left.type, this.libraryItem(left));
      });
  }

  /** The program as saved, only when it is still a library program with something in it (else nothing to assign). */
  private libraryItem(created: CreatedItem): Observable<any> {
    const request: Observable<any> = created.type === 'workout'
      ? this.workoutService.getWorkoutById(created.id, true)
      : this.nutritionService.getNutritionPlanById(created.id, true);
    return request.pipe(
      map((item) => (PostCreateAssignComponent.worthAssigning(created.type, item) ? item : null)),
      catchError(() => of(null)), // deleted meanwhile (an empty new plan is removed when its editor is left)
    );
  }

  private static worthAssigning(type: AssignType, item: any): boolean {
    if (!item?.id || item.client || item.isWorkoutPlanTemplate || item.isMealPlanTemplate) return false;
    if (String(item.workoutPlanMode || item.nutritionPlanMode || '').toUpperCase() === 'FILE') return true;
    return type === 'workout'
      ? (item.workoutDays || []).some((day: any) => workoutDayStatus(day) === 'FILLED')
      : (item.mealDays || []).some((day: any) => nutritionDayStatus(day, item.trackingMode) === 'FILLED');
  }

  /** The coach's quick-action options decide whether to ask (cached settings are used when they cannot be read). */
  private offer(type: AssignType, item$: Observable<any>): void {
    if (this.pendingAssign || this.showProgramModal) return;
    this.coachSettingsService
      .loadConfig(true)
      .pipe(
        catchError(() => of(this.coachSettingsService.getConfig())),
        switchMap((config) => {
          const quickActions = config.quickActions;
          const enabled =
            (type === 'workout' && quickActions.assignAfterWorkout) ||
            (type === 'nutrition' && quickActions.assignAfterNutrition) ||
            (type === 'checkin' && quickActions.assignAfterCheckIn);
          return enabled ? item$ : of(null);
        }),
      )
      .subscribe((item) => {
        if (!item || this.pendingAssign) return;
        this.pendingAssign = { type, item };
        this.showPrompt = true;
      });
  }

  get title(): string {
    if (!this.pendingAssign) return '';
    if (this.pendingAssign.type === 'checkin') {
      return this.pendingAssign.item?.title || this.translate.instant('CHECK_IN');
    }
    return this.pendingAssign.item?.name || this.translate.instant('PLAN');
  }

  get label(): string {
    switch (this.pendingAssign?.type) {
      case 'workout':
        return 'WORKOUT_CREATED';
      case 'nutrition':
        return 'NUTRITION_PLAN_CREATED';
      case 'checkin':
        return 'CHECK_IN_CREATED';
      default:
        return 'CREATED_STATUS';
    }
  }

  get icon(): string {
    switch (this.pendingAssign?.type) {
      case 'workout':
        return '🏋️';
      case 'nutrition':
        return '🍎';
      case 'checkin':
        return '✅';
      default:
        return '✓';
    }
  }

  /** A check-in: « Quand ? » instead of a date (2026-12-22). */
  get recurringCheckIn(): boolean {
    return this.pendingAssign?.type === 'checkin';
  }

  /** « Julie » once a client is chosen. */
  get whenWho(): string {
    return this.clientName().split(/\s+/)[0] || this.translate.instant('CIWHEN.SOMEONE');
  }

  get today(): string {
    return toDateInput(new Date());
  }

  get dateLabel(): string {
    return this.pendingAssign?.type === 'checkin' ? 'DUE_DATE' : 'START_DATE';
  }

  notNow(): void {
    this.showPrompt = false;
    this.showForm = false;
    this.pendingAssign = null;
    this.error = null;
  }

  openForm(): void {
    this.showPrompt = false;
    if (this.pendingAssign?.type === 'workout' || this.pendingAssign?.type === 'nutrition') {
      this.showProgramModal = true;
      return;
    }
    this.showForm = true;
    this.date = toDateInput(new Date());
    const schedule = this.pendingAssign?.type === 'checkin' ? this.pendingAssign.item?.schedule : null;
    this.when = schedule ? whenFromSchedule(schedule) : defaultWhen();
    this.error = null;
    if (this.pendingAssign?.type === 'checkin' && !this.sendingPausedAsked) {
      this.sendingPausedAsked = true;
      this.formsApi.getSendingPaused().pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((state) => (this.sendingPaused = state.paused));
    }
    if (this.clients.length) return;
    this.clientService.getActiveClientsForAssignment(this.coachId, true).subscribe({
      next: (clients: any[]) => {
        this.clients = (clients || []).map((client) => ({
          id: String(client.id),
          name: displayFullName(client.firstName, client.lastName),
        }));
        this.clientId = this.clientId || this.clients[0]?.id || '';
      },
      error: () => (this.error = this.translate.instant('LOAD_DASHBOARD_ERROR')),
    });
  }

  closeForm(): void {
    if (this.saving) return;
    this.notNow();
  }

  confirm(): void {
    if (!this.pendingAssign || !this.clientId) {
      this.error = this.translate.instant('PLEASE_SELECT_CLIENT');
      return;
    }
    const missingUntil = this.recurringCheckIn ? whenError(this.when) : null;
    if (missingUntil) {
      this.error = this.translate.instant(missingUntil);
      return;
    }
    this.saving = true;
    this.error = null;
    this.assignCheckIn();
  }

  private assignCheckIn(): void {
    const form = this.pendingAssign!.item;
    const formId = form?.id || form?.formId;
    if (!formId) return this.fail('FORM_NOT_FOUND');
    this.formsApi
      .ensurePublished(formId)
      .pipe(
        switchMap(() =>
          // A check-in that repeats starts with its rhythm (no date) and needs « Jusqu'au » or « Sans fin »: before,
          // a date and no end were sent and the server refused it.
          // « Quand ? » (2026-12-22): the client's own rhythm, never the template's.
          this.assignmentsApi.bulkAssign(formId, { assigneeIds: [this.clientId], ...whenRequest(this.when) }),
        ),
        finalize(() => (this.saving = false)),
      )
      .subscribe({
        next: (res: any) => {
          // Refused for this client (already to fill, already planned that day): said, the window stays open.
          const problem = whenProblem(this.translate, res, this.whenWho);
          if (problem) {
            this.saving = false;
            this.error = problem;
            return;
          }
          this.done();
        },
        error: (err) => this.fail('ASSIGN_CHECK_IN_ERROR', err),
      });
  }

  get isFileProgram(): boolean {
    const item = this.pendingAssign?.item;
    return String(item?.workoutPlanMode || item?.nutritionPlanMode || '').toUpperCase() === 'FILE';
  }

  closeProgramModal(): void {
    this.showProgramModal = false;
    this.pendingAssign = null;
  }

  /** The window assigned the program and shows the message with « Annuler ». */
  onProgramAssigned(): void {
    this.showProgramModal = false;
    this.pendingAssign = null;
    this.assigned.emit();
  }

  private done(): void {
    this.showForm = false;
    this.pendingAssign = null;
    this.error = null;
    this.assigned.emit();
  }

  private fail(key: string, err?: any): void {
    this.saving = false;
    this.error = err?.error?.message || err?.error?.error || err?.message || this.translate.instant(key);
  }

  private clientName(): string {
    return this.clients.find((client) => client.id === this.clientId)?.name || '';
  }

  private parseInputDate(value: string): Date {
    if (!value) return new Date();
    const [year, month, day] = value.split('-').map(Number);
    return new Date(year, month - 1, day);
  }

  private addDays(date: Date, days: number): Date {
    const result = new Date(date);
    result.setDate(result.getDate() + days);
    return result;
  }
}
