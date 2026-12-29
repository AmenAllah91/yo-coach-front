import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { FeatherModule } from 'angular-feather';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Subject, takeUntil } from 'rxjs';
import { ClientPaymentsService, PricePreview, PublicOffer } from 'app/service/client-payments.service';
import { PaymentFormat } from '../payment-format';
import { PaymentBrandComponent, brandAccent, promoErrorKey } from '../payment-brand.component';

/**
 * The public buying page of a coach's offer (2026-11-30), /buy/{token}, no sign-in: a new client gives a name and an
 * email and pays by card or PayPal on the coach's own account; back on /pay/{token}, they create their account with
 * the coach.
 */
@Component({
  selector: 'app-buy-page',
  standalone: true,
  imports: [CommonModule, FormsModule, FeatherModule, TranslateModule, PaymentBrandComponent],
  templateUrl: './buy-page.component.html',
  styleUrls: ['../pay-page/pay-page.component.scss', './buy-page.component.scss'],
})
export class BuyPageComponent implements OnInit, OnDestroy {
  readonly format: PaymentFormat;

  offer: PublicOffer | null = null;
  token = '';
  loading = true;
  notFound = false;
  name = '';
  email = '';
  touched = false;
  redirecting = false;
  error = '';
  /** 2026-12-28: the client lets the card be charged at each renewal (ticked; only when the offer has it). */
  autoRenewChosen = true;
  /** 2026-12-28: a promo code typed and accepted (its price shown), sent with the purchase. */
  promoOpen = false;
  promoCode = '';
  promoBusy = false;
  promoError = '';
  applied: { code: string; preview: PricePreview } | null = null;

  private destroy$ = new Subject<void>();

  constructor(private route: ActivatedRoute, private payments: ClientPaymentsService, private translate: TranslateService) {
    this.format = new PaymentFormat(translate);
  }

  ngOnInit(): void {
    this.token = this.route.snapshot.paramMap.get('token') || '';
    this.payments.publicOffer(this.token).pipe(takeUntil(this.destroy$)).subscribe({
      next: (offer) => {
        this.offer = offer;
        this.loading = false;
      },
      error: (err) => {
        this.loading = false;
        if (err?.status === 404) this.notFound = true;
        else this.error = this.translate.instant(err?.status === 403 ? 'PAY_PUBLIC_PAUSED' : 'PAY_ERROR'); // 2026-12-24
      },
    });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  get nameValid(): boolean {
    return this.name.trim().length > 0 && this.name.trim().length <= 100;
  }

  get emailValid(): boolean {
    return /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(this.email.trim());
  }

  /** 2026-12-28: the coach's color for the page's accents. */
  get accent(): string | null {
    return brandAccent(this.offer?.brand);
  }

  get coach(): string {
    return this.offer?.brand?.name || this.offer?.coachName || '';
  }

  /** The price paid now: lowered by the code typed, or by the promotion for everyone. */
  get price(): string {
    return this.applied?.preview.amount ?? this.offer?.amount ?? '';
  }

  get priceBefore(): string | null {
    return this.applied?.preview.promotion?.amountBefore ?? this.offer?.promotion?.amountBefore ?? null;
  }

  get promotionName(): string | null {
    return this.applied?.preview.promotion?.name ?? this.offer?.promotion?.name ?? null;
  }

  get promotionEndsOn(): string | null {
    return this.applied ? this.applied.preview.promotion?.endsOn ?? null : this.offer?.promotion?.endsOn ?? null;
  }

  applyPromo(): void {
    const code = this.promoCode.trim();
    if (!code || this.promoBusy) return;
    this.promoBusy = true;
    this.promoError = '';
    this.payments.previewPromo(this.token, code).pipe(takeUntil(this.destroy$)).subscribe({
      next: (preview) => {
        this.applied = { code, preview };
        this.promoBusy = false;
        this.promoOpen = false;
      },
      error: (err) => {
        this.promoBusy = false;
        this.promoError = this.translate.instant(promoErrorKey(err));
      },
    });
  }

  removePromo(): void {
    this.applied = null;
    this.promoCode = '';
  }

  buy(method: 'CARD' | 'PAYPAL'): void {
    this.touched = true;
    if (!this.nameValid || !this.emailValid || this.redirecting) return;
    this.redirecting = true;
    this.error = '';
    const autoRenew = this.offer?.autoRenew && method === 'CARD' ? this.autoRenewChosen : null;
    this.payments.buy(this.token, this.name.trim(), this.email.trim(), method, this.applied?.code ?? null, autoRenew)
      .pipe(takeUntil(this.destroy$)).subscribe({
      next: ({ url }) => (window.location.href = url),
      error: (err) => {
        this.redirecting = false;
        if (err?.status === 400 && err?.error?.error === 'NEW_CLIENTS_CLOSED') {
          // 2026-12-28: the coach takes no new client now (they could not join after paying): nothing was charged.
          if (this.offer) this.offer = { ...this.offer, newClients: false };
          return;
        }
        if (err?.status === 400 && String(err?.error?.error || '').startsWith('PROMO_')) {
          // 2026-12-28: the code ended or was used up meanwhile: said under the field, the old price comes back.
          this.applied = null;
          this.promoOpen = true;
          this.promoError = this.translate.instant(promoErrorKey(err));
          return;
        }
        if (err?.status === 404) {
          // 2026-12-19: the coach stopped selling this offer while the page stayed open: said as such, not « try again ».
          this.offer = null;
          this.notFound = true;
          return;
        }
        this.error = this.translate.instant(err?.status === 429 ? 'PAY_PUBLIC_TOO_MANY'
          : err?.status === 403 ? 'PAY_PUBLIC_PAUSED' : 'PAY_PUBLIC_START_ERROR');
      },
    });
  }
}
