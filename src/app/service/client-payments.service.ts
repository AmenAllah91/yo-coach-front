import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';

/**
 * Clients pay their coach (2026-11-30): each coach links their OWN Stripe or PayPal account (YoCoach has none for
 * this), the money goes straight there, YoCoach takes no commission. Server: coach-empire, /api/payments (signed in)
 * and /public/pay (the payment link).
 */

/** The coach's own Stripe and PayPal, as linked (never a secret: only the last characters). */
export interface PaymentAccount {
  stripeConnected: boolean;
  stripeKeyHint: string | null;
  /** rk_test_ key: Stripe's test mode, no real money. */
  stripeTestMode: boolean;
  paypalConnected: boolean;
  paypalClientIdHint: string | null;
  /** PayPal sandbox app: test mode, no real money. */
  paypalSandbox: boolean;
  /**
   * 2026-12-25: Stripe (or PayPal) refuses the linked key (deleted, rolled, permission taken away): clients cannot pay,
   * and payments under way cannot be checked until the coach links a new key.
   */
  stripeKeyRefused?: boolean;
  paypalKeyRefused?: boolean;
  currencies: string[];
  /** The currencies PayPal takes (the others: card only). */
  paypalCurrencies: string[];
  /**
   * 2026-12-28: what the coach's Stripe key may do. false: Stripe refused (the coach adds the right in Stripe, then
   * « Vérifier à nouveau »); null: not known yet.
   */
  stripeCanCharge?: boolean | null;
  stripeCanRefund?: boolean | null;
}

export interface CoachOffer {
  id: string;
  name: string;
  description: string | null;
  amountMinor: number;
  /** "150.00" */
  amount: string;
  currency: string;
  durationDays: number;
  /** The offer's public buying link: a new client buys it, then joins the coach. */
  buyUrl: string | null;
  /** 2026-12-28: the client may let their card be charged at each renewal. */
  autoRenew?: boolean;
  /** 2026-12-28: given to the client after the purchase (their own library). */
  workoutProgramId?: string | null;
  workoutProgramName?: string | null;
  nutritionProgramId?: string | null;
  nutritionProgramName?: string | null;
  questionnaireId?: string | null;
  questionnaireName?: string | null;
}

export interface CoachOfferRequest {
  name: string;
  description: string;
  amount: number;
  currency: string;
  durationDays: number;
  autoRenew?: boolean;
  /** "" removes it. */
  workoutProgramId?: string;
  nutritionProgramId?: string;
  questionnaireId?: string;
}

/** 2026-12-28: a promotion of the coach: with a code typed by the client, or for everyone (no code). */
export interface CoachPromotion {
  id: string;
  name: string;
  code: string | null;
  percentOff: number | null;
  amountOffMinor: number | null;
  amountOff: string | null;
  currency: string | null;
  /** Empty: all the offers. */
  offerIds: string[];
  startsOn: string | null;
  endsOn: string | null;
  maxUses: number | null;
  usedCount: number;
  onRenewals: boolean;
  state: 'ACTIVE' | 'SCHEDULED' | 'ENDED' | 'USED_UP';
}

export interface CoachPromotionRequest {
  name: string;
  code: string | null;
  percentOff: number | null;
  amountOff: number | null;
  currency: string | null;
  offerIds: string[];
  startsOn: string | null;
  endsOn: string | null;
  maxUses: number | null;
  onRenewals: boolean;
}

/** 2026-12-28: the coach's library programs and questionnaires an offer can give at once. */
export interface OfferChoice {
  id: string;
  name: string;
}

export interface OfferChoices {
  workouts: OfferChoice[];
  nutrition: OfferChoice[];
  questionnaires: OfferChoice[];
}

/** 2026-12-28: what the coach's page shows of the coach on the payment pages. */
export interface CoachBrand {
  name: string;
  logo: string | null;
  color: string | null;
}

/** 2026-12-28: a promotion as the payment pages show it. */
export interface PromotionShown {
  name: string;
  amountBefore: string;
  endsOn: string | null;
  code: string | null;
}

export type PaymentStatus = 'PENDING' | 'PAID' | 'CANCELLED';

