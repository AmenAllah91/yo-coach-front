import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

/**
 * The one « Abonnement » page (2026-12-09): Réglages › Abonnement, with the plans listed directly under the current
 * plan. The old addresses (/subscription, /subscription/checkout, /subscription/change-plan, in e-mails and in old
 * links) open it with the same query (card=saved after Stripe, planId...).
 */
export const SUBSCRIPTION_PAGE_PATH = '/configuration';
export const SUBSCRIPTION_TAB = 'plan';
/** The plans block of the page, where every « change / upgrade » button leads. */
export const SUBSCRIPTION_PLANS_ANCHOR = 'subscription-plans';

/** Query of the one page from an old address: the same query, and the subscription tab. */
export function subscriptionPageQuery(query: Record<string, unknown> | null | undefined): Record<string, unknown> {
  return { ...(query ?? {}), tab: SUBSCRIPTION_TAB };
}

/** An old address opens the one page (a guard: a plain redirect of Angular 17 would drop the query). */
export const toSubscriptionPage: CanActivateFn = (route) =>
  inject(Router).createUrlTree([SUBSCRIPTION_PAGE_PATH], { queryParams: subscriptionPageQuery(route.queryParams) });

/** The tab asked by the address of Réglages (?tab=plan) when the person has it, null otherwise. */
export function requestedSettingsTab<T extends string>(asked: string | null | undefined, available: readonly T[]): T | null {
  return asked && (available as readonly string[]).includes(asked) ? asked as T : null;
}

/** Which plans block the page shows: first paid plan / reactivation (payment), change of a paid plan, or none. */
export function plansBlock(view: { canUpgradeToPaid: boolean; isReadOnly: boolean; canChangePlan: boolean }): 'checkout' | 'change' | null {
  if (view.canUpgradeToPaid || view.isReadOnly) return 'checkout';
  return view.canChangePlan ? 'change' : null;
}
