import { Component, Input } from '@angular/core';

/**
 * YoMate's face (2026-12-26): the fennec drawn for YoMate (head only). Used on the floating button, in the chat
 * and on the dashboard card, so YoMate is recognised everywhere. `full` shows the whole fennec waving hello
 * (welcome of the chat, dashboard card); `size` is then its height.
 */
@Component({
  selector: 'app-yomate-mark',
  standalone: true,
  template: `
    <img class="ym-face" [class.ym-face--full]="full" [class.ym-face--live]="live"
         [src]="full ? 'assets/images/yomate/fennec-hello.webp' : 'assets/images/yomate/fennec-head.webp'"
         [style.width.px]="size" [style.height.px]="size" alt="" aria-hidden="true" draggable="false" />
  `,
  styles: [`
    :host { display: inline-flex; flex: none; }
    .ym-face {
      display: block; object-fit: contain; user-select: none;
      filter: drop-shadow(0 2px 4px rgba(11, 18, 32, .22));
    }
    .ym-face--full { filter: drop-shadow(0 10px 18px rgba(24, 170, 232, .28)); }
    /* A light, slow float: YoMate is here and ready. */
    .ym-face--live { animation: ym-float 3.6s ease-in-out infinite; transform-origin: 50% 100%; }
    @keyframes ym-float {
      0%, 100% { transform: translateY(0) rotate(0deg); }
      50% { transform: translateY(-4px) rotate(-1.5deg); }
    }
    @media (prefers-reduced-motion: reduce) { .ym-face--live { animation: none; } }
  `],
})
export class YoMateMarkComponent {
  @Input() size = 36;
  /** The whole fennec, waving hello, instead of the head. */
  @Input() full = false;
  /** Gently floats (welcome, card, « YoMate is writing »). */
  @Input() live = false;
}
