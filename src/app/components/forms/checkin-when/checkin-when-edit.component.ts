import { Component, EventEmitter, Input, OnChanges, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { ClientScheduleItemDto } from '../../../models/client-schedule.model';
import { FormsApiService } from '../services/forms-api.service';
import { CheckinWhenComponent } from './checkin-when.component';
import { CheckinWhen, defaultWhen, whenError, whenFromSchedule, whenRequest } from './checkin-when';

/**
 * « Modifier » a planned check-in (2026-12-22): the same « Quand ? » as when it was sent, filled with its answer.
 * Only this client's send changes (CE PUT /client-schedules/client-schedule-items/{id}).
 */
@Component({
  selector: 'app-checkin-when-edit',
  standalone: true,
  imports: [CommonModule, TranslateModule, CheckinWhenComponent],
  template: `
    <div class="cwe-backdrop" *ngIf="item" (click)="close()">
      <div class="cwe" role="dialog" aria-modal="true" [attr.aria-label]="'CIWHEN.MODIFY_TITLE' | translate"
           (click)="$event.stopPropagation()">
        <h2 class="cwe__title">{{ item.formTitle }}</h2>
        <app-checkin-when [when]="when" [who]="who" [title]="item.formTitle" [showErrors]="true"
                          [paused]="paused" [clientTimeZone]="item.timeZone"
                          (whenChange)="when = $event"></app-checkin-when>
        <div class="cwe__actions">
          <button type="button" class="cwe__btn cwe__btn--ghost" [disabled]="saving" (click)="close()">
            {{ 'CANCEL' | translate }}
          </button>
          <button type="button" class="cwe__btn" [disabled]="saving || !!error" (click)="save()">
            {{ 'CIWHEN.SAVE' | translate }}
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .cwe-backdrop { position: fixed; inset: 0; z-index: 1300; display: grid; place-items: center; padding: 16px; background: rgba(15, 23, 42, .45); }
    .cwe {
      width: min(520px, 100%); max-height: calc(100vh - 32px); overflow: auto; display: grid; gap: 16px; padding: 22px;
      border-radius: 14px; background: light-dark(#fff, #16191c); color: light-dark(#0f172a, #e8ecf6);
      box-shadow: 0 20px 50px rgba(15, 23, 42, .25);
    }
    .cwe__title { margin: 0; font-size: 18px; font-weight: 700; }
    .cwe__actions { display: flex; justify-content: flex-end; gap: 10px; }
    .cwe__btn {
      height: 40px; padding: 0 18px; border-radius: 8px; border: 0; cursor: pointer; font: inherit; font-weight: 700;
      background: #2563eb; color: #fff;
    }
    .cwe__btn:disabled { opacity: .5; cursor: not-allowed; }
    .cwe__btn--ghost { background: transparent; color: inherit; border: 1px solid light-dark(#cbd5e1, #3a4149); }
  `],
})
export class CheckinWhenEditComponent implements OnChanges {
  /** The send to change; null: closed. */
  @Input() item: ClientScheduleItemDto | null = null;
  /** The client's first name. */
  @Input() who = '';
  /** Sends on hold (2026-12-22). */
  @Input() paused = false;
  @Output() closed = new EventEmitter<void>();
  @Output() saved = new EventEmitter<void>();

  when: CheckinWhen = defaultWhen();
  saving = false;

  constructor(private formsApi: FormsApiService, private toastr: ToastrService, private translate: TranslateService) {}

  ngOnChanges(): void {
    if (!this.item) return;
    const repeats = !!this.item.schedule?.frequency && this.item.source !== 'ONE_TIME';
    this.when = whenFromSchedule(repeats ? this.item.schedule : null, this.item.dueAt, new Date(), this.item.timeZone);
  }

  get error(): string | null {
    return whenError(this.when);
  }

  close(): void {
    if (!this.saving) this.closed.emit();
  }

  save(): void {
    if (!this.item || this.saving || this.error) return;
    this.saving = true;
    this.formsApi.changeClientScheduleItem(this.item.id, whenRequest(this.when)).subscribe({
      next: () => {
        this.saving = false;
        this.toastr.success(this.translate.instant('CIWHEN.SAVED'));
        this.saved.emit();
      },
      error: () => {
        this.saving = false;
        this.toastr.error(this.translate.instant('CIWHEN.SAVE_FAILED'));
      },
    });
  }
}
