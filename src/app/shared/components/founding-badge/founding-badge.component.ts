import { Component, Input } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';

/**
 * The Founding Coach badge (2026-12-18): a gold pill with a star. A badge only (no price change), given by an
 * invitation code ticked « Founding Coach » or by an admin, kept for ever.
 */
@Component({
  selector: 'app-founding-badge',
  standalone: true,
  imports: [TranslateModule, FeatherModule],
  template: `<span class="founding-badge" [class.founding-badge--small]="small" [attr.title]="'FOUNDING_COACH_HINT' | translate"><i-feather name="star"></i-feather>{{ 'FOUNDING_COACH' | translate }}</span>`,
  styles: [`
    :host { display: inline-flex; vertical-align: middle; }
    .founding-badge {
      display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 999px;
      background: #fdf3d7; color: #8a5a00; border: 1px solid #f0d58a;
      font-size: 12px; font-weight: 600; line-height: 18px; white-space: nowrap;
    }
    .founding-badge i-feather { width: 12px; height: 12px; display: inline-flex; }
    .founding-badge i-feather ::ng-deep svg { width: 12px; height: 12px; fill: currentColor; }
    .founding-badge--small { padding: 0 6px; font-size: 11px; line-height: 16px; }
  `],
})
export class FoundingBadgeComponent {
  @Input() small = false;
}
