import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { UntilChoice, untilError } from '../checkin-until';

let nextId = 0;

/**
 * « Jusqu'au [date] ☐ Sans fin » for a check-in that repeats (2026-12-09), in every window that assigns one: the list
 * of the templates, the client file and « L'assigner ? » after creating it.
 */
@Component({
  selector: 'app-checkin-until-field',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  template: `
    <div class="cu" role="group" [attr.aria-labelledby]="id + '-label'">
      <label class="cu__label" [id]="id + '-label'" [for]="id + '-date'">{{ 'CHECKIN_UNTIL_LABEL' | translate }}</label>
      <div class="cu__row">
        <input
          class="cu__date"
          type="date"
          [id]="id + '-date'"
          [min]="today"
          [value]="choice.noEnd ? '' : choice.until"
          [disabled]="choice.noEnd"
          [class.is-invalid]="showErrors && !!error"
          (input)="setUntil($any($event.target).value)"
        />
        <label class="cu__noend">
          <input type="checkbox" [checked]="choice.noEnd" (change)="setNoEnd($any($event.target).checked)" />
          <span>{{ 'CHECKIN_UNTIL_NO_END' | translate }}</span>
        </label>
      </div>
      <p class="cu__hint">{{ (choice.noEnd ? 'CHECKIN_UNTIL_NO_END_HINT' : 'CHECKIN_UNTIL_DATE_HINT') | translate }}</p>
      <p class="cu__error" role="alert" *ngIf="showErrors && error">{{ error | translate }}</p>
    </div>
  `,
  styles: [`
    .cu { display: grid; gap: 6px; }
    .cu__label { font-size: 13px; font-weight: 700; color: light-dark(#0f172a, #e8ecf6); }
    .cu__row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; }
    .cu__date {
      min-width: 0; height: 40px; padding: 0 10px;
      border: 1px solid light-dark(#cbd5e1, #3a4149); border-radius: 8px;
      background: light-dark(#fff, #1d2125); color: inherit; font: inherit;
    }
    .cu__date:disabled { opacity: .5; cursor: not-allowed; }
    .cu__date.is-invalid { border-color: #dc2626; }
    .cu__noend { display: inline-flex; align-items: center; gap: 7px; font-size: 14px; font-weight: 600; cursor: pointer; }
    .cu__noend input { width: 17px; height: 17px; margin: 0; accent-color: #2563eb; cursor: pointer; }
    .cu__hint { margin: 0; font-size: 12px; line-height: 1.4; color: light-dark(#64748b, #a5abb4); }
    .cu__error { margin: 0; font-size: 12px; font-weight: 600; color: light-dark(#b91c1c, #ff8a7d); }
  `],
})
export class CheckinUntilFieldComponent {
  readonly id = `checkin-until-${++nextId}`;

  @Input() choice: UntilChoice = { noEnd: true, until: '' };
  /** yyyy-mm-dd: no earlier day can be picked. */
  @Input() today = '';
  /** Show what is missing (after a click on the button). */
  @Input() showErrors = false;
  @Output() choiceChange = new EventEmitter<UntilChoice>();

  get error(): string | null {
    return untilError(this.choice, this.today);
  }

  setNoEnd(noEnd: boolean): void {
    this.emit({ ...this.choice, noEnd });
  }

  setUntil(until: string): void {
    this.emit({ ...this.choice, until });
  }

  private emit(choice: UntilChoice): void {
    this.choice = choice;
    this.choiceChange.emit(choice);
  }
}
