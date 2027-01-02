/** SUB-13: subscription state of the connected coach, computed by YoSales (CE GET /api/billing/subscription-state). */
export type CoachSubscriptionStatus = 'TRIAL' | 'ACTIVE' | 'PAST_DUE' | 'EXPIRED' | 'CANCELLED' | 'PENDING';

export interface CoachSubscriptionState {
  customerId?: number | null;
  subscriptionId?: number | null;
  /** Null when the coach has no subscription. */
  status?: CoachSubscriptionStatus | null;
  readOnly: boolean;
  /**
   * An offered period is running (it decides the rights). 2026-12-18: personal invitation shown as « Invité » only;
   * since the audit of 2026-12-29 (G3) the screens go by {@link isInvitedCoach}, not by this alone.
   */
  complimentary?: boolean;
  /** Audit 2026-12-29 (G3): why the access is offered (PAYMENT_INCIDENT included). */
  complimentaryReason?: string | null;
  /**
   * Audit 2026-12-29 (G3, sent by YoSales): « Invité, rien à payer ». False for a paying coach given a free period, an
   * invoice still to pay or a payment-incident access. Absent from an older server: {@link complimentary} decides.
   */
  invited?: boolean | null;
  /** End (exclusive) of the offered period, null without end (sent by YoCoach since the official launch, 2026-12-29). */
  complimentaryEndsAt?: string | null;
  /**
   * 2026-12-29: YoCoach is officially launched. From then on an invited coach sees the last day of his offered access
   * and can choose a subscription (before, no date and no price).
   */
  launched?: boolean | null;
  trialEndsAt?: string | null;
  /** Days of trial left in the coach's time zone, today included (1 = last day, 0 = over). Null outside a trial. */
  trialDaysLeft?: number | null;
  /** Start of the current paid period (ISO); null before the first payment. */
  currentPeriodStart?: string | null;
  currentPeriodEnd?: string | null;
  planId?: number | null;
  planName?: string | null;
  billingCycle?: 'MONTHLY' | 'YEARLY' | string | null;
  /**
   * Free plan (2026-11-10): status ACTIVE on a plan priced 0: no end date, nothing to pay, limited by maxActiveClients.
   * A paid plan is chosen on the payment screen (checkout), like after a trial.
   */
  freePlan?: boolean;
  maxActiveClients?: number | null;
  brandingAllowed: boolean;
  /** IA-23 (added by CE): website / app colors and logo allowed, with the yes / no of the plan. Absent = brandingAllowed. */
  websiteAllowed?: boolean | null;
  themeAllowed?: boolean | null;
  /**
   * Plan features (2026-11-11, added by CE): every feature of the plan set in YoSales, with the answer of the server
   * (allowed false = locked). Empty or absent when the product has no catalog.
   */
  features?: CoachFeature[] | null;
  /**
   * 2026-12-19 (added by CE): once this subscription is blocked, the coach's clients see « Programme en pause » in place
   * of their programs (false for an invited coach, the free plan, or when the admin switched the rule off).
   */
  clientProgramsPause?: boolean;
  /** Active clients of the coach, demo client excluded (added by CE, SUB-22). */
  activeClients?: number | null;
  /**
   * Test 15 (2026-12-19, added by CE): moved to the free plan with more active clients than it allows (readOnly is then
   * true). The coach keeps maxActiveClients of them (the others are archived) or chooses a plan.
   */
  freePlanOverLimit?: boolean;
  /** With freePlanOverLimit: how many active clients to archive to fit the free plan. */
  clientsToArchive?: number | null;
  openInvoiceId?: number | null;
  /** SUB-35: cancelled by the coach; access until accessUntil, then read-only. */
  cancelAtPeriodEnd?: boolean;
  accessUntil?: string | null;
  /** Last day to pay the open invoice (yyyy-MM-dd, coach time zone). SUB-30. */
  openInvoiceDueDate?: string | null;
  /** The admin switched the payment incident on: payment buttons are paused, nobody is cut meanwhile. */
  paymentIncident?: boolean;
  /** No automatic cut-off before this instant (admin deferral, or extra days after a payment incident). */
  cutoffDeferredUntil?: string | null;
  pendingPlanChange?: { planId: number; planName: string; effectiveAt: string } | null;
  /** SUB-39: upgrade waiting for payment (the plan changes once it is paid; expires after 3 days). */
  pendingUpgrade?: { invoiceId: number; planId: number; planName: string; amount: number; expiresAt: string } | null;
  /** SUB-41: smaller plan proposed from the usage; applied only if the coach confirms it. */
  suggestedDowngrade?: { planId: number; planName: string } | null;
  /** SUB-45: the plan is no longer offered; the coach keeps it at its price until changing. */
  planArchived?: boolean;
  /** PRIX-07: price of the current plan today, in {@link currency}; null when unknown. */
  planPrice?: number | null;
  /** PRIX-07: former price kept after an increase, for {@link guaranteedPlanId}; changing to another plan loses it. */
  guaranteedPrice?: number | null;
  guaranteedPlanId?: number | null;
  /** PRIX-07: a renewal starting at or after this instant pays the current price; null = no end. */
  guaranteedPriceUntil?: string | null;
  timeZone?: string | null;
  /** SUB-58: ISO 3166 alpha-2 country chosen in the onboarding country list (null until then). */
  billingCountry?: string | null;
  /** SUB-58: currency the subscription is charged in (TND today). */
  currency?: string | null;
  /** SUB-60: TND for 1 USD, reference rate set by the administrator (null = no dollar amount). */
  usdRateTnd?: number | null;
  /** SUB-62: how the subscription is paid (FLOUCI, CLICTOPAY, STRIPE). */
  paymentGateway?: string | null;
  /** Payment audit D11: currency of the next payment (before the first one: from the country, decided by YoSales). */
  checkoutCurrency?: string | null;
  /** Payment audit D11: payment method of the next payment (FLOUCI, CLICTOPAY, STRIPE). */
  checkoutPaymentGateway?: string | null;
  /** SUB-62: card saved at Stripe ("Visa •••• 4242, 12/28"); null when none. */
  card?: SavedCardView | null;
  /** SUB-62: the invoices are charged on the saved card on their due date (automatic renewal). */
  autoCharge?: boolean;
  /** AFF-21: referral credit, usable now and waiting (with the first date it becomes usable). */
  referralCreditAvailable?: number | null;
  referralCreditPending?: number | null;
  referralCreditPendingAvailableAt?: string | null;
  referralCreditCurrency?: string | null;
  /** AFF-21: the credit is deducted from the next invoices (switched on in YoSales). */
  referralCreditDeduction?: boolean;
  /** 2026-11-11: the referral program is on in YoSales; false = the "Referral" menu is hidden (null = unknown). */
  referralProgramAvailable?: boolean | null;
}

