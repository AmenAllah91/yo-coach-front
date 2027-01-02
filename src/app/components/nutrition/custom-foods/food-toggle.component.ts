import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';

/**
 * « Tous / Mes aliments » on the coach's food page (used since 2026-12-09). When a team shares the library
 * (2026-12-24): « Tous / De l'équipe / Les miens ».
 */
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
        [class.active]="customOnly && !(team && mine)"
        [attr.aria-pressed]="customOnly && !(team && mine)"
        (click)="onToggle(true)">
        {{ (team ? 'TEAM_LIBRARY.TEAM' : 'FOODS_FILTER_MINE') | translate }}
      </button>
      <button
        *ngIf="team"
        type="button"
        class="toggle-option"
        [class.active]="customOnly && mine"
        [attr.aria-pressed]="customOnly && mine"
        (click)="onMine()">
        {{ 'TEAM_LIBRARY.MINE' | translate }}
      </button>
    </div>
  `,
  styles: [`
    :host {
      display: inline-flex;
    }

    .toggle-switch {
      display: flex;
      box-sizing: border-box;
      height: 44px;
      background: light-dark(#f1f5f9, #101829);
      border-radius: 8px;
      padding: 4px;
      border: 1px solid light-dark(#e2e8f0, #233758);
    }

    .toggle-option {
      padding: 0 14px;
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
        background: light-dark(#fff, #1d2d4a);
        color: light-dark(#0f172a, #f1f5f9);
        box-shadow: 0 1px 3px rgba(15, 23, 42, 0.12);
      }
    }
  `]
})
export class FoodToggleComponent {
  @Input() customOnly = false;
  /** Several people write in the library. */
  @Input() team = false;
  /** With customOnly, in a team: only the ones I made. */
  @Input() mine = false;
  @Output() toggleChange = new EventEmitter<boolean>();
  @Output() mineChange = new EventEmitter<boolean>();

  onToggle(customOnly: boolean) {
    if (customOnly === this.customOnly && !(this.team && this.mine)) return;
    this.customOnly = customOnly;
    if (this.mine) {
      this.mine = false;
      this.mineChange.emit(false);
    }
    this.toggleChange.emit(customOnly);
  }

  onMine() {
    if (this.customOnly && this.mine) return;
    this.customOnly = true;
    this.mine = true;
    this.mineChange.emit(true);
    this.toggleChange.emit(true);
  }
}
