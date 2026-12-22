import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { CHECKOUT_PATH } from 'app/template/layout/sidebar/sidebar.component';
import { KEEP_CLIENTS_PATH } from 'app/components/free-plan-keep-clients/keep-clients.path';
import { SendingPaused } from '../services/forms-api.service';
import { pausedKeepsClients, pausedTextKey } from './checkin-when';

/** « Envois en pause » (2026-12-22): above the planned sends while the coach's account does not send them. */
@Component({
  selector: 'app-checkins-paused',
  standalone: true,
  imports: [CommonModule, RouterLink, TranslateModule],
  template: `
    <div class="cwp" role="status" *ngIf="state?.paused">
      <p class="cwp__text">{{ textKey | translate }}</p>
      <div class="cwp__actions">
        <a *ngIf="keepsClients" class="cwp__btn" [routerLink]="keepPath">{{ 'FREE_PLAN_KEEP_ACTION' | translate }}</a>
        <a class="cwp__btn" [class.cwp__btn--ghost]="keepsClients" [routerLink]="checkoutPath">
          {{ 'NOTICE_CHOOSE_PLAN' | translate }}
        </a>
      </div>
    </div>
  `,
  styles: [`
    .cwp {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px;
      margin: 0 0 12px; padding: 12px 14px; border-radius: 10px; border: 1px solid light-dark(#fed7aa, #7c3a12);
      background: light-dark(#fff7ed, #2a1d10); color: light-dark(#9a3412, #fdba74);
    }
    .cwp__text { margin: 0; flex: 1 1 280px; font-size: 14px; font-weight: 600; line-height: 1.45; }
    .cwp__actions { display: flex; flex-wrap: wrap; gap: 8px; }
    .cwp__btn {
      display: inline-flex; align-items: center; height: 36px; padding: 0 14px; border-radius: 8px; font-size: 13px;
      font-weight: 700; text-decoration: none; white-space: nowrap; background: #ea580c; color: #fff; border: 1px solid #ea580c;
    }
    .cwp__btn--ghost { background: transparent; color: inherit; border-color: currentColor; }
  `],
})
export class CheckinsPausedComponent {
  @Input() state: SendingPaused | null = null;

  readonly keepPath = KEEP_CLIENTS_PATH;
  readonly checkoutPath = CHECKOUT_PATH;

  get textKey(): string {
    return pausedTextKey(this.state?.reason);
  }

  get keepsClients(): boolean {
    return pausedKeepsClients(this.state?.reason);
  }
}
