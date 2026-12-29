import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { FeatherModule } from 'angular-feather';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Subject, takeUntil } from 'rxjs';
import { ClientPaymentsService, PublicPayment } from 'app/service/client-payments.service';
import { PaymentFormat } from '../payment-format';
import { PaymentBrandComponent, brandAccent, promoErrorKey } from '../payment-brand.component';

/**
 * The page of a payment link (2026-11-30), /pay/{token}, no sign-in: the coach's offer, its price, and « Payer par
 * carte » (Stripe, on the coach's account) or « Payer avec PayPal » (to the coach's PayPal). Back from Stripe or PayPal
 * (?provider=...), the payment is checked and the page says it is paid.
 */
@Component({
  selector: 'app-pay-page',
  standalone: true,
  imports: [CommonModule, FormsModule, FeatherModule, TranslateModule, PaymentBrandComponent],
  templateUrl: './pay-page.component.html',
  styleUrls: ['./pay-page.component.scss'],
})
export class PayPageComponent implements OnInit, OnDestroy {
  /** Checks after coming back from Stripe or PayPal, 2 s apart (a payment can take a moment to be confirmed). */
  static readonly CONFIRM_TRIES = 4;

  readonly format: PaymentFormat;

  payment: PublicPayment | null = null;
  token = '';
  loading = true;
  notFound = false;
  checking = false;
  notYet = false;
  interrupted = false;
  redirecting = false;
  error = '';
  /** 2026-12-28: the client lets the card be charged at each renewal (ticked; only when the offer has it). */
  autoRenewChosen = true;
  /** 2026-12-28: the « Code promo » field. */
  promoOpen = false;
  promoCode = '';
  promoBusy = false;
  promoError = '';

  private destroy$ = new Subject<void>();
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private payments: ClientPaymentsService,
    private translate: TranslateService,
  ) {
    this.format = new PaymentFormat(translate);
  }

  ngOnInit(): void {
    this.token = this.route.snapshot.paramMap.get('token') || '';
    const query = this.route.snapshot.queryParamMap;
    this.interrupted = query.get('cancelled') === '1';
    const back = query.get('provider');
    if (back || this.interrupted) {
      // The page keeps a clean address (a reload does not re-run the return).
      void this.router.navigate([], { queryParams: {}, replaceUrl: true });
    }
    if (back) {
      this.checking = true;
      this.confirm(1);
    } else {
      this.load();
    }
  }

  ngOnDestroy(): void {
    if (this.timer) clearTimeout(this.timer);
    this.destroy$.next();
    this.destroy$.complete();
  }

  private load(): void {
    this.payments.publicPayment(this.token).pipe(takeUntil(this.destroy$)).subscribe({
      next: (payment) => {
        this.payment = payment;
        this.loading = false;
      },
      error: (err) => this.failed(err),
    });
  }

  private confirm(attempt: number): void {
    this.payments.confirm(this.token).pipe(takeUntil(this.destroy$)).subscribe({
      next: (payment) => {
        this.payment = payment;
        this.loading = false;
        if (payment.status === 'PENDING' && attempt < PayPageComponent.CONFIRM_TRIES) {
          this.timer = setTimeout(() => this.confirm(attempt + 1), 2000);
          return;
        }
        this.checking = false;
        this.notYet = payment.status === 'PENDING';
      },
      error: (err) => {
        this.checking = false;
        this.failed(err);
      },
    });
  }

  private failed(err: { status?: number }): void {
    this.loading = false;
    if (err?.status === 404) this.notFound = true;
    else this.error = this.translate.instant('PAY_ERROR');
  }

  get open(): boolean {
    return this.payment?.status === 'PENDING';
  }

  get noMethod(): boolean {
    return this.open && !!this.payment && !this.payment.card && !this.payment.paypal;
  }

  pay(method: 'card' | 'paypal'): void {
    if (this.redirecting) return;
    this.redirecting = true;
    this.error = '';
    const start$ = method === 'card'
      ? this.payments.startStripe(this.token, this.payment?.autoRenew ? this.autoRenewChosen : null)
      : this.payments.startPayPal(this.token);
    start$.pipe(takeUntil(this.destroy$)).subscribe({
      next: ({ url }) => (window.location.href = url),
      error: (err: { status?: number }) => {
        this.redirecting = false;
        if (err?.status === 400) {
          // 2026-12-19: the link is no longer open (paid in another tab, or withdrawn by the coach while this page
          // stayed open): the page is read again and says where it stands, instead of « try again ». 2026-12-25: also
          // when the coach no longer coaches the client (CLIENT_LEFT: the page says so).
          this.refreshAfterRefusal();
          return;
        }
        // 2026-12-24: the admin turned the clients' payments off for now.
        this.error = this.translate.instant(err?.status === 403 ? 'PAY_PUBLIC_PAUSED' : 'PAY_PUBLIC_START_ERROR');
      },
    });
  }

  /** The payment as it stands now: paid or withdrawn shows its own message; still open keeps the error. */
  private refreshAfterRefusal(): void {
    this.payments.publicPayment(this.token).pipe(takeUntil(this.destroy$)).subscribe({
      next: (payment) => {
        this.payment = payment;
        this.notYet = false;
        this.interrupted = false;
        if (payment.status === 'PENDING') this.error = this.translate.instant('PAY_PUBLIC_START_ERROR');
      },
      error: (err) => this.failed(err),
    });
  }

  /** 2026-12-28: the coach's color for the page's accents. */
  get accent(): string | null {
    return brandAccent(this.payment?.brand);
  }

  get coach(): string {
    return this.payment?.brand?.name || this.payment?.coachName || '';
  }

  applyPromo(): void {
    const code = this.promoCode.trim();
    if (!code || this.promoBusy) return;
    this.promoBusy = true;
    this.promoError = '';
    this.payments.applyPromo(this.token, code).pipe(takeUntil(this.destroy$)).subscribe({
      next: (payment) => {
        this.payment = payment;
        this.promoBusy = false;
        this.promoOpen = false;
        this.promoCode = '';
      },
      error: (err) => {
        this.promoBusy = false;
        this.promoError = this.translate.instant(promoErrorKey(err));
      },
    });
  }

  reload(): void {
    this.notYet = false;
    this.checking = true;
    this.confirm(PayPageComponent.CONFIRM_TRIES);
  }
}
