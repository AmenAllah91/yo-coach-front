import { CommonModule } from '@angular/common';
import { Component, Input, OnChanges, OnDestroy, SimpleChanges, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { FeatherModule } from 'angular-feather';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Subject, forkJoin, takeUntil } from 'rxjs';
import {
  ClientPayment,
  ClientPayments,
  ClientPaymentsService,
  CoachOffer,
  PaymentAccount,
} from 'app/service/client-payments.service';
import { PaymentFormat, chargeErrorKey, copyText, paymentStatusClass, paymentStatusKey } from '../../../payments/payment-format';
import { RefundFormComponent, refundableMinor } from '../../../payments/refund-form.component';
import { CANCEL_PAYMENT_REQUEST_QUESTION, STOP_AUTO_RENEW_QUESTION } from '../../../payments/payment-questions';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';

/**
 * « Paiements » tab of a client's profile (2026-11-30): paid until when, the payment waiting, the history, and
 * « Demander un paiement » (the link goes in the client's chat; the money to the coach's own Stripe or PayPal).
 */
@Component({
  selector: 'app-client-payments-tab',
  standalone: true,
  imports: [CommonModule, FormsModule, FeatherModule, TranslateModule, RouterModule, RefundFormComponent],
  templateUrl: './client-payments-tab.component.html',
  styleUrls: ['./client-payments-tab.component.scss'],
})
export class ClientPaymentsTabComponent implements OnChanges, OnDestroy {
  @Input() clientId = '';
  @Input() clientName = '';
  /** An archived client: the history only, nothing can be asked. */
  @Input() archived = false;

  readonly format: PaymentFormat;
  readonly statusKey = paymentStatusKey;
  readonly statusClass = paymentStatusClass;

  data: ClientPayments | null = null;
  offers: CoachOffer[] = [];
  account: PaymentAccount | null = null;
  loading = true;
  error = '';
  notice = '';

  asking = false;
  chosenOfferId = '';
  /** A price for this client only (empty: the offer's price). */
  customPrice: number | null = null;
  sending = false;

  /** 2026-12-28: the payment being refunded (its panel open). */
  refunding: ClientPayment | null = null;
  readonly canRefund = (payment: ClientPayment): boolean => refundableMinor(payment) > 0;
  readonly chargeErrorKey = chargeErrorKey;

  private destroy$ = new Subject<void>();
  /** The app's own question window (2026-12-09), instead of the browser's. */
  private readonly confirmDialog = inject(ConfirmDialogService);

  constructor(private payments: ClientPaymentsService, private translate: TranslateService) {
    this.format = new PaymentFormat(translate);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['clientId'] && this.clientId) this.load();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  load(): void {
    this.loading = true;
    this.error = '';
    forkJoin({
      data: this.payments.forClient(this.clientId),
      offers: this.payments.offers(),
      account: this.payments.account(),
    }).pipe(takeUntil(this.destroy$)).subscribe({
      next: ({ data, offers, account }) => {
        this.data = data;
        this.offers = offers;
        this.account = account;
        this.loading = false;
      },
      error: () => {
        this.loading = false;
        this.error = this.translate.instant('PAY_ERROR');
      },
    });
  }

  get canReceive(): boolean {
    return !!this.account && (this.account.stripeConnected || this.account.paypalConnected);
  }

  /** Offers the client can pay with what the coach linked (PayPal alone takes some currencies only). */
  get payableOffers(): CoachOffer[] {
    const account = this.account;
    if (!account) return [];
    return this.offers.filter((offer) => account.stripeConnected
      || (account.paypalConnected && account.paypalCurrencies.includes(offer.currency)));
  }

  get stateLabel(): string {
    const data = this.data;
    if (!data) return '';
    switch (data.state) {
      case 'PAID': return this.translate.instant('PAY_STATE_PAID', { date: this.format.date(data.paidUntil) });
      case 'PENDING': return this.translate.instant('PAY_STATE_PENDING');
      case 'PROCESSING': return this.translate.instant('PAY_STATE_PROCESSING');
      case 'EXPIRED': return this.translate.instant('PAY_STATE_EXPIRED', { date: this.format.date(data.paidUntil) });
      default: return this.translate.instant('PAY_STATE_NONE');
    }
  }

  startAsking(): void {
    this.notice = '';
    this.error = '';
    this.asking = true;
    this.chosenOfferId = this.payableOffers[0]?.id || '';
    this.customPrice = null;
  }

  get chosenOffer(): CoachOffer | undefined {
    return this.offers.find((offer) => offer.id === this.chosenOfferId);
  }

  get customPriceValid(): boolean {
    return this.customPrice === null || (this.customPrice as unknown) === '' || Number(this.customPrice) >= 1;
  }

  send(): void {
    if (!this.chosenOfferId || this.sending || !this.customPriceValid) return;
    this.sending = true;
    const price = this.customPrice === null || (this.customPrice as unknown) === '' ? null : Number(this.customPrice);
    const offerPrice = Number(this.chosenOffer?.amount);
    this.payments.requestPayment(this.clientId, this.chosenOfferId, true, price !== null && price !== offerPrice ? price : null)
      .pipe(takeUntil(this.destroy$)).subscribe({
      next: () => {
        this.sending = false;
        this.asking = false;
        this.notice = this.translate.instant('PAY_REQUEST_SENT');
        this.load();
      },
      error: () => {
        this.sending = false;
        this.error = this.translate.instant('PAY_ERROR');
      },
    });
  }

  async copyLink(payment: ClientPayment): Promise<void> {
    if (!payment.payUrl) return;
    this.notice = this.translate.instant((await copyText(payment.payUrl)) ? 'PAY_LINK_COPIED' : 'PAY_ERROR');
  }

  openRefund(payment: ClientPayment): void {
    this.notice = '';
    this.error = '';
    this.refunding = payment;
  }

  refunded(message: string): void {
    this.refunding = null;
    this.notice = message;
    this.load();
  }

  async stopAutoRenew(): Promise<void> {
    if (!(await this.confirmDialog.ask({ ...STOP_AUTO_RENEW_QUESTION, params: { name: this.clientName } }))) return;
    this.payments.stopAutoRenew(this.clientId).pipe(takeUntil(this.destroy$)).subscribe({
      next: (data) => {
        this.data = data;
        this.notice = this.translate.instant('PAY_AUTO_STOPPED');
      },
      error: () => (this.error = this.translate.instant('PAY_ERROR')),
    });
  }

  async cancel(payment: ClientPayment): Promise<void> {
    const confirmed = await this.confirmDialog.ask(CANCEL_PAYMENT_REQUEST_QUESTION);
    if (!confirmed) return;
    this.payments.cancelRequest(payment.id).pipe(takeUntil(this.destroy$)).subscribe({
      next: () => this.load(),
      error: () => (this.error = this.translate.instant('PAY_ERROR')),
    });
  }
}
