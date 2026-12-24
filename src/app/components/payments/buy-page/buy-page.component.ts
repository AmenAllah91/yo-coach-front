import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { FeatherModule } from 'angular-feather';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Subject, takeUntil } from 'rxjs';
import { ClientPaymentsService, PublicOffer } from 'app/service/client-payments.service';
import { PaymentFormat } from '../payment-format';

/**
 * The public buying page of a coach's offer (2026-11-30), /buy/{token}, no sign-in: a new client gives a name and an
 * email and pays by card or PayPal on the coach's own account; back on /pay/{token}, they create their account with
 * the coach.
 */
@Component({
  selector: 'app-buy-page',
  standalone: true,
  imports: [CommonModule, FormsModule, FeatherModule, TranslateModule],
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

  buy(method: 'CARD' | 'PAYPAL'): void {
    this.touched = true;
    if (!this.nameValid || !this.emailValid || this.redirecting) return;
    this.redirecting = true;
    this.error = '';
    this.payments.buy(this.token, this.name.trim(), this.email.trim(), method).pipe(takeUntil(this.destroy$)).subscribe({
      next: ({ url }) => (window.location.href = url),
      error: (err) => {
        this.redirecting = false;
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
