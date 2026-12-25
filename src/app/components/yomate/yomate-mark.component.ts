import { Component, Input } from '@angular/core';

/**
 * YoMate's sign (2026-12-25): the night of the side menu lit by the logo's blue, with a spark. Used on the floating
 * button, in the chat and on the dashboard card, so YoMate is recognised everywhere.
 */
@Component({
  selector: 'app-yomate-mark',
  standalone: true,
  template: `
    <span class="ym-mark" [style.width.px]="size" [style.height.px]="size" aria-hidden="true">
      <svg viewBox="0 0 32 32" [attr.width]="size * 0.62" [attr.height]="size * 0.62">
        <path d="M16 3.5c.6 5.6 2.9 9.6 9.9 12.5-7 2.9-9.3 6.9-9.9 12.5-.6-5.6-2.9-9.6-9.9-12.5 7-2.9 9.3-6.9 9.9-12.5Z"
              fill="#fff"/>
        <circle cx="25.5" cy="6.5" r="2.2" fill="#5cc6ff"/>
      </svg>
    </span>
  `,
  styles: [`
    :host { display: inline-flex; }
    .ym-mark {
      display: inline-flex; align-items: center; justify-content: center; border-radius: 30%;
      background: radial-gradient(120% 120% at 0% 0%, rgba(31, 169, 236, .75) 0%, rgba(31, 169, 236, 0) 60%), #0b1220;
      box-shadow: inset 0 0 0 1px rgba(120, 190, 255, .35), 0 4px 14px rgba(24, 170, 232, .28);
    }
  `],
})
export class YoMateMarkComponent {
  @Input() size = 36;
}
