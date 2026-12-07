import { Component, EventEmitter, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { AssignVisibilityNoteComponent } from '@shared/components/assign-visibility-note/assign-visibility-note.component';
import { ModalAssignToclientComponent } from '../../clients/modal-assign-toclient/modal-assign-toclient.component';
import { catchError, finalize, of, switchMap } from 'rxjs';
import { ClientService } from '../../../service/client.service';
import { WorkoutService } from '../../../service/workout.service';
import { NutritionService } from '../../../service/nutrition.service';
import { CoachSettingsService } from '../../../service/coach-settings.service';
import { AssignmentsApiService } from '../../forms/services/assignments-api.service';
import { FormsApiService } from '../../forms/services/forms-api.service';
import { toDateInput } from '../shared/dashboard-format';

import { displayFullName } from '@shared/models/display-name';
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
 * "Assign now?" after creating a workout, nutrition plan or check-in from the dashboard quick actions
 * (navigation state {@code assignAfterCreate}, behaviour of the previous dashboard kept as is).
 */
@Component({
  selector: 'app-post-create-assign',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, AssignVisibilityNoteComponent, ModalAssignToclientComponent],
  templateUrl: './post-create-assign.component.html',
  styleUrl: './post-create-assign.component.scss',
})
export class PostCreateAssignComponent implements OnInit {
  @Output() assigned = new EventEmitter<void>();

  pendingAssign: PendingAssign | null = null;
  showPrompt = false;
  showForm = false;
  /** Programs go through the one assignment window (backlog-programmes.md A1-A7); check-ins keep their form. */
  showProgramModal = false;
  clients: ClientOption[] = [];
  clientId = '';
  date = toDateInput(new Date());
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
    const created = history.state?.assignAfterCreate;
    if (!created?.type || !created?.item) return;
    history.replaceState({}, document.title, window.location.pathname);

    // The coach's quick-action options decide whether to ask (cached settings are used when they cannot be read).
    this.coachSettingsService
      .loadConfig(true)
      .pipe(catchError(() => of(this.coachSettingsService.getConfig())))
      .subscribe((config) => {
        const quickActions = config.quickActions;
        const enabled =
          (created.type === 'workout' && quickActions.assignAfterWorkout) ||
          (created.type === 'nutrition' && quickActions.assignAfterNutrition) ||
          (created.type === 'checkin' && quickActions.assignAfterCheckIn);
        if (!enabled) return;
        this.pendingAssign = { type: created.type, item: created.item };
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
    this.error = null;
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
          this.assignmentsApi.bulkAssign(formId, { assigneeIds: [this.clientId], dueDate: this.date || null, endDate: null }),
        ),
        finalize(() => (this.saving = false)),
      )
      .subscribe({ next: () => this.done(), error: (err) => this.fail('ASSIGN_CHECK_IN_ERROR', err) });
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
