import type { DashboardAlertType } from '../../../models/coach-dashboard.model';

/**
 * Dashboard rule (2026-12-09): a tile of a feature the coach may not use (sign-up requests by link, prospects of the
 * website) appears only when someone is waiting. The other « To do » tiles always show, 0 included (« all good »).
 */
export const SHOWN_ONLY_WHEN_WAITING: DashboardAlertType[] = ['JOIN_REQUESTS', 'NEW_LEADS'];

export function alertTileShown(type: DashboardAlertType, count: number): boolean {
  return !SHOWN_ONLY_WHEN_WAITING.includes(type) || count > 0;
}

/**
 * The plan feature behind a « To do » tile: the padlock of the menu shows on the tile too when the plan does not
 * include it (same codes as FEATURE of coach-subscription-state.service.ts). Prospects come from the website or the
 * contact form (two features): no padlock.
 */
export const ALERT_FEATURES: Partial<Record<DashboardAlertType, string>> = {
  CHECK_INS_TO_REVIEW: 'feature.checkins',
  JOIN_REQUESTS: 'feature.join_link',
};

/** The coach's Stripe / PayPal as far as the widget needs it (null: not known, e.g. the request failed). */
export interface PaymentAccountLinks {
  stripeConnected: boolean;
  paypalConnected: boolean;
}

/**
 * « Paiements » widget: 'setup' when no Stripe or PayPal is linked and nothing was asked nor received (a short line and
 * « Configurer les paiements »), 'list' otherwise (received this month, waiting, to renew).
 */
export function paymentsWidgetMode(account: PaymentAccountLinks | null, nothingToShow: boolean): 'setup' | 'list' {
  if (!account || !nothingToShow) return 'list';
  return account.stripeConnected || account.paypalConnected ? 'list' : 'setup';
}
