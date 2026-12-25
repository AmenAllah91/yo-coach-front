import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { FeatherModule } from 'angular-feather';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Subject, takeUntil } from 'rxjs';
import {
  ClientPayment,
  ClientPaymentsService,
  CoachOffer,
  PaymentAccount,
  PaymentsSummary,
} from 'app/service/client-payments.service';
import { DurationUnit, PaymentFormat, copyText, fromDays, paymentStatusClass, paymentStatusKey, toDays } from '../payment-format';
import { CANCEL_PAYMENT_REQUEST_QUESTION, deleteOfferQuestion, unlinkPaymentAccountQuestion } from '../payment-questions';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';
import {
  PAYPAL_APPS_URL,
  STRIPE_KEYS_URL,
  cleanCode,
  clipboardReader,
  paypalCodesProblem,
  paypalCodesState,
  readClipboard,
  stripeKeyKind,
  stripeKeyProblem,
} from '../payment-keys';

type PayPalField = 'clientId' | 'secret';

interface OfferForm {
  id: string | null;
  name: string;
  description: string;
  amount: number | null;
  currency: string;
  durationCount: number | null;
  durationUnit: DurationUnit;
}

/**
 * The coach's « Paiements » page (2026-11-30): the coach links their OWN Stripe (a restricted key) and/or PayPal (their
 * app's Client ID and Secret), their offers, and the payments asked of their clients. YoCoach takes no commission.
 * 2026-12-09: 3 short steps per method, a button that opens the right Stripe / PayPal page, and a pasted code is
 * checked at once (no need to find « Relier »).
 */
@Component({
  selector: 'app-coach-payments',
  standalone: true,
  imports: [CommonModule, FormsModule, FeatherModule, TranslateModule],
  templateUrl: './coach-payments.component.html',
  styleUrls: ['./coach-payments.component.scss'],
})
export class CoachPaymentsComponent implements OnInit, OnDestroy {
  readonly format: PaymentFormat;
  readonly statusKey = paymentStatusKey;
  readonly statusClass = paymentStatusClass;
  /** 2026-12-25: why a payment is « En cours de traitement » or « À vérifier ». */
  statusHint(p: ClientPayment): string {
    return p.progress === 'PROCESSING' ? 'PAY_PENDING_PROCESSING_NOTE' : 'PAY_PENDING_TO_VERIFY_NOTE';
  }
  readonly stripeKeysUrl = STRIPE_KEYS_URL;
  readonly paypalAppsUrl = PAYPAL_APPS_URL;
  /** « Coller » buttons, only when the browser can read what was copied. */
  readonly canPaste = !!clipboardReader();

  account: PaymentAccount | null = null;
  summary: PaymentsSummary | null = null;
  exporting = false;
  offers: CoachOffer[] = [];
  payments: ClientPayment[] = [];
  paymentsPage = 0;
  paymentsLast = true;

  loading = true;
  error = '';
  notice = '';

  stripeKey = '';
  stripeBusy = false;
  stripeError = '';
  paypalClientId = '';
  paypalSecret = '';
  paypalBusy = false;
  paypalError = '';

  offerForm: OfferForm | null = null;
  offerBusy = false;
  offerError = '';

  private destroy$ = new Subject<void>();
  /** The app's own question window (2026-12-09), instead of the browser's. */
  private readonly confirmDialog = inject(ConfirmDialogService);

  constructor(
    private payments$: ClientPaymentsService,
    private translate: TranslateService,
    private router: Router,
  ) {
    this.format = new PaymentFormat(translate);
  }

