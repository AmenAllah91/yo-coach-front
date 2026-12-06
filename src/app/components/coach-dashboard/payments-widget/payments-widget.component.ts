import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ClientPaymentsService, PaymentsSummary } from '../../../service/client-payments.service';
import { WidgetStatus } from '../../../models/coach-dashboard.model';
import { WidgetStateComponent } from '../shared/widget-state.component';
import { PaymentFormat } from '../../payments/payment-format';

/**
 * « Paiements » block of the coach's dashboard (2026-11-30): received this month, who must pay (waiting) and whose
 * paid period ended without renewal. The details are on /payments.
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
  readonly format: PaymentFormat;

  private readonly destroyRef = inject(DestroyRef);

  constructor(private payments: ClientPaymentsService, translate: TranslateService, private cdr: ChangeDetectorRef) {
    this.format = new PaymentFormat(translate);
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.status = 'loading';
    this.payments.summary().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (summary) => {
        this.summary = summary;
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
}
