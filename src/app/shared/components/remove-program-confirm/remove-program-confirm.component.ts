import { Component, EventEmitter, HostListener, Input, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { OverviewItem, ProgramKind, isNothingToStopError } from '@shared/models/program-schedule';
import { ProgramScheduleService } from 'app/service/program-schedule.service';
import { ToastService } from 'app/service/toast.service';

/**
 * « Retirer » a client program (backlog-programmes.md P10): always asked, short, with the dates that leave the calendar
 * (2026-12-29: the coach sees at once it is the right one). A program the client already followed (a session done, a
 * nutrition day logged) is not removed (its history stays): « Arrêter aujourd'hui » instead, what the client did stays,
 * the days to come go, « Annuler » 15 s. A finished or stopped one only says it stays in the history.
 */
@Component({
  selector: 'app-remove-program-confirm',
  standalone: true,
  imports: [CommonModule, TranslateModule, FeatherModule],
  template: `
    <div class="rp-backdrop" (click)="cancel()">
      <div class="rp" role="alertdialog" aria-modal="true" aria-labelledby="rp-title" (click)="$event.stopPropagation()">
        <ng-container *ngIf="blocked; else removable">
          <!-- Followed and still going: « Arrêter aujourd'hui » (2026-12-29), its history stays. -->
          <ng-container *ngIf="stoppable; else finished">
            <span class="rp-icon" aria-hidden="true"><i-feather name="stop-circle"></i-feather></span>
            <h3 class="rp-title" id="rp-title">{{ 'CLIENT_PROGRAMS.STOP_TITLE' | translate: { name: item?.name || '' } }}</h3>
            <p class="rp-text">
              {{ blockedKey | translate: { count: lost } }}
              {{ (kind === 'WORKOUT' ? 'CLIENT_PROGRAMS.STOP_TEXT_WORKOUT' : 'CLIENT_PROGRAMS.STOP_TEXT_NUTRITION') | translate }}
            </p>
            <div class="rp-actions">
              <button type="button" class="rp-btn rp-btn--ghost" (click)="cancel()" [disabled]="stopping">{{ 'CLIENT_PROGRAMS.CANCEL' | translate }}</button>
              <button data-guide="program.remove-confirm" type="button" class="rp-btn rp-btn--danger" (click)="stop()" [disabled]="stopping">
                <span class="rp-spinner" *ngIf="stopping" aria-hidden="true"></span>{{ 'CLIENT_PROGRAMS.STOP_CONFIRM' | translate }}
              </button>
            </div>
          </ng-container>
          <!-- Finished or already stopped: nothing to remove nor stop, it stays in the history. -->
          <ng-template #finished>
            <span class="rp-icon rp-icon--info" aria-hidden="true"><i-feather name="lock"></i-feather></span>
            <h3 class="rp-title" id="rp-title">{{ 'CLIENT_PROGRAMS.REMOVE_BLOCKED_TITLE' | translate: { name: item?.name || '' } }}</h3>
            <p class="rp-loss rp-loss--info">
              <i-feather name="info" class="rp-ico"></i-feather>
              <span>{{ blockedKey | translate: { count: lost } }}</span>
            </p>
            <div class="rp-actions">
              <button type="button" class="rp-btn rp-btn--ghost" (click)="cancel()">{{ 'CLOSE' | translate }}</button>
            </div>
          </ng-template>
        </ng-container>
        <ng-template #removable>
          <span class="rp-icon" aria-hidden="true"><i-feather name="trash-2"></i-feather></span>
          <h3 class="rp-title" id="rp-title">{{ 'CLIENT_PROGRAMS.REMOVE_TITLE' | translate: { name: item?.name || '' } }}</h3>
          <p class="rp-text">{{ removeText }}</p>
          <p class="rp-note">{{ 'CLIENT_PROGRAMS.REMOVE_LIBRARY' | translate }}</p>
          <div class="rp-actions">
            <button type="button" class="rp-btn rp-btn--ghost" (click)="cancel()" [disabled]="busy">{{ 'CLIENT_PROGRAMS.CANCEL' | translate }}</button>
            <button data-guide="program.remove-confirm" type="button" class="rp-btn rp-btn--danger" (click)="confirmed.emit()" [disabled]="busy">
              <span class="rp-spinner" *ngIf="busy" aria-hidden="true"></span>{{ 'CLIENT_PROGRAMS.REMOVE_CONFIRM' | translate }}
            </button>
          </div>
        </ng-template>
      </div>
    </div>
  `,
  styles: [`
    .rp-backdrop { position: fixed; inset: 0; z-index: 1300; display: grid; place-items: center; padding: 16px; background: rgba(4, 11, 22, 0.55); backdrop-filter: blur(3px); -webkit-backdrop-filter: blur(3px); }
    .rp { width: min(440px, 100%); display: grid; gap: 12px; padding: 24px; border-radius: 18px; background: light-dark(#fff, #121e32); box-shadow: 0 24px 64px rgba(4, 11, 22, 0.35), 0 0 0 1px light-dark(rgba(15, 23, 42, 0.06), rgba(120, 190, 255, 0.12)); color: light-dark(#0f172a, #e8ecf6); }
    .rp-icon { display: grid; place-items: center; width: 46px; height: 46px; border-radius: 13px; background: light-dark(#ffe4e8, #3d1a22); color: light-dark(#e11d48, #ff6b81); box-shadow: inset 0 0 0 1px light-dark(rgba(225, 29, 72, .14), rgba(255, 107, 129, .22)); }
    .rp-icon--info { background: light-dark(#e0f2fe, #1e3442); color: light-dark(#0369a1, #7cc4ec); }
    .rp-icon ::ng-deep svg { width: 20px; height: 20px; }
    .rp-title { margin: 4px 0 0; font-size: 18px; font-weight: 650; letter-spacing: -0.01em; }
    .rp-text, .rp-note { margin: 0; font-size: 14px; color: light-dark(#475569, #bfc5ce); line-height: 1.5; }
    .rp-note { font-size: 13px; color: light-dark(#64748b, #a5abb4); }
    .rp-loss { display: flex; gap: 8px; margin: 2px 0; padding: 10px 12px; border-radius: 10px; background: light-dark(#fef2f2, #3c2829); color: light-dark(#991b1b, #ffa096); font-size: 14px; line-height: 1.45; }
    .rp-loss--info { background: light-dark(#f0f9ff, #1e3442); color: light-dark(#075985, #a8d8f5); }
    .rp-loss--none { background: light-dark(#f0fdf4, #1e3325); color: light-dark(#166534, #88d29a); }
    .rp-ico { width: 16px; height: 16px; flex-shrink: 0; margin-top: 1px; }
    .rp-ico ::ng-deep svg { width: 16px; height: 16px; }
    .rp-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px; }
    .rp-btn { display: inline-flex; align-items: center; gap: 8px; min-height: 42px; padding: 0 20px; border-radius: 11px; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; }
    .rp-btn:disabled { opacity: 0.6; cursor: not-allowed; }
    .rp-btn--ghost { border: 1px solid light-dark(#e2e8f0, #24344c); background: light-dark(#fff, #121e32); color: light-dark(#0f172a, #e8ecf6); }
    /* Red button « Rouge électrique » (2026-12-28), the same in every delete window of the site: --yc-btn-danger* in src/styles.scss. */
    .rp-btn--danger { border: 0; background: var(--yc-btn-danger); color: #fff; text-shadow: 0 1px 1px rgba(120, 0, 20, 0.35); box-shadow: var(--yc-btn-danger-shadow); transition: box-shadow .18s ease, background .18s ease; }
    .rp-btn--danger:hover:not(:disabled), .rp-btn--danger:focus-visible { background: var(--yc-btn-danger-hover); box-shadow: var(--yc-btn-danger-shadow-hover); }
    .rp-btn--danger:active:not(:disabled) { box-shadow: var(--yc-btn-danger-shadow-active); }
    .rp-spinner { width: 14px; height: 14px; border-radius: 50%; border: 2px solid rgba(255, 255, 255, 0.4); border-top-color: #fff; animation: rp-spin 0.8s linear infinite; }
    @keyframes rp-spin { to { transform: rotate(360deg); } }
  `],
})
export class RemoveProgramConfirmComponent {
  @Input() item: OverviewItem | null = null;
  @Input() kind: ProgramKind = 'WORKOUT';
  @Input() clientName = '';
  @Input() busy = false;
  @Output() confirmed = new EventEmitter<void>();
  /** The window closes: « Annuler », Échap, or the program was stopped (the calendar and the tabs read it again). */
  @Output() cancelled = new EventEmitter<void>();
  /** « Arrêter aujourd'hui » done (2026-12-30: the program editor then goes back to the client's profile); `cancelled` follows. */
  @Output() stopped = new EventEmitter<void>();

  private readonly schedule = inject(ProgramScheduleService);
  private readonly translate = inject(TranslateService);
  private readonly toast = inject(ToastService);

  /** « Arrêter aujourd'hui » is being sent. */
  stopping = false;

  /** The days the client did (a file program: the days the client marked done). */
  get lost(): number {
    return this.item?.doneDays || 0;
  }

  /**
   * A program the client already followed (sessions done, nutrition days logged; app or file program): the server
   * refuses to remove it, its history stays (PROGRAM_HAS_ACTIVITY).
   */
  get blocked(): boolean {
    return this.lost > 0;
  }

  /** Still going or to come: it can be stopped today. A finished or stopped one cannot (it is read only). */
  get stoppable(): boolean {
    return !!this.item && this.item.status !== 'FINISHED' && !this.item.stoppedAt;
  }

  get blockedKey(): string {
    const kind = this.kind === 'WORKOUT' ? 'WORKOUT' : 'NUTRITION';
    return this.lost === 1 ? `CLIENT_PROGRAMS.REMOVE_BLOCKED_ONE_${kind}` : `CLIENT_PROGRAMS.REMOVE_BLOCKED_${kind}`;
  }

  /** « Il disparaît du calendrier de Sami : du lun. 5 janv. au dim. 1 févr. » (without dates: without them). */
  get removeText(): string {
    const start = this.item?.startDate;
    const end = this.item?.stoppedAt || this.item?.endDate;
    if (!start || !end) return this.translate.instant('CLIENT_PROGRAMS.REMOVE_TEXT', { client: this.clientName });
    return this.translate.instant('CLIENT_PROGRAMS.REMOVE_DATES', {
      client: this.clientName,
      start: this.schedule.formatDate(start),
      end: this.schedule.formatDate(end),
    });
  }

  stop(): void {
    const item = this.item;
    if (!item || this.stopping) return;
    this.stopping = true;
    this.schedule.stop(this.kind, item.id).subscribe({
      next: (result) => {
        this.stopping = false;
        // « Annuler » 15 s; the calendar and the client's tabs read the program again.
        this.schedule.announceCalendarChange(result?.undoId || null,
          this.translate.instant('CLIENT_PROGRAMS.STOPPED', { name: item.name || '' }));
        this.stopped.emit();
        this.cancelled.emit();
      },
      error: (error) => {
        this.stopping = false;
        if (isNothingToStopError(error)) {
          this.toast.show({ type: 'warning', title: this.translate.instant('CLIENT_PROGRAMS.STOP_NOTHING') });
          this.schedule.changed$.next();
          this.cancelled.emit();
          return;
        }
        this.toast.show({ type: 'error', title: this.translate.instant('CLIENT_PROGRAMS.STOP_FAILED') });
      },
    });
  }

  @HostListener('document:keydown.escape')
  cancel(): void {
    if (!this.busy && !this.stopping) this.cancelled.emit();
  }
}
