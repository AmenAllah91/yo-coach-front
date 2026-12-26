import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { YoMateService } from 'app/service/yomate.service';
import { YoMateMarkComponent } from './yomate-mark.component';

/** YoMate (2026-12-25): the big card of the coach's dashboard: « what is urgent today » and a button that opens the chat. */
@Component({
  selector: 'app-yomate-card',
  standalone: true,
  imports: [CommonModule, TranslateModule, YoMateMarkComponent],
  template: `
    <section class="ymc" [attr.aria-label]="'YoMate'">
      <div class="ymc-main">
        <app-yomate-mark class="ymc-fennec" [size]="104" [full]="true" [live]="true"></app-yomate-mark>
        <div class="ymc-text">
          <p class="ymc-kicker">{{ 'YOMATE.CARD_KICKER' | translate }}</p>
          <h2>{{ 'YOMATE.CARD_TITLE' | translate }}</h2>
          <p>{{ 'YOMATE.CARD_TEXT' | translate }}</p>
        </div>
      </div>
      <div class="ymc-actions">
        <button type="button" class="ymc-urgent" (click)="askUrgent()">{{ 'YOMATE.SUGGEST_URGENT' | translate }}</button>
        <button type="button" class="ymc-open" (click)="yomate.openChat()">{{ 'YOMATE.CARD_OPEN' | translate }}</button>
      </div>
    </section>
  `,
  styles: [`
    .ymc {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 18px;
      margin: 0 0 20px; padding: 22px 24px; border-radius: 20px; color: #fff;
      background: radial-gradient(120% 200% at 0% 0%, rgba(31, 169, 236, .42) 0%, rgba(31, 169, 236, 0) 55%),
                  radial-gradient(90% 160% at 100% 100%, rgba(92, 198, 255, .16) 0%, rgba(92, 198, 255, 0) 60%), #0b1220;
      box-shadow: inset 0 0 0 1px rgba(120, 190, 255, .22), 0 14px 34px rgba(11, 18, 32, .18);
    }
    .ymc-main { display: flex; gap: 14px; align-items: center; flex: 1 1 340px; min-width: 0; }
    .ymc-text { min-width: 0; }
    .ymc-fennec { margin: -14px -4px -18px -8px; }
    .ymc-kicker { margin: 0 0 2px; font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #5cc6ff; }
    h2 { margin: 0 0 6px; font-size: 21px; font-weight: 750; color: #fff; }
    .ymc-text p:last-child { margin: 0; color: rgba(255, 255, 255, .78); line-height: 1.5; max-width: 560px; }
    .ymc-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .ymc-open {
      padding: 10px 18px; border: 0; border-radius: 12px; background: #fff; color: #0b1220; font-weight: 700; cursor: pointer;
    }
    .ymc-open:hover, .ymc-open:focus-visible { background: #e6f6fe; }
    .ymc-urgent {
      padding: 9px 16px; border: 1px solid rgba(120, 190, 255, .45); border-radius: 12px; background: rgba(255, 255, 255, .08);
      color: #fff; font-weight: 600; cursor: pointer;
    }
    .ymc-urgent:hover, .ymc-urgent:focus-visible { background: rgba(255, 255, 255, .16); border-color: #5cc6ff; }
    .ymc-urgent:focus-visible { outline: 2px solid #5cc6ff; outline-offset: 2px; }
    .ymc-open:focus-visible { outline: 2px solid #5cc6ff; outline-offset: 2px; }
  `],
})
export class YoMateCardComponent {
  readonly yomate = inject(YoMateService);
  private readonly translate = inject(TranslateService);

  /** Opens the chat with « what is urgent today? » ready to send. */
  askUrgent(): void {
    this.yomate.openChat(this.translate.instant('YOMATE.SUGGEST_URGENT'));
  }
}