export interface ClientPayment {
  id: string;
  clientId: string;
  clientName: string | null;
  offerName: string;
  offerDescription: string | null;
  amountMinor: number;
  amount: string;
  currency: string;
  durationDays: number;
  status: PaymentStatus;
  method: 'STRIPE' | 'PAYPAL' | null;
  /** The link the client pays from (pending only). */
  payUrl: string | null;
  createdAt: string;
  paidAt: string | null;
  coveredFrom: string | null;
  coveredUntil: string | null;
  renewal: boolean;
  /** 2026-12-25: paid in test mode (Stripe test key, PayPal sandbox): no real money, never counted, no paid period. */
  test?: boolean;
  /**
   * 2026-12-25, a payment still waiting: PROCESSING (the client paid, the money is on its way, e.g. a bank debit:
   * confirmed automatically), TO_VERIFY (YoCoach cannot read it at Stripe or PayPal: the coach checks there). Neither
   * can be paid again (no `payUrl`).
   */
  progress?: PaymentProgress | null;
  /** 2026-12-28: paid: the next period will be charged on the saved card; waiting: the charge is planned. */
  autoRenew?: boolean;
  cardLabel?: string | null;
  /** Waiting: the day the saved card is charged. */
  chargeOn?: string | null;
  /** The last charge did not go through: DECLINED, AUTHENTICATION_REQUIRED, NO_RIGHT... */
  chargeError?: string | null;
  refundedMinor?: number;
  /** "50.00" when something was refunded. */
  refunded?: string | null;
  /** Fully refunded or ended by the refund: the paid days stopped. */
  refundEndedPeriod?: boolean;
  promotionName?: string | null;
  /** The price before the promotion. */
  amountBeforePromotion?: string | null;
}

/** 2026-12-28: where the automatic renewal of a client stands. */
export interface AutoRenew {
  active: boolean;
  cardLabel: string | null;
  nextChargeOn: string | null;
  amount: string;
  currency: string;
  error: string | null;
}

export type PaymentProgress = 'PROCESSING' | 'TO_VERIFY';

/**
 * PAID: a paid period covers today. PENDING: asked, nothing covers today. PROCESSING (2026-12-25): the payment asked is
 * on its way or being checked. EXPIRED: paid before. NONE: never.
 */
export type ClientPaymentState = 'PAID' | 'PENDING' | 'PROCESSING' | 'EXPIRED' | 'NONE';

export interface ClientPayments {
  state: ClientPaymentState;
  paidUntil: string | null;
  pending: ClientPayment | null;
  history: ClientPayment[];
  /** 2026-12-28: null when nothing renews automatically. */
  autoRenew?: AutoRenew | null;
}

/** The coach's payments at a glance. */
export interface PaymentsSummary {
  receivedThisMonth: { currency: string; amountMinor: number; amount: string }[];
  pendingCount: number;
  pending: ClientPayment[];
  ended: { clientId: string; clientName: string | null; offerName: string; endedOn: string }[];
  /** 2026-12-25: payments waiting that YoCoach cannot read (key refused or removed...): to check in Stripe or PayPal. */
  toVerifyCount?: number;
}

export interface PaymentPage<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  number: number;
}

/** What the payment link shows (no sign-in). */
export interface PublicPayment {
  coachName: string;
  offerName: string;
  offerDescription: string | null;
  amount: string;
  currency: string;
  durationDays: number;
  /** 2026-12-25: PROCESSING or TO_VERIFY: paid (or perhaps paid) and being confirmed: nothing to pay. */
  status: PaymentStatus | PaymentProgress;
  paidUntil: string | null;
  card: boolean;
  paypal: boolean;
  /** Bought from the offer's public link: once paid, `joinUrl` is where they create their account with the coach. */
  newClient: boolean;
  joinUrl: string | null;
  /** 2026-12-25: CANCELLED because the coach no longer coaches the client (archived, removed, another coach). */
  closedReason?: 'CLIENT_LEFT' | null;
  /** 2026-12-25: paid in test mode: no real money was taken. */
  test?: boolean;
  /** 2026-12-28: the coach's name, logo and color: the page is the coach's, not YoCoach's. */
  brand?: CoachBrand | null;
  /** 2026-12-28: the client may let the card be charged at each renewal (checkbox, ticked). */
  autoRenew?: boolean;
  /** Paid: the next automatic charge (or waiting: the planned charge), and on which card. */
  chargeOn?: string | null;
  cardLabel?: string | null;
  promotionName?: string | null;
  amountBeforePromotion?: string | null;
  /** The coach has codes: the page shows the « Code promo » field. */
  promoCodes?: boolean;
  /** Paid: what comes next (ACCOUNT, ONBOARDING, QUESTIONNAIRE, PROGRAM). */
  nextSteps?: NextStep[];
}

export type NextStep = 'ACCOUNT' | 'ONBOARDING' | 'QUESTIONNAIRE' | 'PROGRAM';

/** The public buying page of an offer (no sign-in). */
export interface PublicOffer {
  coachName: string;
  offerName: string;
  offerDescription: string | null;
  amount: string;
  currency: string;
  durationDays: number;
  card: boolean;
  paypal: boolean;
  /** 2026-12-28: false when the coach takes no new client now (the page says so instead of letting someone pay). */
  newClients?: boolean;
  brand?: CoachBrand | null;
  autoRenew?: boolean;
  /** A promotion for everyone lowers the price: `amount` is already lowered. */
  promotion?: PromotionShown | null;
  promoCodes?: boolean;
}

