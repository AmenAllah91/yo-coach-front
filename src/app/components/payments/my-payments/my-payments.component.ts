import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FeatherModule } from 'angular-feather';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ClientPayment, ClientPayments, ClientPaymentsService } from 'app/service/client-payments.service';
import { PaymentFormat, paymentStatusClass, paymentStatusKey } from '../payment-format';
import { goBackInApp } from '../../../service/back-navigation.service';

/** « Mes paiements » of a client (2026-11-30): paid until when, the payment waiting (with « Payer »), the history. */
@Component({
  selector: 'app-my-payments',
  standalone: true,
  imports: [CommonModule, FeatherModule, TranslateModule],
  templateUrl: './my-payments.component.html',
  styleUrls: ['./my-payments.component.scss'],
})
export class MyPaymentsComponent implements OnInit {
  data: ClientPayments | null = null;
  loading = true;
  error = '';
  /** 2026-12-28: « Arrêter le prélèvement automatique », asked twice. */
  confirmStop = false;
  stopping = false;
  readonly format: PaymentFormat;
  readonly statusKey = (p: ClientPayment): string => paymentStatusKey(p, true);
  readonly statusClass = (p: ClientPayment): string => paymentStatusClass(p, true);

  constructor(private payments: ClientPaymentsService, private translate: TranslateService) {
    this.format = new PaymentFormat(translate);
  }

  ngOnInit(): void {
    this.payments.mine().subscribe({
      next: (data) => {
        this.data = data;
        this.loading = false;
      },
      error: () => {
        this.loading = false;
        this.error = this.translate.instant('PAY_ERROR');
      },
    });
  }

  get stateLabel(): string {
    const data = this.data;
    if (!data) return '';
    switch (data.state) {
      case 'PAID': return this.translate.instant('PAY_STATE_PAID', { date: this.format.date(data.paidUntil) });
      case 'PENDING': return this.translate.instant('PAY_STATE_PENDING');
      case 'PROCESSING': return this.translate.instant('PAY_STATE_PROCESSING');
      case 'EXPIRED': return this.translate.instant('PAY_STATE_EXPIRED', { date: this.format.date(data.paidUntil) });
      default: return this.translate.instant('PAY_MY_NONE');
    }
  }

  stopAutoRenew(): void {
    if (this.stopping) return;
    this.stopping = true;
    this.payments.stopMyAutoRenew().subscribe({
      next: (data) => {
        this.data = data;
        this.stopping = false;
        this.confirmStop = false;
      },
      error: () => {
        this.stopping = false;
        this.error = this.translate.instant('PAY_ERROR');
      },
    });
  }

  goBack(): void {
    goBackInApp('/client-dashboard');
  }
}
