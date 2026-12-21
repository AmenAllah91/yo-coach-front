import { Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FeatherModule } from 'angular-feather';
import { TranslateService } from '@ngx-translate/core';
import { pickText } from '@shared/i18n/app-lang';

/**
 * « Liste | Calendrier »: the two ways to see a program, in the editor's toolbar. In its own file with its own
 * stylesheet: next to the day-window bars, the build gave it their styles and the switch lost its frame.
 */
@Component({
  selector: 'app-view-switch',
  standalone: true,
  imports: [CommonModule, FeatherModule],
  template: `
    <div class="vs" role="group" [attr.aria-label]="ht('Display', 'Affichage')">
      <button type="button" class="vs__btn" [class.is-on]="mode === 'list'" [attr.aria-pressed]="mode === 'list'" (click)="pick('list')" [title]="ht('List', 'Liste')">
        <i-feather name="list" class="vs__ico"></i-feather><span class="vs__label">{{ ht('List', 'Liste') }}</span>
      </button>
      <button type="button" class="vs__btn" [class.is-on]="mode === 'calendar'" [attr.aria-pressed]="mode === 'calendar'" (click)="pick('calendar')" [title]="ht('Calendar', 'Calendrier')">
        <i-feather name="calendar" class="vs__ico"></i-feather><span class="vs__label">{{ ht('Calendar', 'Calendrier') }}</span>
      </button>
    </div>
  `,
  styleUrls: ['./view-switch.component.scss'],
})
export class ViewSwitchComponent {
  @Input() mode: 'list' | 'calendar' = 'list';
  @Output() modeChange = new EventEmitter<'list' | 'calendar'>();
  private readonly translate = inject(TranslateService);
  ht(en: string, fr: string): string { return pickText(this.translate.currentLang, en, fr); }
  pick(mode: 'list' | 'calendar'): void {
    if (mode !== this.mode) this.modeChange.emit(mode);
  }
}