/** SUB-62: what the coach sees of the card saved at Stripe (never the card number). */
export interface SavedCardView {
  brand?: string | null;
  last4?: string | null;
  expMonth?: number | null;
  expYear?: number | null;
}

/**
 * The scheduled plan change is already paid (renewal paid ahead with that plan): it takes effect at the start of the
 * current period, not at its end, and cannot be cancelled (YoSales PlanChangeRules.planPaidAhead, code PLAN_PAID_AHEAD).
 */
export function planChangePaidAhead(state: CoachSubscriptionState | null | undefined): boolean {
  const effectiveAt = Date.parse(state?.pendingPlanChange?.effectiveAt ?? '');
  const periodStart = Date.parse(state?.currentPeriodStart ?? '');
  return Number.isFinite(effectiveAt) && Number.isFinite(periodStart) && effectiveAt <= periodStart;
}

/**
 * PRIX-07: the former price the coach keeps on their current plan (shown as "former price kept"), with the current price
 * of the plan and the end of the guarantee (null = no end). Null when there is none, or when it is not below the
 * current price (the coach pays the current price anyway).
 */
export function guaranteedPriceOf(state: CoachSubscriptionState | null | undefined):
    { price: number; planPrice: number; until: string | null } | null {
  if (state?.guaranteedPrice == null || state.planPrice == null || state.guaranteedPlanId == null
      || state.guaranteedPlanId !== state.planId || state.guaranteedPrice >= state.planPrice) {
    return null;
  }
  return { price: state.guaranteedPrice, planPrice: state.planPrice, until: state.guaranteedPriceUntil ?? null };
}

/** PRIX-07: moving to {@code planId} ends the guaranteed price (YoSales Subscription.setPlan). */
export function losesGuaranteedPrice(state: CoachSubscriptionState | null | undefined, planId: number | null | undefined): boolean {
  return state?.guaranteedPrice != null && state.guaranteedPlanId != null && planId != null && planId !== state.guaranteedPlanId;
}

/** PRIX-07: the day a guarantee ends is a day of the platform (Tunis), whatever the zone of the coach. */
export const GUARANTEE_ZONE = 'Africa/Tunis';