/** 2026-12-28: the price with a code typed on the buying page. */
export interface PricePreview {
  amount: string;
  currency: string;
  promotion: PromotionShown | null;
}

/** 2026-12-28: `amount` null: all that is left; `viaProvider` false: only noted (cash, bank transfer...). */
export interface RefundRequest {
  amount: number | null;
  viaProvider: boolean;
  endPeriod: boolean;
}

/** 2026-12-28: the coach's buying links sell now, or why not. */
export interface BuyStatus {
  open: boolean;
  reason: 'NO_JOIN_LINK' | 'CLIENT_LIMIT' | null;
}

@Injectable({ providedIn: 'root' })
export class ClientPaymentsService {
  private readonly api = `${environment.baseApiUrl}/api/payments`;
  private readonly publicApi = `${environment.baseApiUrl}/public/pay`;

  constructor(private http: HttpClient) {}

  // ── Coach: where the money goes ──
  account(): Observable<PaymentAccount> {
    return this.http.get<PaymentAccount>(`${this.api}/account`);
  }

  /** The coach's restricted Stripe key (rk_...): checked with Stripe, then kept encrypted. */
  linkStripe(key: string): Observable<PaymentAccount> {
    return this.http.put<PaymentAccount>(`${this.api}/account/stripe`, { key });
  }

  unlinkStripe(): Observable<PaymentAccount> {
    return this.http.delete<PaymentAccount>(`${this.api}/account/stripe`);
  }

  /** The Client ID and Secret of the coach's PayPal app: checked with PayPal, the secret kept encrypted. */
  linkPayPal(clientId: string, secret: string): Observable<PaymentAccount> {
    return this.http.put<PaymentAccount>(`${this.api}/account/paypal`, { clientId, secret });
  }

  unlinkPayPal(): Observable<PaymentAccount> {
    return this.http.delete<PaymentAccount>(`${this.api}/account/paypal`);
  }

  /** 2026-12-28: « Vérifier à nouveau » the rights of the Stripe key (after the coach added some in Stripe). */
  checkStripeRights(): Observable<PaymentAccount> {
    return this.http.post<PaymentAccount>(`${this.api}/account/stripe/rights`, {});
  }

  // ── Coach: promotions (2026-12-28) ──
  promotions(): Observable<CoachPromotion[]> {
    return this.http.get<CoachPromotion[]>(`${this.api}/promotions`);
  }

  createPromotion(promotion: CoachPromotionRequest): Observable<CoachPromotion> {
    return this.http.post<CoachPromotion>(`${this.api}/promotions`, promotion);
  }

  updatePromotion(id: string, promotion: CoachPromotionRequest): Observable<CoachPromotion> {
    return this.http.put<CoachPromotion>(`${this.api}/promotions/${encodeURIComponent(id)}`, promotion);
  }

  archivePromotion(id: string): Observable<void> {
    return this.http.delete<void>(`${this.api}/promotions/${encodeURIComponent(id)}`);
  }

  // ── Coach: refunds and automatic renewal (2026-12-28) ──
  refund(paymentId: string, request: RefundRequest): Observable<ClientPayment> {
    return this.http.post<ClientPayment>(`${this.api}/${encodeURIComponent(paymentId)}/refund`, request);
  }

  stopAutoRenew(clientId: string): Observable<ClientPayments> {
    return this.http.post<ClientPayments>(`${this.api}/clients/${encodeURIComponent(clientId)}/auto-renew/stop`, {});
  }

  // ── Coach: offers ──
  offers(): Observable<CoachOffer[]> {
    return this.http.get<CoachOffer[]>(`${this.api}/offers`);
  }

  /** 2026-12-28: what an offer can give at once (library programs, questionnaires). */
  offerChoices(): Observable<OfferChoices> {
    return this.http.get<OfferChoices>(`${this.api}/offers/choices`);
  }

