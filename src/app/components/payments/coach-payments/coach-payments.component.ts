import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { FeatherModule } from 'angular-feather';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Subject, takeUntil } from 'rxjs';
import {
  ClientPayment,
  ClientPaymentsService,
  BuyStatus,
  CoachOffer,
  CoachOfferRequest,
  CoachPromotion,
  CoachPromotionRequest,
  OfferChoices,
  PaymentAccount,
  PaymentsSummary,
} from 'app/service/client-payments.service';
import { DurationUnit, PaymentFormat, chargeErrorKey, copyText, fromDays, paymentStatusClass, paymentStatusKey, toDays } from '../payment-format';
import { CANCEL_PAYMENT_REQUEST_QUESTION, deleteOfferQuestion, deletePromotionQuestion, unlinkPaymentAccountQuestion } from '../payment-questions';
import { RefundFormComponent, refundableMinor } from '../refund-form.component';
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
import { goBackInApp } from '../../../service/back-navigation.service';

type PayPalField = 'clientId' | 'secret';

interface OfferForm {
  id: string | null;
  name: string;
  description: string;
  amount: number | null;
  currency: string;
  durationCount: number | null;
  durationUnit: DurationUnit;
  /** 2026-12-28: the client may let their card be charged at each renewal. */
  autoRenew: boolean;
  /** 2026-12-28: given at once after the purchase ("": nothing). */
  workoutProgramId: string;
  nutritionProgramId: string;
  questionnaireId: string;
}

/** 2026-12-28: a promotion being made or changed. */
interface PromotionForm {
  id: string | null;
  name: string;
  /** With a code the client types, or for everyone (no code). */
  withCode: boolean;
  code: string;
  kind: 'percent' | 'amount';
  percentOff: number | null;
  amountOff: number | null;
  currency: string;
  /** Empty: all the offers. */
  offerIds: string[];
  startsOn: string;
  endsOn: string;
  maxUses: number | null;
  onRenewals: boolean;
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
  imports: [CommonModule, FormsModule, FeatherModule, TranslateModule, RouterLink, RefundFormComponent],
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
  /** 2026-12-28: the buying links sell now, or why not (null: not known). */
  buyStatus: BuyStatus | null = null;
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
  /** 2026-12-28: the library programs and questionnaires an offer can give (read when the offer window opens). */
  choices: OfferChoices | null = null;

  /** 2026-12-28: the rights of the Stripe key asked again. */
  rightsBusy = false;

  /** 2026-12-28: the coach's promotions (with a code, or for everyone). */
  promotions: CoachPromotion[] = [];
  promotionForm: PromotionForm | null = null;
  promotionBusy = false;
  promotionError = '';

