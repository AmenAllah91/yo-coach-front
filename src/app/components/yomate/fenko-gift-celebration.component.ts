import { Component, OnInit, inject } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { YoMateGift, YoMateService } from 'app/service/yomate.service';
import { YoMateMarkComponent } from './yomate-mark.component';

const CONFETTI = Array.from({ length: 34 }, (_, i) => ({
  left: (i * 37) % 100,
  delay: ((i * 53) % 24) / 10,
  color: ['#18aae8', '#f3d27a', '#5dcaa5', '#f0997b', '#ffffff', '#a78bfa'][i % 6],
  turn: (i * 71) % 360,
  wide: i % 3 === 0,
}));

/**
 * « Cadeau de YoCoach » (2026-12-27, the user: « que ça se mette en valeur pour le coach que l'app lui a offert des
 * crédits, comme la célébration »): shown the next time the coach opens YoCoach after an admin offered Fenko credits.
 * Once seen, the server remembers it: it never comes back, on any device.
 */
@Component({
  selector: 'app-fenko-gift-celebration',
  standalone: true,
  imports: [TranslateModule, YoMateMarkComponent],
  template: `
    @if (gifts.length) {
      <div class="fg-backdrop" role="presentation">
        <section class="fg-card" role="dialog" aria-modal="true" aria-labelledby="fg-title" aria-describedby="fg-text">
          <div class="fg-confetti" aria-hidden="true">
            @for (piece of confetti; track $index) {
              <i [class.wide]="piece.wide" [style.left.%]="piece.left" [style.animation-delay.s]="piece.delay"
                 [style.background]="piece.color" [style.transform]="'rotate(' + piece.turn + 'deg)'"></i>
            }
          </div>
          <div class="fg-hero">
            <div class="fg-gift" aria-hidden="true">
              <span class="fg-ribbon"></span>
              <app-yomate-mark [size]="62"></app-yomate-mark>
            </div>
            <p class="fg-kicker">{{ 'FENKO_GIFT.KICKER' | translate }}</p>
            <p class="fg-amount">+{{ total }}</p>
            <p class="fg-unit">{{ 'FENKO_GIFT.UNIT' | translate }}</p>
          </div>
          <div class="fg-body">
            <h2 id="fg-title">{{ 'FENKO_GIFT.CELEBRATION_TITLE' | translate }}</h2>
            <p id="fg-text">{{ 'FENKO_GIFT.CELEBRATION_TEXT' | translate: { count: total } }}</p>
            @for (gift of notes; track gift.id) {
              <blockquote class="fg-note">« {{ gift.note }} »<cite>{{ 'FENKO_GIFT.FROM_TEAM' | translate }}</cite></blockquote>
            }
            <button type="button" class="fg-button" (click)="useNow()">{{ 'FENKO_GIFT.USE_NOW' | translate }}</button>
            <button type="button" class="fg-later" (click)="close()">{{ 'FENKO_GIFT.LATER' | translate }}</button>
          </div>
        </section>
      </div>
    }
  `,
  styles: [`
    .fg-backdrop { position: fixed; inset: 0; z-index: 2000; display: flex; align-items: center; justify-content: center;
      padding: 16px; background: rgba(5, 10, 20, 0.62); backdrop-filter: blur(3px); }
    .fg-card { position: relative; width: 100%; max-width: 410px; max-height: calc(100dvh - 32px); overflow: auto;
      border-radius: 22px; background: #fff; box-shadow: 0 24px 60px rgba(0, 0, 0, 0.35);
      animation: fg-in 0.5s cubic-bezier(0.2, 0.9, 0.3, 1.25) both; }
    .fg-hero { position: relative; padding: 32px 24px 24px; text-align: center; color: #fff;
      background: radial-gradient(circle at 50% 25%, #1aa9e6 0%, #0b5f8a 45%, #071a2c 100%); overflow: hidden; }
    .fg-gift { position: relative; width: 96px; height: 96px; margin: 0 auto; border-radius: 26px; display: flex;
      align-items: center; justify-content: center; background: rgba(255, 255, 255, 0.12);
      box-shadow: 0 0 0 6px rgba(243, 210, 122, 0.18), 0 0 46px rgba(24, 170, 232, 0.75);
      animation: fg-pop 2.6s ease-in-out infinite; }
    .fg-ribbon { position: absolute; top: -10px; left: 50%; width: 34px; height: 18px; transform: translateX(-50%);
      border-radius: 50% 50% 0 0; border: 4px solid #f3d27a; border-bottom: 0; }
    .fg-kicker { margin: 18px 0 0; font-size: 12px; font-weight: 700; letter-spacing: 3px; color: #f3d27a; text-transform: uppercase; }
    .fg-amount { margin: 2px 0 0; font-size: 46px; line-height: 1.05; font-weight: 800; letter-spacing: -1px;
      text-shadow: 0 4px 24px rgba(0, 0, 0, 0.3); animation: fg-count 0.8s 0.25s cubic-bezier(0.2, 0.9, 0.3, 1.4) both; }
    .fg-unit { margin: 0; font-size: 15px; font-weight: 600; opacity: 0.9; }
    .fg-body { padding: 22px 26px 24px; text-align: center; }
    .fg-body h2 { margin: 0 0 8px; font-size: 22px; font-weight: 700; color: #1c1e21; }
    .fg-body p { margin: 0 0 16px; font-size: 15px; line-height: 1.55; color: #4b5563; }
    .fg-note { margin: 0 0 16px; padding: 12px 14px; border-radius: 12px; background: #f0f9ff; border: 1px solid #bae6fd;
      font-size: 14px; line-height: 1.5; color: #0c4a6e; font-style: italic; text-align: start; }
    .fg-note cite { display: block; margin-top: 6px; font-size: 12px; font-style: normal; font-weight: 600; color: #0369a1; }
    .fg-button { width: 100%; padding: 13px; border: 0; border-radius: 10px; background: #18aae8; color: #fff;
      font-size: 15px; font-weight: 700; cursor: pointer; box-shadow: 0 8px 20px rgba(24, 170, 232, 0.35); }
    .fg-button:hover { background: #0f97d1; }
    .fg-later { width: 100%; margin-top: 8px; padding: 10px; border: 0; background: none; color: #6b7280; font-size: 14px; cursor: pointer; }
    .fg-button:focus-visible, .fg-later:focus-visible { outline: 3px solid #f3d27a; outline-offset: 2px; }
    .fg-confetti { position: absolute; inset: 0; pointer-events: none; z-index: 1; overflow: hidden; }
    .fg-confetti i { position: absolute; top: -14px; width: 7px; height: 12px; border-radius: 2px; opacity: 0;
      animation: fg-fall 2.8s ease-in 1 both; }
    .fg-confetti i.wide { width: 10px; height: 6px; }
    @keyframes fg-in { from { opacity: 0; transform: translateY(18px) scale(0.94); } to { opacity: 1; transform: none; } }
    @keyframes fg-pop { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.06); } }
    @keyframes fg-count { from { opacity: 0; transform: scale(0.4); } to { opacity: 1; transform: none; } }
    @keyframes fg-fall { 0% { opacity: 1; top: -14px; } 85% { opacity: 1; } 100% { opacity: 0; top: 105%; } }
    @media (prefers-reduced-motion: reduce) {
      .fg-card, .fg-gift, .fg-amount { animation: none; }
      .fg-confetti { display: none; }
    }
  `],
})
export class FenkoGiftCelebrationComponent implements OnInit {
  private yomate = inject(YoMateService);
  readonly confetti = CONFETTI;
  gifts: YoMateGift[] = [];

  /** Several gifts at once are celebrated together. */
  get total(): number {
    return this.gifts.reduce((sum, g) => sum + (g.credits || 0), 0);
  }

  get notes(): YoMateGift[] {
    return this.gifts.filter((g) => !!g.note?.trim());
  }

  ngOnInit(): void {
    this.yomate.newGifts().subscribe({ next: (gifts) => (this.gifts = gifts ?? []), error: () => undefined });
  }

  /** « Les utiliser avec Fenko » : the chat opens. */
  useNow(): void {
    this.close();
    this.yomate.openChat();
  }

  /** Closed: not shown again. A failed call only means it may come back once at the next opening. */
  close(): void {
    this.gifts = [];
    this.yomate.giftsSeen().subscribe({ error: () => undefined });
  }
}
