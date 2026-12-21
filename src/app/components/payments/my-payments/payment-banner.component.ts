import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FeatherModule } from 'angular-feather';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ClientPayment, ClientPaymentsService } from 'app/service/client-payments.service';
import { PaymentFormat } from '../payment-format';

/** On the client's home (2026-11-30): a payment asked by the coach and not paid yet, with « Payer ». Nothing otherwise. */
@Component({
  selector: 'app-payment-banner',
  standalone: true,
  imports: [CommonModule, RouterLink, FeatherModule, TranslateModule],
  template: `
    <section class="pb" *ngIf="pending as p" role="status">
      <span class="pb__icon" aria-hidden="true"><i-feather name="credit-card"></i-feather></span>
      <div class="pb__text">
        <strong>{{ 'PAY_BANNER_TITLE' | translate }}</strong>
        <span>{{ p.offerName }} · {{ format.money(p.amount, p.currency) }}</span>
      </div>
      <div class="pb__actions">
        <a class="pb__link" routerLink="/my-payments">{{ 'PAY_MY_PAYMENTS' | translate }}</a>
        <a class="pb__pay" [href]="p.payUrl">{{ 'PAY_PAY_NOW' | translate }}</a>
      </div>
    </section>
  `,
  styles: [`
    .pb {
      display: flex; align-items: center; gap: 12px; flex-wrap: wrap;
      margin: 0 0 16px; padding: 14px 16px; border-radius: 14px;
      background: light-dark(#fffaf0, #2b2718); border: 1px solid light-dark(#f3dfb0, #4a4024);
      color: light-dark(#12213d, #e5ebf4);
    }
    .pb__icon { width: 38px; height: 38px; border-radius: 10px; flex: none; display: inline-flex; align-items: center; justify-content: center;
      background: light-dark(#fff1cc, #3a3016); color: light-dark(#8a5a00, #f1c46b); i-feather { width: 18px; height: 18px; } }
    .pb__text { flex: 1; min-width: 180px; display: flex; flex-direction: column; gap: 2px;
      strong { font-size: 14.5px; } span { font-size: 13px; color: light-dark(#5f7392, #a6acb4); } }
    .pb__actions { display: flex; align-items: center; gap: 12px; }
    .pb__link { font-size: 13px; font-weight: 600; color: light-dark(#1592c4, #7fcbe9); text-decoration: none; }
    .pb__pay { min-height: 38px; padding: 0 16px; border-radius: 10px; display: inline-flex; align-items: center;
      background: #44b4df; color: #fff; font-weight: 700; font-size: 14px; text-decoration: none; }
    .pb__pay:hover { background: #1592c4; }
    .pb__pay:focus-visible, .pb__link:focus-visible { outline: 2px solid #44b4df; outline-offset: 2px; }
  `],
})
export class PaymentBannerComponent implements OnInit {
  pending: ClientPayment | null = null;
  readonly format: PaymentFormat;

  constructor(private payments: ClientPaymentsService, translate: TranslateService) {
    this.format = new PaymentFormat(translate);
  }

  ngOnInit(): void {
    // A coach who does not use payments: the call answers NONE and nothing shows; an error shows nothing either.
    this.payments.mine().subscribe({
      next: (mine) => (this.pending = mine.pending && mine.pending.payUrl ? mine.pending : null),
      error: () => (this.pending = null),
    });
  }
}