  /** 2026-12-28: the offers' buying links sell now, or why not (sign-up link off, no free client slot). */
  buyStatus(): Observable<BuyStatus> {
    return this.http.get<BuyStatus>(`${this.api}/offers/buy-status`, { headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' } });
  }

  createOffer(offer: CoachOfferRequest): Observable<CoachOffer> {
    return this.http.post<CoachOffer>(`${this.api}/offers`, offer);
  }

  updateOffer(id: string, offer: CoachOfferRequest): Observable<CoachOffer> {
    return this.http.put<CoachOffer>(`${this.api}/offers/${encodeURIComponent(id)}`, offer);
  }

  archiveOffer(id: string): Observable<void> {
    return this.http.delete<void>(`${this.api}/offers/${encodeURIComponent(id)}`);
  }

  // ── Coach: payments asked of clients ──
  /** `amount`: a price for this client only (null: the offer's price). */
  requestPayment(clientId: string, offerId: string, postInChat = true, amount: number | null = null): Observable<ClientPayment> {
    return this.http.post<ClientPayment>(`${this.api}/requests`, { clientId, offerId, postInChat, amount });
  }

  summary(): Observable<PaymentsSummary> {
    return this.http.get<PaymentsSummary>(`${this.api}/summary`);
  }

  /** The paid payments as a spreadsheet file (CSV, opened by Excel). */
  exportCsv(): Observable<Blob> {
    return this.http.get(`${this.api}/export`, { responseType: 'blob' });
  }

  cancelRequest(paymentId: string): Observable<void> {
    return this.http.delete<void>(`${this.api}/requests/${encodeURIComponent(paymentId)}`);
  }

  forClient(clientId: string): Observable<ClientPayments> {
    return this.http.get<ClientPayments>(`${this.api}/clients/${encodeURIComponent(clientId)}`);
  }

  list(page = 0, size = 20): Observable<PaymentPage<ClientPayment>> {
    const params = new HttpParams().set('page', page).set('size', size);
    return this.http.get<PaymentPage<ClientPayment>>(this.api, { params });
  }

  // ── Client ──
  mine(): Observable<ClientPayments> {
    return this.http.get<ClientPayments>(`${this.api}/me`);
  }

  /** 2026-12-28: the client stops their automatic renewal. */
  stopMyAutoRenew(): Observable<ClientPayments> {
    return this.http.post<ClientPayments>(`${this.api}/me/auto-renew/stop`, {});
  }

  // ── The payment link (no sign-in) ──
  publicPayment(token: string): Observable<PublicPayment> {
    return this.http.get<PublicPayment>(`${this.publicApi}/${encodeURIComponent(token)}`);
  }

  /** `autoRenew` (2026-12-28): the client's choice of the automatic renewal, when the offer has it. */
  startStripe(token: string, autoRenew: boolean | null = null): Observable<{ url: string }> {
    return this.http.post<{ url: string }>(`${this.publicApi}/${encodeURIComponent(token)}/stripe`, { autoRenew });
  }

  /** 2026-12-28: a promo code typed on the payment page: the page with the lowered price. */
  applyPromo(token: string, code: string): Observable<PublicPayment> {
    return this.http.post<PublicPayment>(`${this.publicApi}/${encodeURIComponent(token)}/promo`, { code },
      { headers: { 'X-Skip-Toast': 'true' } });
  }

  startPayPal(token: string): Observable<{ url: string }> {
    return this.http.post<{ url: string }>(`${this.publicApi}/${encodeURIComponent(token)}/paypal`, {});
  }

  confirm(token: string): Observable<PublicPayment> {
    return this.http.post<PublicPayment>(`${this.publicApi}/${encodeURIComponent(token)}/confirm`, {});
  }

  // ── The public buying link of an offer (no sign-in) ──
  publicOffer(buyToken: string): Observable<PublicOffer> {
    return this.http.get<PublicOffer>(`${environment.baseApiUrl}/public/offers/${encodeURIComponent(buyToken)}`);
  }

  /** 2026-12-28: the price with a code typed on the buying page (nothing kept). */
  previewPromo(buyToken: string, code: string): Observable<PricePreview> {
    return this.http.post<PricePreview>(`${environment.baseApiUrl}/public/offers/${encodeURIComponent(buyToken)}/promo`,
      { code }, { headers: { 'X-Skip-Toast': 'true' } });
  }

  /**
   * `method`: CARD or PAYPAL; answers Stripe's or PayPal's page. 2026-12-28: `promoCode` typed, `autoRenew` the
   * client's choice of the automatic renewal (card only).
   */
  buy(buyToken: string, name: string, email: string, method: 'CARD' | 'PAYPAL', promoCode: string | null = null,
      autoRenew: boolean | null = null): Observable<{ url: string }> {
    return this.http.post<{ url: string }>(`${environment.baseApiUrl}/public/offers/${encodeURIComponent(buyToken)}/buy`,
      { name, email, method, promoCode, autoRenew });
  }
}

/** "150.00", "EUR" → "150,00 €" (in the page's language). */
export function formatMoney(amount: string | number, currency: string, locale: string): string {
  const value = typeof amount === 'number' ? amount : Number(amount);
  try {
    // 2026-12-19: a whole amount without its zeros (« 150 TND », not « 150,000 TND » that reads as 150 thousand).
    const whole = Number.isFinite(value) && Math.round(value * 1000) % 1000 === 0;
    return new Intl.NumberFormat(locale, { style: 'currency', currency, ...(whole ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : {}) })
      .format(value);
  } catch {
    return `${amount} ${currency}`;
  }
}
