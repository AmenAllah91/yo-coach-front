import { Component, Input } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';

/** « 007 » for 7: the number of a Founding Coach, always on 3 figures at least. */
export function foundingNumber(value: number | null | undefined): string {
  return value == null ? '' : String(value).padStart(3, '0');
}

/**
 * The Founding Coach tag (2026-12-18), like Facebook's « Top fan »: a small blue seal and « Founding Coach » in blue,
 * no background, under the name; the coach's number after it in gray (« · N° 007 »). A badge only, kept for ever.
 */
@Component({
  selector: 'app-founding-badge',
  standalone: true,
  imports: [TranslateModule],
  template: `<span class="founding-tag" [class.founding-tag--small]="small" [attr.title]="'FOUNDING_COACH_HINT' | translate">
    <svg class="founding-tag__seal" viewBox="0 0 24 24" aria-hidden="true"><path fill="#1877F2" d="M12 1.5l2.6 1.9 3.2-.1 1 3 2.6 1.9-1 3 1 3-2.6 1.9-1 3-3.2-.1L12 22.5l-2.6-1.9-3.2.1-1-3-2.6-1.9 1-3-1-3L5.2 6.3l1-3 3.2.1z"/><path d="M8 12.3l2.6 2.6L16.2 9.3" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
    <span class="founding-tag__name">{{ 'FOUNDING_COACH' | translate }}</span>
    @if (number != null) {
      <span class="founding-tag__number">· {{ 'FOUNDING_NUMBER' | translate: { n: label } }}</span>
    }
  </span>`,
  styles: [`
    :host { display: inline-flex; vertical-align: middle; }
    .founding-tag {
      display: inline-flex; align-items: center; gap: 4px;
      font-size: 13px; font-weight: 600; line-height: 18px; white-space: nowrap; color: #1877f2;
    }
    .founding-tag__seal { width: 16px; height: 16px; flex: none; }
    .founding-tag__number { color: #65676b; font-weight: 500; }
    .founding-tag--small { font-size: 12px; gap: 3px; }
    .founding-tag--small .founding-tag__seal { width: 14px; height: 14px; }
  `],
})
export class FoundingBadgeComponent {
  @Input() small = false;
  /** The coach's number; null: no number shown (an invitation, not a coach yet). */
  @Input() number: number | null | undefined = null;

  get label(): string {
    return foundingNumber(this.number);
  }
}
