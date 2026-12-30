import { Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { Observable } from 'rxjs';
import { DeleteDialogComponent } from '@shared/components/delete-dialog/delete-dialog.component';
import { RemoveProgramConfirmComponent } from '@shared/components/remove-program-confirm/remove-program-confirm.component';
import { OverviewItem, ProgramKind, isHasActivityError, todayIso } from '@shared/models/program-schedule';
import { ProgramScheduleService } from 'app/service/program-schedule.service';
import { ToastService } from 'app/service/toast.service';

/** What « Supprimer ce plan » / « Retirer ce plan » works on (opened from « Modifier » of an editor, 2026-12-30). */
export interface PlanDeleteRequest {
  kind: ProgramKind;
  id: string;
  name: string;
  /** A client's own plan: « Retirer ce plan » (« Arrêter aujourd'hui » once the client followed it). Null: the library. */
  client: { name: string; item: OverviewItem } | null;
  /** « Vos clients gardent leur copie » in the window (a library program). */
  keepsCopies?: boolean;
  /** Sends the delete; the server keeps a plan the client followed (409 PROGRAM_HAS_ACTIVITY). */
  send: () => Observable<unknown>;
}

/** Deleted from the library, removed from the client, or stopped today: the editor is left. */
export type PlanGone = 'deleted' | 'removed' | 'stopped';

/** The client's plan as the « Retirer » window needs it, read in the editor (its dates, the days the client followed). */
export function clientPlanItem(plan: {
  id: string;
  name: string;
  startDate: string | null | undefined;
  endDate: string | null | undefined;
  stoppedAt: string | null | undefined;
  totalDays: number;
  doneDays: number;
}, today = todayIso()): OverviewItem {
  const start = plan.startDate || '';
  const end = plan.endDate || null;
  return {
    id: plan.id,
    name: plan.name,
    startDate: start,
    endDate: end,
    stoppedAt: plan.stoppedAt || null,
    file: false,
    fileKind: null,
    totalDays: plan.totalDays,
    readyDays: plan.totalDays,
    doneDays: plan.doneDays,
    weeks: Math.ceil(plan.totalDays / 7),
    status: end && end < today ? 'FINISHED' : start > today ? 'UPCOMING' : 'CURRENT',
  };
}

/**
 * The windows of « Supprimer ce plan » / « Retirer ce plan » at the bottom of « Modifier » (2026-12-30: the coach could
 * not find how to delete a plan from its own screen). The library: the site's delete window, as in the list. A client's
 * plan: the window of the client's tabs (« Arrêter aujourd'hui » once followed). The messages are said here.
 */
@Component({
  selector: 'app-plan-delete-dialogs',
  standalone: true,
  imports: [CommonModule, TranslateModule, FeatherModule, DeleteDialogComponent, RemoveProgramConfirmComponent],
  template: `
    <app-delete-dialog
      *ngIf="request && !request.client"
      [title]="(request.kind === 'WORKOUT' ? 'DELETE_PROGRAM' : 'DELETE_NUTRITION_PLAN') | translate"
      [text]="(request.kind === 'WORKOUT' ? 'DELETE_PROGRAM_CONFIRMATION' : 'DELETE_NUTRITION_PLAN_CONFIRMATION') | translate: { name: request.name }"
      [busy]="busy"
      [busyLabel]="'DELETING' | translate"
      (confirmed)="deleteFromLibrary()"
      (cancelled)="close()"
    >
      <p class="pdd-keep" *ngIf="request.keepsCopies">
        <i-feather name="users" aria-hidden="true"></i-feather>
        {{ 'DELETE_PROGRAM_CLIENTS_KEEP_COPY' | translate }}
      </p>
    </app-delete-dialog>
    <app-remove-program-confirm
      *ngIf="request?.client as client"
      [item]="client.item"
      [kind]="request!.kind"
      [clientName]="client.name"
      [busy]="busy"
      (confirmed)="removeFromClient()"
      (stopped)="gone.emit('stopped')"
      (cancelled)="close()"
    ></app-remove-program-confirm>
  `,
  styles: [`
    .pdd-keep { display: flex; align-items: center; gap: 8px; margin: 0; padding: 10px 12px; border-radius: 10px;
      background: light-dark(#ecfdf5, #12302a); color: light-dark(#047857, #64c59d); font-size: 13px; font-weight: 600; }
    .pdd-keep i-feather { flex: 0 0 auto; width: 16px; height: 16px; }
  `],
})
export class PlanDeleteDialogsComponent {
  @Input() request: PlanDeleteRequest | null = null;
  /** « Annuler », Échap, or a removal the server refused: the editor stays. */
  @Output() closed = new EventEmitter<void>();
  @Output() gone = new EventEmitter<PlanGone>();

  busy = false;

  private readonly translate = inject(TranslateService);
  private readonly toast = inject(ToastService);
  private readonly schedule = inject(ProgramScheduleService);

  close(): void {
    if (!this.busy) this.closed.emit();
  }

  /** Refused: the server's message shows (the interceptor), the window stays open (try again or cancel). */
  deleteFromLibrary(): void {
    const request = this.request;
    if (!request || this.busy) return;
    this.busy = true;
    request.send().subscribe({
      next: () => {
        this.busy = false;
        this.toast.success(this.translate.instant('PROGRAM_DELETED'));
        this.gone.emit('deleted');
      },
      error: () => (this.busy = false),
    });
  }

  removeFromClient(): void {
    const request = this.request;
    if (!request?.client || this.busy) return;
    this.busy = true;
    request.send().subscribe({
      next: () => {
        this.busy = false;
        this.toast.show({ type: 'success', title: this.translate.instant('CLIENT_PROGRAMS.REMOVED') });
        this.schedule.changed$.next();
        this.gone.emit('removed');
      },
      error: (error) => {
        this.busy = false;
        // The client followed it meanwhile: the server keeps it (its history), and the message says so.
        if (isHasActivityError(error)) {
          this.toast.show({
            type: 'warning',
            title: this.translate.instant(request.kind === 'WORKOUT' ? 'CLIENT_PROGRAMS.REMOVE_HAS_ACTIVITY' : 'CLIENT_PROGRAMS.REMOVE_HAS_ACTIVITY_NUTRITION'),
            duration: 10000,
          });
          this.closed.emit();
          return;
        }
        this.toast.show({ type: 'error', title: this.translate.instant('CLIENT_PROGRAMS.REMOVE_FAILED') });
      },
    });
  }
}
