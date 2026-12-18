import { Component, Input } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';

/** « 007 » for 7: the number of a Founding Coach, always on 3 figures at least. */
export function foundingNumber(value: number | null | undefined): string {
  return value == null ? '' : String(value).padStart(3, '0');
}

/**
 * The Founding Coach badge (2026-12-18), « violet royal »: deep violet, gold seal with a gem, and the coach's own
 * number (N° 007), like a limited edition. A badge only (no price change), kept for ever.
 */
@Component({
  selector: 'app-founding-badge',
  standalone: true,
  imports: [TranslateModule],
  template: `<span class="founding-badge" [class.founding-badge--small]="small" [attr.title]="'FOUNDING_COACH_HINT' | translate">
    <span class="founding-badge__seal" aria-hidden="true">
      <svg viewBox="0 0 24 24"><path d="M6.5 3h11l4 5.5L12 21 2.5 8.5 6.5 3Zm1 2-2.4 3.3h4.1L7.5 5Zm9 0-1.7 3.3h4.1L16.5 5Zm-6.9 0 1.6 3.3h1.6L14.4 5H9.6Zm-4.5 5.3 5.4 7.1-1.9-7.1H5.1Zm5.6 0L12 15.6l1.3-5.3h-2.6Zm4.6 0-1.9 7.1 5.4-7.1h-3.5Z"/></svg>
    </span>
    <span class="founding-badge__name">{{ 'FOUNDING_COACH' | translate }}</span>
    @if (number != null) {
      <span class="founding-badge__number">{{ 'FOUNDING_NUMBER' | translate: { n: label } }}</span>
    }
  </span>`,
  styles: [`
    :host { display: inline-flex; vertical-align: middle; }
    .founding-badge {
      display: inline-flex; align-items: center; gap: 7px; padding: 3px 11px 3px 4px; border-radius: 999px;
      background: #2b1d6b; color: #f3d27a; border: 1px solid #6a4fd8;
      font-size: 11px; font-weight: 700; letter-spacing: 1.2px; line-height: 18px; white-space: nowrap;
    }
    .founding-badge__seal {
      display: inline-flex; align-items: center; justify-content: center; flex: none;
      width: 20px; height: 20px; border-radius: 50%; background: #f3d27a; color: #2b1d6b;
    }
    .founding-badge__seal svg { width: 13px; height: 13px; fill: currentColor; }
    .founding-badge__name { text-transform: uppercase; }
    .founding-badge__number {
      padding-inline-start: 7px; border-inline-start: 1px solid #5a47a8; color: #fff; letter-spacing: 0.4px;
    }
    .founding-badge--small { gap: 5px; padding: 1px 8px 1px 2px; font-size: 10px; letter-spacing: 1px; line-height: 16px; }
    .founding-badge--small .founding-badge__seal { width: 16px; height: 16px; }
    .founding-badge--small .founding-badge__seal svg { width: 10px; height: 10px; }
    .founding-badge--small .founding-badge__number { padding-inline-start: 5px; }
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