/** SUB-62: "Visa •••• 4242". */
export function cardLabel(card: SavedCardView | null | undefined): string {
  if (!card?.last4) {
    return '';
  }
  const brand = (card.brand ?? '').trim();
  const name = brand ? brand.charAt(0).toUpperCase() + brand.slice(1) : '';
  return (name ? name + ' ' : '') + '•••• ' + card.last4;
}

/** SUB-62: "12/28". */
export function cardExpiry(card: SavedCardView | null | undefined): string {
  if (!card?.expMonth || !card?.expYear) {
    return '';
  }
  return String(card.expMonth).padStart(2, '0') + '/' + String(card.expYear % 100).padStart(2, '0');
}

/**
 * SUB-60: indicative amount in WHOLE dollars (no decimals) of a TND amount, for a coach whose chosen country is not
 * Tunisia, using the reference rate of the administrator. Display only: the coach is always charged in TND. Null when
 * nothing must be shown (Tunisian coach, no country chosen yet, no rate, no amount, subscription not in TND).
 */
export function indicativeUsd(amountTnd: number | null | undefined, state: CoachSubscriptionState | null | undefined): number | null {
  const country = (state?.billingCountry ?? '').toUpperCase();
  const rate = state?.usdRateTnd ?? 0;
  const currency = (state?.currency ?? 'TND').toUpperCase();
  if (!country || country === 'TN' || currency !== 'TND' || !(rate > 0) || amountTnd == null || !(amountTnd > 0)) {
    return null;
  }
  return Math.max(1, Math.round(amountTnd / rate));
}

/** Plan features (2026-11-11): one feature of the plan of the coach (codes in CE config/FeatureCodes.java). */
export interface CoachFeature {
  code: string;
  /** ON_OFF or QUANTITY. */
  kind?: string | null;
  labelFr?: string | null;
  labelEn?: string | null;
  labelAr?: string | null;
  allowed: boolean;
  /** QUANTITY: allowed in the period (null = no limit). */
  limit?: number | null;
  /** Features offered on top of the plan (2027-01-02): the coach has it only thanks to a gift of the admin. */
  gift?: boolean | null;
  /** End of that gift (first instant without it); null = without end. */
  giftEndsAt?: string | null;
}

/**
 * Audit 2026-12-29 (G3): the coach is shown « Invité, rien à payer » (no plan, no price, no invoices). Before, any
 * offered period did it, so a paying coach given a free month or a coach during a payment incident lost the sight of
 * his invoice to pay.
 */
export function isInvitedCoach(state: Pick<CoachSubscriptionState, 'complimentary' | 'invited'> | null | undefined): boolean {
  if (!state?.complimentary) return false;
  return state.invited ?? true;
}

/** 2026-12-29: an invited coach after the official launch: he sees his last day and the subscriptions. */
export function invitedAfterLaunch(state: Pick<CoachSubscriptionState, 'complimentary' | 'invited' | 'launched'> | null | undefined): boolean {
  return isInvitedCoach(state) && !!state?.launched;
}

/**
 * The last day of the offered access as yyyy-MM-dd (the day before its exclusive end, in the coach's zone), null
 * without end.
 */
export function offeredLastDay(state: Pick<CoachSubscriptionState, 'complimentaryEndsAt' | 'timeZone'> | null | undefined): string | null {
  const end = state?.complimentaryEndsAt;
  if (!end) return null;
  const instant = new Date(end);
  if (isNaN(instant.getTime())) return null;
  let day: string;
  try {
    // en-CA writes yyyy-MM-dd.
    day = new Intl.DateTimeFormat('en-CA', { timeZone: state?.timeZone || 'Africa/Tunis', year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant);
  } catch {
    day = instant.toISOString().slice(0, 10);
  }
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

/** Days of offered access left, today included (1 = last day); null without end. */
export function offeredDaysLeft(state: Pick<CoachSubscriptionState, 'complimentaryEndsAt' | 'timeZone'> | null | undefined, now = new Date()): number | null {
  const last = offeredLastDay(state);
  if (!last) return null;
  let today: string;
  try {
    today = new Intl.DateTimeFormat('en-CA', { timeZone: state?.timeZone || 'Africa/Tunis', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  } catch {
    today = now.toISOString().slice(0, 10);
  }
  const days = Math.round((Date.parse(last + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86_400_000) + 1;
  return Math.max(0, days);
}