  /** 2026-12-28: the payment being refunded (its panel open). */
  refunding: ClientPayment | null = null;
  readonly canRefund = (payment: ClientPayment): boolean => refundableMinor(payment) > 0;
  readonly chargeErrorKey = chargeErrorKey;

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
    this.payments$.promotions().pipe(takeUntil(this.destroy$)).subscribe({
      next: (promotions) => (this.promotions = promotions),
      error: () => (this.promotions = []),
    });
    this.payments$.buyStatus().pipe(takeUntil(this.destroy$)).subscribe({
      next: (status) => (this.buyStatus = status),
      error: () => (this.buyStatus = null),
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

  /** 2026-12-28: « Vérifier à nouveau » once the coach added the rights to the key in Stripe. */
  checkRights(): void {
    if (this.rightsBusy) return;
    this.rightsBusy = true;
    this.payments$.checkStripeRights().pipe(takeUntil(this.destroy$)).subscribe({
      next: (account) => {
        this.account = account;
        this.rightsBusy = false;
        this.notice = this.translate.instant(account.stripeCanCharge !== false && account.stripeCanRefund !== false
          ? 'PAY_RIGHTS_NOW_OK' : 'PAY_RIGHTS_STILL_MISSING');
      },
      error: () => {
        this.rightsBusy = false;
        this.error = this.translate.instant('PAY_ERROR');
      },
    });
  }

  /** Stripe said a right is missing (null: not known yet, nothing is said). */
  get rightsMissing(): boolean {
    const account = this.account;
    return !!account?.stripeConnected && !account.stripeKeyRefused
      && (account.stripeCanCharge === false || account.stripeCanRefund === false);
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
      autoRenew: !!this.account?.stripeConnected,
      workoutProgramId: '', nutritionProgramId: '', questionnaireId: '',
    };
    this.loadChoices();
  }

  editOffer(offer: CoachOffer): void {
    this.offerError = '';
    const duration = fromDays(offer.durationDays);
    this.offerForm = {
      id: offer.id, name: offer.name, description: offer.description || '', amount: Number(offer.amount),
      currency: offer.currency, durationCount: duration.count, durationUnit: duration.unit,
      autoRenew: !!offer.autoRenew,
      workoutProgramId: offer.workoutProgramId || '',
      nutritionProgramId: offer.nutritionProgramId || '',
      questionnaireId: offer.questionnaireId || '',
    };
    this.loadChoices();
  }

  /** Read once per visit; a program gone from the library still shows by its name until changed. */
  private loadChoices(): void {
    if (this.choices) return;
    this.payments$.offerChoices().pipe(takeUntil(this.destroy$)).subscribe({
      next: (choices) => (this.choices = choices),
      error: () => (this.choices = { workouts: [], nutrition: [], questionnaires: [] }),
    });
  }

  /** The program or questionnaire chosen, when it is no longer in the library (removed): kept until changed. */
  missingChoice(kind: 'workouts' | 'nutrition' | 'questionnaires', id: string): boolean {
    return !!id && !!this.choices && !this.choices[kind].some((choice) => choice.id === id);
  }

  /** What an offer gives at once, for its card: « Full Body · Bilan de départ ». */
  offerGives(offer: CoachOffer): string {
    return [offer.workoutProgramName, offer.nutritionProgramName, offer.questionnaireName].filter(Boolean).join(' · ');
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
    const body: CoachOfferRequest = {
      name: form.name.trim(),
      description: form.description.trim(),
      amount: Number(form.amount),
      currency: form.currency,
      durationDays: toDays(Number(form.durationCount), form.durationUnit),
      autoRenew: form.autoRenew,
      workoutProgramId: form.workoutProgramId,
      nutritionProgramId: form.nutritionProgramId,
      questionnaireId: form.questionnaireId,
    };
    const save$ = form.id ? this.payments$.updateOffer(form.id, body) : this.payments$.createOffer(body);
    save$.pipe(takeUntil(this.destroy$)).subscribe({
      next: (saved) => {
        this.offers = form.id ? this.offers.map((o) => (o.id === saved.id ? saved : o)) : [...this.offers, saved];
        this.offerBusy = false;
        this.offerForm = null;
      },
      error: (err) => {
        this.offerBusy = false;
        const code = err?.error?.error;
        this.offerError = this.translate.instant(code === 'OFFER_PROGRAM_INVALID' || code === 'OFFER_QUESTIONNAIRE_INVALID'
          ? 'PAY_ERR_' + code : 'PAY_OFFER_INVALID');
        if (code === 'OFFER_PROGRAM_INVALID' || code === 'OFFER_QUESTIONNAIRE_INVALID') {
          this.choices = null;
          this.loadChoices();
        }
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

  // ── Promotions (2026-12-28) ──
  newPromotion(): void {
    this.promotionError = '';
    this.promotionForm = {
      id: null, name: '', withCode: true, code: '', kind: 'percent', percentOff: 20, amountOff: null,
      currency: this.offers[0]?.currency || this.account?.currencies?.[0] || 'EUR',
      offerIds: [], startsOn: '', endsOn: '', maxUses: null, onRenewals: false,
    };
  }

  editPromotion(promotion: CoachPromotion): void {
    this.promotionError = '';
    this.promotionForm = {
      id: promotion.id, name: promotion.name, withCode: !!promotion.code, code: promotion.code || '',
      kind: promotion.percentOff ? 'percent' : 'amount', percentOff: promotion.percentOff,
      amountOff: promotion.amountOff ? Number(promotion.amountOff) : null,
      currency: promotion.currency || this.offers[0]?.currency || this.account?.currencies?.[0] || 'EUR',
      offerIds: [...promotion.offerIds], startsOn: promotion.startsOn || '', endsOn: promotion.endsOn || '',
      maxUses: promotion.maxUses, onRenewals: promotion.onRenewals,
    };
  }

  closePromotion(): void {
    if (this.promotionBusy) return;
    this.promotionForm = null;
  }

  /** A code: letters, digits, - and _ (3 to 30), in capitals. */
  cleanPromotionCode(): void {
    const form = this.promotionForm;
    if (form) form.code = form.code.toUpperCase().replace(/\s+/g, '');
  }

  togglePromotionOffer(offerId: string): void {
    const form = this.promotionForm;
    if (!form) return;
    form.offerIds = form.offerIds.includes(offerId) ? form.offerIds.filter((id) => id !== offerId) : [...form.offerIds, offerId];
  }

  get promotionValid(): boolean {
    const form = this.promotionForm;
    if (!form || !form.name.trim()) return false;
    if (form.withCode && !/^[A-Z0-9_-]{3,30}$/.test(form.code)) return false;
    if (form.kind === 'percent' && !(Number(form.percentOff) >= 1 && Number(form.percentOff) <= 95)) return false;
    if (form.kind === 'amount' && !(Number(form.amountOff) > 0)) return false;
    if (form.startsOn && form.endsOn && form.endsOn < form.startsOn) return false;
    return form.maxUses === null || (form.maxUses as unknown) === '' || Number(form.maxUses) >= 1;
  }

  savePromotion(): void {
    const form = this.promotionForm;
    if (!form || !this.promotionValid || this.promotionBusy) return;
    this.promotionBusy = true;
    this.promotionError = '';
    const body: CoachPromotionRequest = {
      name: form.name.trim(),
      code: form.withCode ? form.code : null,
      percentOff: form.kind === 'percent' ? Number(form.percentOff) : null,
      amountOff: form.kind === 'amount' ? Number(form.amountOff) : null,
      currency: form.kind === 'amount' ? form.currency : null,
      offerIds: form.offerIds,
      startsOn: form.startsOn || null,
      endsOn: form.endsOn || null,
      maxUses: form.maxUses === null || (form.maxUses as unknown) === '' ? null : Number(form.maxUses),
      onRenewals: form.onRenewals,
    };
    const save$ = form.id ? this.payments$.updatePromotion(form.id, body) : this.payments$.createPromotion(body);
    save$.pipe(takeUntil(this.destroy$)).subscribe({
      next: (saved) => {
        this.promotions = form.id ? this.promotions.map((p) => (p.id === saved.id ? saved : p)) : [saved, ...this.promotions];
        this.promotionBusy = false;
        this.promotionForm = null;
      },
      error: (err) => {
        this.promotionBusy = false;
        const code = err?.error?.error;
        const key = typeof code === 'string' && code.startsWith('PROMO_') ? 'PAY_PROMO_SAVE_' + code : '';
        const text = key ? this.translate.instant(key) : '';
        this.promotionError = text && text !== key ? text : this.translate.instant('PAY_ERROR');
      },
    });
  }

  async archivePromotion(promotion: CoachPromotion): Promise<void> {
    if (!(await this.confirmDialog.ask(deletePromotionQuestion(promotion.name)))) return;
    this.payments$.archivePromotion(promotion.id).pipe(takeUntil(this.destroy$)).subscribe({
      next: () => (this.promotions = this.promotions.filter((p) => p.id !== promotion.id)),
      error: () => (this.error = this.translate.instant('PAY_ERROR')),
    });
  }

  /** « −20 % » or « −30,00 TND ». */
  promotionReduction(promotion: CoachPromotion): string {
    return promotion.percentOff ? `−${promotion.percentOff} %`
      : `−${this.format.money(promotion.amountOff || '0', promotion.currency || 'EUR')}`;
  }

  /** The offers a promotion is for, by name (empty: all). */
  promotionOffers(promotion: CoachPromotion): string {
    return promotion.offerIds.map((id) => this.offers.find((offer) => offer.id === id)?.name).filter(Boolean).join(', ');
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

  /** 2026-12-28: « Rembourser » opens its panel under the payment. */
  openRefund(payment: ClientPayment): void {
    this.notice = '';
    this.error = '';
    this.refunding = payment;
  }

  refunded(message: string): void {
    this.refunding = null;
    this.notice = message;
    this.reloadPayments();
  }

  openClient(payment: ClientPayment): void {
    void this.router.navigate(['/clients/profil-client', payment.clientId], { queryParams: { tab: 'payments' } });
  }

  goBack(): void {
    goBackInApp('/coach-dashboard');
  }
}
