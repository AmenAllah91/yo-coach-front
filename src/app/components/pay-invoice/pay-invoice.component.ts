import { Component, OnInit, Optional } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { catchError, forkJoin, of } from 'rxjs';

import { CoachBillingService } from 'app/service/coach-billing.service';
import { CoachSubscriptionStateService } from 'app/service/coach-subscription-state.service';
import { CoachInvoice } from 'app/models/coach-invoice.model';
import { cardLabel } from 'app/models/coach-subscription-state.model';
import { formatAmount } from 'app/models/subscription-onboarding.model';
import { CHECKOUT_PATH } from 'app/template/layout/sidebar/sidebar.component';
import { intlLocale } from '@shared/i18n/app-lang';

/**
 * SUB-36: target of the "Pay my invoice" link of the billing emails (/billing/pay?invoiceId=...). Payment audit CE-M6:
 * the coach first sees what is paid (plan, amount, method or saved card) and confirms; opening the link never charges
 * the card by itself. CE checks that the invoice belongs to the connected coach.
 */
import { PaymentIncidentNoticeComponent, incidentAccessMessage } from 'app/components/payment-incident-notice/payment-incident-notice.component';

@Component({
  selector: 'app-pay-invoice',
  standalone: true,
  imports: [CommonModule, TranslateModule, FeatherModule, PaymentIncidentNoticeComponent],
  templateUrl: './pay-invoice.component.html',
  styleUrl: './pay-invoice.component.scss',
})
export class PayInvoiceComponent implements OnInit {
  error = '';
  invoice: CoachInvoice | null = null;
  /** FLOUCI, CLICTOPAY, STRIPE: the method of the subscription, decided by YoSales. */
  method = 'FLOUCI';
  /** "Visa •••• 4242" when the payment is charged on the saved card; empty otherwise. */
  savedCard = '';
  paying = false;
  /** Audit 2026-11-27: the coach was let in without paying (payment incident): the message shown instead. */
  notice = '';

  constructor(private route: ActivatedRoute, private router: Router, private billing: CoachBillingService,
              public states: CoachSubscriptionStateService, @Optional() private translate?: TranslateService) {}

  get amount(): string {
    return formatAmount(this.invoice?.amount, this.invoice?.currency);
  }

  /** An amount of the invoice, in its currency. */
  money(value: number | null | undefined): string {
    return formatAmount(value ?? 0, this.invoice?.currency);
  }

  /** The invoice is late: its due day is past. */
  get late(): boolean {
    const due = this.invoice?.dueDate?.slice(0, 10);
    return (this.invoice?.status ?? '').toUpperCase() === 'OVERDUE' || (!!due && due < new Date().toISOString().slice(0, 10));
  }

  /** yyyy-MM-dd as « 5 déc. 2026 » in the language of the app. */
  day(value: string | null | undefined): string {
    if (!value) return '';
    const [y, m, d] = value.slice(0, 10).split('-').map(Number);
    if (!y || !m || !d) return value;
    const lang = this.translate?.currentLang || this.translate?.defaultLang || 'fr';
    return new Intl.DateTimeFormat(intlLocale(lang), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
      .format(new Date(Date.UTC(y, m - 1, d, 12)));
  }

  ngOnInit(): void {
    const id = Number(this.route.snapshot.queryParamMap.get('invoiceId'));
    if (!Number.isFinite(id) || id <= 0) {
      this.error = 'PAY_INVOICE_NOT_FOUND';
      return;
    }
    forkJoin({
      invoices: this.billing.getInvoices(),
      state: this.states.refresh().pipe(catchError(() => of(null))),
    }).subscribe({
      next: ({ invoices, state }) => {
        const invoice = (invoices ?? []).find((i) => i.id === id) ?? null;
        if (!invoice) {
          this.error = 'PAY_INVOICE_NOT_FOUND';
          return;
        }
        const status = (invoice.status ?? '').toUpperCase();
        if (status === 'PAID') {
          this.error = 'PAY_INVOICE_ALREADY_PAID';
          return;
        }
        if (status === 'VOID' || status === 'CANCELLED') {
          this.error = 'PAY_INVOICE_NOT_PAYABLE'; // cancelled meanwhile (plan changed, request expired): nothing to pay
          return;
        }
        if (packExpired(invoice)) {
          this.error = 'PAY_INVOICE_PACK_EXPIRED'; // 2026-12-30: a pack is paid in its 2 days, else bought again
          return;
        }
        this.invoice = invoice;
        this.method = (state?.paymentGateway ?? 'FLOUCI').toUpperCase();
        this.savedCard = this.method === 'STRIPE' && state?.autoCharge && state?.card ? cardLabel(state.card) : '';
      },
      error: () => (this.error = 'PAY_INVOICE_NOT_PAYABLE'),
    });
  }

  /** Only on the coach's click: the payment page opens, or the saved card is charged. */
  pay(): void {
    // Audit 2026-11-27: allowed during a payment incident too: the coach goes through without paying.
    if (!this.invoice || this.paying) {
      return;
    }
    this.paying = true;
    this.billing.initiateInvoicePayment(this.invoice.id).subscribe({
      next: (response) => {
        const url = response?.redirectUrl?.trim();
        if (url) {
          this.redirectTo(url);
          return;
        }
        this.paying = false;
        const incident = incidentAccessMessage(response?.status);
        if (incident) {
          this.notice = incident;
          this.states.refresh().subscribe(); // the access is back: banner, read-only mode, limits
          return;
        }
        this.error = 'CHECKOUT_PAYMENT_PAGE_ERROR';
      },
      error: (err: HttpErrorResponse) => {
        this.paying = false;
        const message = String(err?.error?.error || err?.error?.message || '');
        this.error = message.includes('already been paid') ? 'PAY_INVOICE_ALREADY_PAID'
          : message.includes('PACK_EXPIRED') ? 'PAY_INVOICE_PACK_EXPIRED'
          : err?.status === 404 ? 'PAY_INVOICE_NOT_FOUND'
          : 'PAY_INVOICE_NOT_PAYABLE';
      },
    });
  }

  toCheckout(): void {
    void this.router.navigate([CHECKOUT_PATH]);
  }

  toDashboard(): void {
    void this.router.navigate(['/coach-dashboard']);
  }

  protected redirectTo(url: string): void {
    window.location.assign(url);
  }
}

/** 2026-12-30: a pack of Fenko credits not paid by its due date cannot be paid anymore (bought again at today's price). */
export function packExpired(invoice: { credits?: number | null; dueDate: string | null }, now = Date.now()): boolean {
  if (invoice.credits == null || !invoice.dueDate) return false;
  const due = Date.parse(invoice.dueDate);
  return !Number.isNaN(due) && due < now;
}
