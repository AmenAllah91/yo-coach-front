import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Subject, takeUntil } from 'rxjs';
import { ClientPayment, ClientPaymentsService } from 'app/service/client-payments.service';
import { PaymentFormat } from './payment-format';

/** 2026-12-28: what is left to give back of a paid payment (cents), 0 when nothing can be refunded. */
export function refundableMinor(payment: ClientPayment): number {
  if (payment.status !== 'PAID' || payment.test) return 0;
  return Math.max(0, payment.amountMinor - (payment.refundedMinor ?? 0));
}

/**
 * « Rembourser » a paid payment (2026-12-28), on the coach's « Paiements » page and in the client's file: all or part,
 * sent back through the coach's own Stripe or PayPal, or only noted (money given back another way). The paid days stop
 * when everything is given back, or when the coach ticks it.
 */
@Component({
  selector: 'app-refund-form',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule],
  template: `
    <form class="rf" (ngSubmit)="send()">
      <h4>{{ 'PAY_REFUND_TITLE' | translate }}</h4>
      <p class="rf-left">{{ 'PAY_REFUND_LEFT' | translate: { amount: format.money(left, payment.currency) } }}</p>
      <label class="pay-field rf-amount">
        <span>{{ 'PAY_REFUND_AMOUNT' | translate }} <small>({{ payment.currency }})</small></span>
        <input type="number" name="refundAmount" min="0.01" step="0.01" inputmode="decimal" [max]="left" [(ngModel)]="amount" />
      </label>
      <div class="rf-choices" role="radiogroup" [attr.aria-label]="'PAY_REFUND_HOW' | translate">
        <label><input type="radio" name="refundVia" value="provider" [(ngModel)]="via" />
          {{ 'PAY_REFUND_VIA_PROVIDER' | translate: { provider: provider } }}</label>
        <label><input type="radio" name="refundVia" value="noted" [(ngModel)]="via" /> {{ 'PAY_REFUND_NOTED_ONLY' | translate }}</label>
      </div>
      <label class="rf-check" *ngIf="!full">
        <input type="checkbox" name="refundEnd" [(ngModel)]="endPeriod" /> {{ 'PAY_REFUND_END_PERIOD' | translate }}
      </label>
      <p class="pay-hint">{{ (full || endPeriod ? 'PAY_REFUND_HINT_END' : 'PAY_REFUND_HINT_KEEP') | translate }}</p>
      <p class="rf-error" *ngIf="error" role="alert">{{ error }}</p>
      <div class="rf-actions">
        <button class="pay-button" type="button" [disabled]="busy" (click)="cancelled.emit()">{{ 'PAY_CANCEL' | translate }}</button>
        <button class="pay-button pay-button--primary" type="submit" [disabled]="!valid || busy">
          {{ (via === 'provider' ? 'PAY_REFUND_SEND' : 'PAY_REFUND_NOTE') | translate: { amount: format.money(amount || 0, payment.currency) } }}
        </button>
      </div>
    </form>
  `,
  styleUrls: ['./refund-form.component.scss'],
})
export class RefundFormComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) payment!: ClientPayment;
  /** The sentence to show once done (money sent back, or only noted). */
  @Output() done = new EventEmitter<string>();
  @Output() cancelled = new EventEmitter<void>();

  readonly format: PaymentFormat;
  amount: number | null = null;
  via: 'provider' | 'noted' = 'provider';
  endPeriod = true;
  busy = false;
  error = '';
  private destroy$ = new Subject<void>();

  constructor(private payments: ClientPaymentsService, private translate: TranslateService) {
    this.format = new PaymentFormat(translate);
  }

  ngOnChanges(): void {
    this.amount = this.left;
    this.via = 'provider';
    this.endPeriod = true;
    this.error = '';
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  get left(): number {
    return refundableMinor(this.payment) / 100;
  }

  get provider(): string {
    return this.payment.method === 'PAYPAL' ? 'PayPal' : 'Stripe';
  }

  /** A refund of everything left always stops the paid days. */
  get full(): boolean {
    return this.amount !== null && Math.round(Number(this.amount) * 100) >= refundableMinor(this.payment);
  }

  get valid(): boolean {
    const cents = this.amount === null || (this.amount as unknown) === '' ? 0 : Math.round(Number(this.amount) * 100);
    return cents > 0 && cents <= refundableMinor(this.payment);
  }

  send(): void {
    if (!this.valid || this.busy) return;
    this.busy = true;
    this.error = '';
    const viaProvider = this.via === 'provider';
    this.payments.refund(this.payment.id, {
      amount: this.full ? null : Number(this.amount),
      viaProvider,
      endPeriod: this.full || this.endPeriod,
    }).pipe(takeUntil(this.destroy$)).subscribe({
      next: () => {
        this.busy = false;
        this.done.emit(this.translate.instant(viaProvider ? 'PAY_REFUND_DONE' : 'PAY_REFUND_NOTED'));
      },
      error: (err) => {
        this.busy = false;
        const body = err?.error;
        const code = [body?.error, body?.message, body?.detail].find((c) => typeof c === 'string' && /^[A-Z_]+$/.test(c));
        const key = code === 'STRIPE_REFUND_RIGHT' ? 'PAY_REFUND_ERR_RIGHT'
          : code === 'REFUND_AMOUNT_INVALID' ? 'PAY_REFUND_ERR_AMOUNT'
            : code === 'REFUND_KEY_REFUSED' || code === 'REFUND_NO_KEY' ? 'PAY_REFUND_ERR_KEY'
              : code === 'REFUND_CHANGED' || code === 'REFUND_NOT_PAID' ? 'PAY_REFUND_ERR_CHANGED'
                : 'PAY_REFUND_ERR_FAILED';
        this.error = this.translate.instant(key, { provider: this.provider });
      },
    });
  }
}
