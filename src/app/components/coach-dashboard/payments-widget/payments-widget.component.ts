import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, forkJoin, of } from 'rxjs';
import { ClientPaymentsService, PaymentsSummary } from '../../../service/client-payments.service';
import { PaymentAccountLinks, paymentsWidgetMode } from '../shared/dashboard-features';
import { WidgetStatus } from '../../../models/coach-dashboard.model';
import { WidgetStateComponent } from '../shared/widget-state.component';
import { PaymentFormat, paymentStatusKey } from '../../payments/payment-format';

/**
 * « Paiements » block of the coach's dashboard (2026-11-30): received this month, who must pay (waiting) and whose
 * paid period ended without renewal. The details are on /payments. 2026-12-09: a coach without Stripe or PayPal and
 * with nothing asked sees one line and « Configurer les paiements » instead of an empty list.
 */
@Component({
  selector: 'app-payments-widget',
  standalone: true,
  imports: [CommonModule, RouterLink, TranslateModule, FeatherModule, WidgetStateComponent],
  templateUrl: './payments-widget.component.html',
  styleUrls: ['../shared/widget-card.scss', './payments-widget.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaymentsWidgetComponent implements OnInit {
  status: WidgetStatus = 'loading';
  summary: PaymentsSummary | null = null;
  /** Stripe / PayPal linked (null: unknown, the list is shown as before). */
  account: PaymentAccountLinks | null = null;
  readonly format: PaymentFormat;
  /** 2026-12-25: « En attente », « En cours de traitement » or « À vérifier ». */
  readonly statusKey = paymentStatusKey;

  private readonly destroyRef = inject(DestroyRef);

  constructor(private payments: ClientPaymentsService, translate: TranslateService, private cdr: ChangeDetectorRef) {
    this.format = new PaymentFormat(translate);
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.status = 'loading';
    forkJoin({
      summary: this.payments.summary(),
      account: this.payments.account().pipe(catchError(() => of(null))),
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ summary, account }) => {
        this.summary = summary;
        this.account = account;
        this.status = 'ready';
        this.cdr.markForCheck();
      },
      error: () => {
        this.status = 'error';
        this.cdr.markForCheck();
      },
    });
  }

  /** "450,00 € · 120,00 $" (one total per currency), or nothing received yet. */
  get monthTotal(): string {
    const totals = this.summary?.receivedThisMonth || [];
    return totals.length ? totals.map((t) => this.format.money(t.amount, t.currency)).join(' · ') : '';
  }

  get empty(): boolean {
    const s = this.summary;
    return !!s && !s.receivedThisMonth.length && !s.pending.length && !s.ended.length;
  }

  /** Nothing linked and nothing asked: « Configurer les paiements ». */
  get needsSetup(): boolean {
    return this.status === 'ready' && paymentsWidgetMode(this.account, this.empty) === 'setup';
  }
}
