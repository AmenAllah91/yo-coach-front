import { SalesBillingCycle, SubscriptionPlanDto } from '../../../models/subscription-onboarding.model';

/**
 * The rules of the pricing of yo-coach.app (2026-11-26), so the plans page of the app shows the plans
 * exactly like the site: same plans, same order, same client range, same trial, same prices.
 * Change them on both sides together.
 */

export type PriceDisplay = 'TND' | 'USD';

export type ClientRange =
  | { kind: 'unlimited' }
  | { kind: 'none' }
  | { kind: 'between'; min: number; max: number }
  | { kind: 'upTo'; max: number };

/** YoSales stores "no limit" as Integer.MAX_VALUE: any limit from 2 billion up is unlimited. */
const UNLIMITED_FROM = 2e9;

/** Where the visitor's choice of TND / USD is kept (same key as the site). */
export const PRICE_DISPLAY_KEY = 'yocoach-price-display';

/** Archived plans are hidden; the others go by client range, then by price. */
export function sellablePlans(plans: SubscriptionPlanDto[] | null | undefined): SubscriptionPlanDto[] {
  return (plans ?? [])
    .filter((plan) => !plan.archived)
    .slice()
    .sort((a, b) => (a.fromUnits ?? 0) - (b.fromUnits ?? 0) || (a.price ?? 0) - (b.price ?? 0));
}

export function plansOfCycle(plans: SubscriptionPlanDto[], cycle: SalesBillingCycle): SubscriptionPlanDto[] {
  return plans.filter((plan) => plan.billingCycle === cycle);
}

/** The billing periods that have at least one plan (the other one shows "Coming soon"). */
export function availableCycles(plans: SubscriptionPlanDto[]): Record<SalesBillingCycle, boolean> {
  return {
    MONTHLY: plans.some((plan) => plan.billingCycle === 'MONTHLY'),
    YEARLY: plans.some((plan) => plan.billingCycle === 'YEARLY'),
  };
}

/** Monthly first, yearly only when no plan is monthly. */
export function defaultCycle(plans: SubscriptionPlanDto[]): SalesBillingCycle {
  const cycles = availableCycles(plans);
  return cycles.MONTHLY || !cycles.YEARLY ? 'MONTHLY' : 'YEARLY';
}

export function clientRange(plan: SubscriptionPlanDto): ClientRange {
  const from = plan.fromUnits ?? 0;
  const to = plan.toUnits ?? 0;
  if (to >= UNLIMITED_FROM) return { kind: 'unlimited' };
  if (to <= 0) return { kind: 'none' };
  return from > 1 ? { kind: 'between', min: from, max: to } : { kind: 'upTo', max: to };
}

export function trialOf(plan: SubscriptionPlanDto): { days: number; maxClients: number | null } | null {
  const days = plan.freeTrialDays ?? 0;
  return days > 0 ? { days, maxClients: plan.trialMaxClients ?? null } : null;
}

/** The dollar price really charged, or null when the plan is only paid in TND. */
export function chargeableUsd(plan: SubscriptionPlanDto): number | null {
  if (plan.usdChargeable !== true) return null;
  const usd = plan.prices?.['USD'] ?? plan.priceUsd ?? null;
  return usd != null && usd > 0 ? usd : null;
}

/** The visitor's own choice, else TND in Tunisia (or when the time zone is unknown), else USD. */
export function initialPriceDisplay(saved: string | null, timeZone: string | null): PriceDisplay {
  if (saved === 'USD' || saved === 'TND') return saved;
  return !timeZone || timeZone === 'Africa/Tunis' ? 'TND' : 'USD';
}
