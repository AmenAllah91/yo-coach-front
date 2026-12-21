import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';

/** « Tous / Mes aliments » on the coach's food page (used since 2026-12-09). */
@Component({
  selector: 'app-food-toggle',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  template: `
    <div class="toggle-switch" role="group" [attr.aria-label]="'FOODS_FILTER_LABEL' | translate">
      <button
        type="button"
        class="toggle-option"
        [class.active]="!customOnly"
        [attr.aria-pressed]="!customOnly"
        (click)="onToggle(false)">
        {{ 'FOODS_FILTER_ALL' | translate }}
      </button>
      <button
        type="button"
        class="toggle-option"
        [class.active]="customOnly"
        [attr.aria-pressed]="customOnly"
        (click)="onToggle(true)">
        {{ 'FOODS_FILTER_MINE' | translate }}
      </button>
    </div>
  `,
  styles: [`
    :host {
      display: inline-flex;
    }

    .toggle-switch {
      display: flex;
      background: light-dark(#f1f5f9, #171a1e);
      border-radius: 8px;
      padding: 4px;
      border: 1px solid light-dark(#e2e8f0, #363a40);
    }

    .toggle-option {
      padding: 8px 14px;
      border: none;
      background: transparent;
      border-radius: 6px;
      cursor: pointer;
      font-size: 14px;
      font-weight: 600;
      white-space: nowrap;
      color: light-dark(#64748b, #a3abb2);
      transition: background 0.2s, color 0.2s;

      &:hover {
        color: light-dark(#334155, #c2cad2);
      }

      &.active {
        background: light-dark(#fff, #2a3038);
        color: light-dark(#0f172a, #f1f5f9);
        box-shadow: 0 1px 3px rgba(15, 23, 42, 0.12);
      }
    }
  `]
})
export class FoodToggleComponent {
  @Input() customOnly = false;
  @Output() toggleChange = new EventEmitter<boolean>();

  onToggle(customOnly: boolean) {
    if (customOnly === this.customOnly) return;
    this.customOnly = customOnly;
    this.toggleChange.emit(customOnly);
  }
}
