import { Component, EventEmitter, Input, OnChanges, OnDestroy, OnInit, Optional, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { Observable, Subscription } from 'rxjs';
import { AssistantSignalService } from '../../../service/assistant-signal.service';
import {
  ProgramAssistantChange,
  ProgramAssistantDraft,
  ProgramAssistantService,
} from '../../../service/program-assistant.service';
import { WorkoutService } from '../../../service/workout.service';
import { NutritionService } from '../../../service/nutrition.service';
import { ToastService } from '../../../service/toast.service';
import { Client } from '../../../service/client.service';
import { ModalAssignToclientComponent } from '../../clients/modal-assign-toclient/modal-assign-toclient.component';

/** One line of a change, ready to show: the sentence key, its values, and on how many days. */
export interface ChangeLine {
  key: string;
  params: Record<string, string | number>;
  days: number;
  workout: boolean;
}

const WEEKDAY_INDEX: Record<string, number> = {
  MONDAY: 1, TUESDAY: 2, WEDNESDAY: 3, THURSDAY: 4, FRIDAY: 5, SATURDAY: 6, SUNDAY: 0,
};

/** « 3 × 8 · 80 kg », « 4 × 45 s », « 20 min »: the sets in a few words (same sets → one group). */
export function setsSummary(sets: ProgramAssistantChange['sets']): string {
  if (!sets?.length) return '';
  const label = (set: NonNullable<ProgramAssistantChange['sets']>[number]) =>
    set.minutes ? `${set.minutes} min` : set.seconds ? `${set.seconds} s` : `${set.reps ?? ''}`;
  const kg = (set: NonNullable<ProgramAssistantChange['sets']>[number]) => (set.weightKg ? ` · ${set.weightKg} kg` : '');
  const parts: string[] = [];
  let i = 0;
  while (i < sets.length) {
    let j = i;
    while (j + 1 < sets.length && label(sets[j + 1]) === label(sets[i]) && kg(sets[j + 1]) === kg(sets[i])) j++;
    const count = j - i + 1;
    const one = label(sets[i]);
    parts.push((sets[i].minutes ? (count > 1 ? `${count} × ${one}` : one) : `${count} × ${one}`) + kg(sets[i]));
    i = j + 1;
  }
  return parts.join(', ');
}

/** The sentence of a change (keys AIPROG.OP_*). */
export function changeLine(change: ProgramAssistantChange): ChangeLine {
  const workout = ['REPLACE_EXERCISE', 'CHANGE_SETS', 'REMOVE_EXERCISE', 'ADD_EXERCISE'].includes(change.op);
  const params: Record<string, string | number> = {
    item: change.itemName || '—',
    newItem: change.newItemName || '—',
    sets: setsSummary(change.sets),
    grams: change.grams ? Math.round(change.grams) : '',
    place: (workout ? change.sessionName : change.mealName) || '',
  };
  let key = `AIPROG.OP_${change.op}`;
  if (change.op === 'REPLACE_EXERCISE' && change.sets?.length) key += '_SETS';
  if (change.op === 'REPLACE_FOOD' && change.grams) key += '_GRAMS';
  if (change.op === 'ADD_EXERCISE' && change.sessionName) key += '_IN';
  return { key, params, days: change.days ?? 0, workout };
}

/**
 * Programs by ChatGPT / Claude (2026-12-20), on the dashboard: what the coach's linked AI prepared. A program to assign
 * opens the usual window already filled (what changes, « Annuler »); changes to a client's program are applied on the
 * days the client has not done yet. Nothing reaches a client before the coach's click. Hidden when there is nothing.
 */
@Component({
  selector: 'app-ai-program-proposals',
  standalone: true,
  imports: [CommonModule, RouterLink, TranslateModule, FeatherModule, ModalAssignToclientComponent],
  templateUrl: './ai-program-proposals.component.html',
  styleUrls: ['./ai-program-proposals.component.scss'],
})
export class AiProgramProposalsComponent implements OnInit, OnChanges, OnDestroy {
  /** Read again when the dashboard refreshes. */
  @Input() refreshKey = 0;
  @Input() lang = 'fr';
  @Output() changed = new EventEmitter<void>();

  drafts: ProgramAssistantDraft[] = [];
  busyId: string | null = null;

  /** The assignment window, open for one ASSIGN draft. */
  assigning: { draft: ProgramAssistantDraft; program: any; clients: Client[] } | null = null;

  private loaded = false;

  constructor(
    private api: ProgramAssistantService,
    private workouts: WorkoutService,
    private nutrition: NutritionService,
    private toasts: ToastService,
    private translate: TranslateService,
    @Optional() private assistantSignals?: AssistantSignalService,
  ) {}

  private assistantSignal?: Subscription;

  ngOnInit(): void {
    this.load();
    // ChatGPT / Claude prepared a program to assign or a change (2026-12-25): the card shows it without a reload.
    this.assistantSignal = this.assistantSignals?.on('PROGRAMS').subscribe(() => this.load());
  }

  ngOnDestroy(): void {
    this.assistantSignal?.unsubscribe();
  }

  ngOnChanges(): void {
    if (this.loaded) this.load();
  }

  load(): void {
    this.api.list().subscribe({
      next: drafts => {
        this.drafts = drafts || [];
        this.loaded = true;
      },
      error: () => (this.loaded = true), // older server, or no right: nothing shown
    });
  }

  lines(draft: ProgramAssistantDraft): ChangeLine[] {
    return (draft.changes || []).map(changeLine);
  }

  /** « dans « Déjeuner » · lundi, vendredi · jusqu'au 10 janv. » for one change, or ''. */
  limits(change: ProgramAssistantChange): string {
    const parts: string[] = [];
    const place = change.op === 'ADD_EXERCISE' || change.op === 'ADD_FOOD' ? null : change.sessionName || change.mealName;
    if (place) parts.push(this.translate.instant('AIPROG.IN', { place }));
    if (change.weekdays?.length) {
      const formatter = new Intl.DateTimeFormat(this.lang, { weekday: 'long' });
      // 2026-12-20 is a Sunday: day index → a date of that weekday.
      const names = change.weekdays.map(day => formatter.format(new Date(2026, 11, 20 + (WEEKDAY_INDEX[day] ?? 0))));
      parts.push(names.join(', '));
    }
    if (change.from) parts.push(this.translate.instant('AIPROG.FROM', { date: this.date(change.from) }));
    if (change.until) parts.push(this.translate.instant('AIPROG.UNTIL', { date: this.date(change.until) }));
    return parts.join(' · ');
  }

  clientNames(draft: ProgramAssistantDraft): string {
    return draft.clients.map(client => client.name || '—').join(', ');
  }

  date(iso?: string | null): string {
    if (!iso) return '';
    const [y, m, d] = iso.split('-').map(Number);
    return new Intl.DateTimeFormat(this.lang, { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(y, m - 1, d));
  }

  /** The client's page, where the program is (workouts or nutrition tab). */
  clientLink(draft: ProgramAssistantDraft): string[] {
    return ['/clients/profil-client', draft.clients[0]?.id || ''];
  }

  /** « Voir et assigner »: the usual window, with the program, the clients and the date already chosen. */
  openAssign(draft: ProgramAssistantDraft): void {
    if (this.busyId) return;
    this.busyId = draft.id;
    const request: Observable<any> = draft.type === 'WORKOUT'
      ? this.workouts.getWorkoutById(draft.programId, true)
      : this.nutrition.getNutritionPlanById(draft.programId, true);
    request.subscribe({
      next: program => {
        this.busyId = null;
        const clients = draft.clients.map(client => ({ id: client.id, firstName: client.name || '', lastName: '' } as unknown as Client));
        this.assigning = { draft, program, clients };
      },
      error: () => {
        this.busyId = null;
        this.toasts.error(this.translate.instant('AIPROG.PROGRAM_GONE'));
      },
    });
  }

  get assigningFile(): boolean {
    const item = this.assigning?.program;
    return String(item?.workoutPlanMode || item?.nutritionPlanMode || '').toUpperCase() === 'FILE';
  }

  closeAssign(): void {
    this.assigning = null;
  }

  /** Assigned with the window: the proposal is done. */
  onAssigned(): void {
    const draft = this.assigning?.draft;
    if (!draft) return;
    this.api.remove(draft.id).subscribe({ next: () => this.dropLocal(draft.id), error: () => this.dropLocal(draft.id) });
    this.changed.emit();
  }

  apply(draft: ProgramAssistantDraft): void {
    if (this.busyId) return;
    this.busyId = draft.id;
    this.api.apply(draft.id).subscribe({
      next: result => {
        this.busyId = null;
        this.dropLocal(draft.id);
        const days = Math.max(...(result.days?.length ? result.days : [0]));
        this.toasts.success(this.translate.instant('AIPROG.APPLIED', { name: draft.clients[0]?.name || '' }),
          this.translate.instant(draft.type === 'WORKOUT' ? 'AIPROG.APPLIED_SESSIONS' : 'AIPROG.APPLIED_DAYS', { count: days }));
        this.changed.emit();
      },
      error: error => {
        this.busyId = null;
        // 2026-12-23: the server answers JSON { code, error }; older servers sent the text « CODE: message ».
        const body = error?.error;
        const text = typeof body === 'string' ? body : String(body?.detail || body?.message || body?.title || body?.error || '');
        const code = String((body && typeof body === 'object' && body.code) || text.match(/^\s*([A-Z][A-Z_]+)\s*:/)?.[1] || '');
        const has = (name: string) => code === name || text.includes(name);
        const key = has('NOTHING_TO_CHANGE') ? 'AIPROG.NOTHING_LEFT'
          : has('PROGRAM_LOCKED') ? 'ASSIGN_FLOW.LOCKED_ERROR'
          : code.endsWith('NOT_FOUND') || text.includes('NOT_FOUND') || error?.status === 404 ? 'AIPROG.PROGRAM_GONE'
          : 'AIPROG.APPLY_FAILED';
        this.toasts.error(this.translate.instant(key));
      },
    });
  }

  ignore(draft: ProgramAssistantDraft): void {
    if (this.busyId) return;
    this.busyId = draft.id;
    this.api.remove(draft.id).subscribe({
      next: () => {
        this.busyId = null;
        this.dropLocal(draft.id);
      },
      error: () => (this.busyId = null),
    });
  }

  private dropLocal(id: string): void {
    this.drafts = this.drafts.filter(draft => draft.id !== id);
  }
}