  ngOnInit(): void {
    this.load();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  private load(): void {
    this.loading = true;
    this.payments$.account().pipe(takeUntil(this.destroy$)).subscribe({
      next: (account) => {
        this.account = account;
        this.loading = false;
      },
      error: () => {
        this.error = this.translate.instant('PAY_ERROR');
        this.loading = false;
      },
    });
    this.reloadSummary();
    this.payments$.offers().pipe(takeUntil(this.destroy$)).subscribe({
      next: (offers) => (this.offers = offers),
      error: () => (this.error = this.translate.instant('PAY_ERROR')),
    });
    this.loadPayments(0);
  }

  private reloadSummary(): void {
    this.payments$.summary().pipe(takeUntil(this.destroy$)).subscribe({
      next: (summary) => (this.summary = summary),
      error: () => (this.summary = null),
    });
  }

  /** The figures and the list read again (2026-12-25: after a key is removed, payments under way may be to verify). */
  private reloadPayments(): void {
    this.reloadSummary();
    this.loadPayments(0);
  }

  /** The server's code (STRIPE_KEY_REFUSED...) as a sentence; any other error: the general one. */
  private linkError(err: { error?: unknown }): string {
    const body = err?.error as { error?: string } | string | undefined;
    const code = typeof body === 'string' ? body : body?.error;
    const key = code ? `PAY_ERR_${code}` : '';
    const text = key ? this.translate.instant(key) : '';
    return text && text !== key ? text : this.translate.instant('PAY_ERROR');
  }

  // ── Stripe (the coach's own account, a restricted key) ──
  linkStripe(): void {
    const key = this.stripeKey.trim();
    if (!key || this.stripeBusy) return;
    this.stripeBusy = true;
    this.stripeError = '';
    this.payments$.linkStripe(key).pipe(takeUntil(this.destroy$)).subscribe({
      next: (account) => {
        this.account = account;
        this.stripeKey = '';
        this.stripeBusy = false;
        this.notice = this.translate.instant('PAY_STRIPE_LINKED');
      },
      error: (err) => {
        this.stripeBusy = false;
        this.stripeError = this.linkError(err);
      },
    });
  }

  /** Ctrl+V / ⌘+V in the key box: the copied key replaces what was there, then is checked at once. */
  onStripePaste(event: ClipboardEvent): void {
    const text = cleanCode(event.clipboardData?.getData('text'));
    if (!text) return;
    event.preventDefault();
    this.useStripeKey(text);
  }

  /** « Coller » button. */
  async pasteStripe(): Promise<void> {
    const text = await this.pasted();
    if (text === null) {
      this.stripeError = this.translate.instant('PAY_PASTE_BLOCKED');
    } else if (!text) {
      this.stripeError = this.translate.instant('PAY_PASTE_EMPTY');
    } else {
      this.useStripeKey(text);
    }
  }

  /** A complete restricted key is checked by Stripe; the secret key (sk_…) or anything else is not even sent. */
  private useStripeKey(key: string): void {
    this.stripeKey = key;
    this.stripeError = '';
    const kind = stripeKeyKind(key);
    const problem = stripeKeyProblem(kind);
    if (problem) this.stripeError = this.translate.instant(problem);
    else if (kind === 'restricted') this.linkStripe();
  }

  async unlinkStripe(): Promise<void> {
    if (this.stripeBusy) return;
    const confirmed = await this.confirmDialog.ask(unlinkPaymentAccountQuestion('stripe'));
    if (!confirmed || this.stripeBusy) return;
    this.stripeBusy = true;
    this.payments$.unlinkStripe().pipe(takeUntil(this.destroy$)).subscribe({
      next: (account) => {
        this.account = account;
        this.stripeBusy = false;
        this.reloadPayments(); // 2026-12-25: payments under way may now be « À vérifier »
      },
      error: () => {
        this.stripeBusy = false;
        this.error = this.translate.instant('PAY_ERROR');
      },
    });
  }

  // ── PayPal (the coach's own app) ──
  linkPayPal(): void {
    const clientId = this.paypalClientId.trim();
    const secret = this.paypalSecret.trim();
    if (!clientId || !secret || this.paypalBusy) return;
    this.paypalBusy = true;
    this.paypalError = '';
    this.payments$.linkPayPal(clientId, secret).pipe(takeUntil(this.destroy$)).subscribe({
      next: (account) => {
        this.account = account;
        this.paypalClientId = '';
        this.paypalSecret = '';
        this.paypalBusy = false;
        this.notice = this.translate.instant('PAY_PAYPAL_LINKED');
      },
      error: (err) => {
        this.paypalBusy = false;
        this.paypalError = this.linkError(err);
      },
    });
  }

  /** Ctrl+V / ⌘+V in a PayPal box: the copied code replaces what was there; both codes there: checked at once. */
  onPayPalPaste(field: PayPalField, event: ClipboardEvent): void {
    const text = cleanCode(event.clipboardData?.getData('text'));
    if (!text) return;
    event.preventDefault();
    this.usePayPalCode(field, text);
  }

  /** « Coller » button of a PayPal box. */
  async pastePayPal(field: PayPalField): Promise<void> {
    const text = await this.pasted();
    if (text === null) {
      this.paypalError = this.translate.instant('PAY_PASTE_BLOCKED');
    } else if (!text) {
      this.paypalError = this.translate.instant('PAY_PASTE_EMPTY');
    } else {
      this.usePayPalCode(field, text);
    }
  }

  private usePayPalCode(field: PayPalField, code: string): void {
    if (field === 'clientId') this.paypalClientId = code;
    else this.paypalSecret = code;
    this.paypalError = '';
    const state = paypalCodesState(this.paypalClientId, this.paypalSecret);
    const problem = paypalCodesProblem(state);
    if (problem) this.paypalError = this.translate.instant(problem);
    else if (state === 'ready') this.linkPayPal();
  }

  /** What was copied, cleaned; null when the browser refuses. */
  private async pasted(): Promise<string | null> {
    const text = await readClipboard(clipboardReader());
    return text === null ? null : cleanCode(text);
  }

  async unlinkPayPal(): Promise<void> {
    if (this.paypalBusy) return;
    const confirmed = await this.confirmDialog.ask(unlinkPaymentAccountQuestion('paypal'));
    if (!confirmed || this.paypalBusy) return;
    this.paypalBusy = true;
    this.payments$.unlinkPayPal().pipe(takeUntil(this.destroy$)).subscribe({
      next: (account) => {
        this.account = account;
        this.paypalBusy = false;
        this.reloadPayments();
      },
      error: () => {
        this.paypalBusy = false;
        this.error = this.translate.instant('PAY_ERROR');
      },
    });
  }

  get paypalCurrencies(): string {
    return (this.account?.paypalCurrencies || []).join(', ');
  }

  // ── Offers ──
  newOffer(): void {
    this.offerError = '';
    this.offerForm = {
      id: null, name: '', description: '', amount: null,
      currency: this.offers[0]?.currency || this.account?.currencies?.[0] || 'EUR',
      durationCount: 1, durationUnit: 'months',
    };
  }

  editOffer(offer: CoachOffer): void {
    this.offerError = '';
    const duration = fromDays(offer.durationDays);
    this.offerForm = {
      id: offer.id, name: offer.name, description: offer.description || '', amount: Number(offer.amount),
      currency: offer.currency, durationCount: duration.count, durationUnit: duration.unit,
    };
  }

  closeOffer(): void {
    if (this.offerBusy) return;
    this.offerForm = null;
  }

  get offerValid(): boolean {
    const form = this.offerForm;
    return !!form && !!form.name.trim() && !!form.amount && form.amount >= 1
      && !!form.durationCount && form.durationCount >= 1 && toDays(form.durationCount, form.durationUnit) <= 730;
  }

  paypalTakes(currency: string): boolean {
    return (this.account?.paypalCurrencies || []).includes(currency);
  }

  saveOffer(): void {
    const form = this.offerForm;
    if (!form || !this.offerValid || this.offerBusy) return;
    this.offerBusy = true;
    this.offerError = '';
    const body = {
      name: form.name.trim(),
      description: form.description.trim(),
      amount: Number(form.amount),
      currency: form.currency,
      durationDays: toDays(Number(form.durationCount), form.durationUnit),
    };
    const save$ = form.id ? this.payments$.updateOffer(form.id, body) : this.payments$.createOffer(body);
    save$.pipe(takeUntil(this.destroy$)).subscribe({
      next: (saved) => {
        this.offers = form.id ? this.offers.map((o) => (o.id === saved.id ? saved : o)) : [...this.offers, saved];
        this.offerBusy = false;
        this.offerForm = null;
      },
      error: () => {
        this.offerBusy = false;
        this.offerError = this.translate.instant('PAY_OFFER_INVALID');
      },
    });
  }

  async archiveOffer(offer: CoachOffer): Promise<void> {
    const confirmed = await this.confirmDialog.ask(deleteOfferQuestion(offer.name));
    if (!confirmed) return;
    this.payments$.archiveOffer(offer.id).pipe(takeUntil(this.destroy$)).subscribe({
      next: () => (this.offers = this.offers.filter((o) => o.id !== offer.id)),
      error: () => (this.error = this.translate.instant('PAY_ERROR')),
    });
  }

  // ── At a glance, buying links, export ──
  get monthTotal(): string {
    const totals = this.summary?.receivedThisMonth || [];
    // Nothing yet: 0 in the coach's own currency (first offer, else the first currency of the account), not always euros.
    const currency = this.offers[0]?.currency || this.account?.currencies?.[0] || 'EUR';
    return totals.length ? totals.map((t) => this.format.money(t.amount, t.currency)).join(' · ') : this.format.money(0, currency);
  }

  async copyBuyLink(offer: CoachOffer): Promise<void> {
    if (!offer.buyUrl) return;
    this.notice = this.translate.instant((await copyText(offer.buyUrl)) ? 'PAY_BUY_LINK_COPIED' : 'PAY_ERROR');
  }

  exportCsv(): void {
    if (this.exporting) return;
    this.exporting = true;
    this.payments$.exportCsv().pipe(takeUntil(this.destroy$)).subscribe({
      next: (file) => {
        const url = URL.createObjectURL(file);
        const link = document.createElement('a');
        link.href = url;
        link.download = `paiements-${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        this.exporting = false;
      },
      error: () => {
        this.exporting = false;
        this.error = this.translate.instant('PAY_ERROR');
      },
    });
  }

  // ── Payments ──
  loadPayments(page: number): void {
    this.payments$.list(page, 20).pipe(takeUntil(this.destroy$)).subscribe({
      next: (result) => {
        this.payments = page === 0 ? result.content : [...this.payments, ...result.content];
        this.paymentsPage = result.number;
        this.paymentsLast = result.number + 1 >= result.totalPages;
      },
      error: () => (this.error = this.translate.instant('PAY_ERROR')),
    });
  }

  async copyLink(payment: ClientPayment): Promise<void> {
    if (!payment.payUrl) return;
    this.notice = this.translate.instant((await copyText(payment.payUrl)) ? 'PAY_LINK_COPIED' : 'PAY_ERROR');
  }

  async cancelRequest(payment: ClientPayment): Promise<void> {
    const confirmed = await this.confirmDialog.ask(CANCEL_PAYMENT_REQUEST_QUESTION);
    if (!confirmed) return;
    this.payments$.cancelRequest(payment.id).pipe(takeUntil(this.destroy$)).subscribe({
      next: () => (this.payments = this.payments.filter((p) => p.id !== payment.id)),
      error: () => (this.error = this.translate.instant('PAY_ERROR')),
    });
  }

  openClient(payment: ClientPayment): void {
    void this.router.navigate(['/clients/profil-client', payment.clientId], { queryParams: { tab: 'payments' } });
  }

  goBack(): void {
    window.history.back();
  }
}
