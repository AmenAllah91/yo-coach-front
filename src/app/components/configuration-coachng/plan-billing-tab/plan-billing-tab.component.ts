import { Component, HostListener, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { takeUntil } from 'rxjs/operators';

import { MySubscriptionComponent } from 'app/components/my-subscription/my-subscription.component';
import { CancelSubscriptionDialogComponent } from 'app/components/my-subscription/cancel-subscription-dialog/cancel-subscription-dialog.component';
import { ReferralCreditCardComponent } from 'app/components/referral/referral-credit-card/referral-credit-card.component';
import { SubscriptionCheckoutComponent } from 'app/components/subscription-checkout/subscription-checkout.component';
import { ChangePlanComponent } from 'app/components/change-plan/change-plan.component';
import { SUBSCRIPTION_PLANS_ANCHOR, plansBlock } from 'app/components/my-subscription/subscription-page';
import { CoachInvoice } from 'app/models/coach-invoice.model';
import { guaranteedPriceOf } from 'app/models/coach-subscription-state.model';
import { isUnlimitedUnits } from 'app/models/subscription-onboarding.model';
import { intlLocale } from '@shared/i18n/app-lang';
import { PaginationComponent } from '@shared/components/pagination/pagination.component';

export type BillingTone = 'ok' | 'info' | 'warn' | 'bad' | 'brand';

/** Tone of the status pill of the plan. */
export function subscriptionTone(status: string | null | undefined, opts: { free?: boolean; cancelling?: boolean } = {}): BillingTone {
  if (opts.free) return 'brand';
  if (opts.cancelling) return 'warn';
  switch ((status || '').toUpperCase()) {
    case 'ACTIVE': return 'ok';
    case 'TRIAL': return 'info';
    case 'PAST_DUE': return 'warn';
    default: return 'bad';
  }
}

/** Tone of the status pill of an invoice. */
export function invoiceTone(status: string | null | undefined): BillingTone | 'neutral' {
  switch ((status || '').toUpperCase()) {
    case 'PAID': return 'ok';
    case 'UNPAID': case 'PENDING': return 'info';
    case 'OVERDUE': return 'warn';
    case 'VOID': return 'neutral';
    default: return 'neutral';
  }
}

/**
 * "Plan & Billing" tab of the coach settings: the same information and actions as "My subscription" (SUB-37),
 * laid out like the other settings tabs. The behaviour is the one of MySubscriptionComponent, only the view differs.
 * Since 2026-12-09 it is the one « Abonnement » page: the plans are listed directly under the current plan (payment
 * of a first paid plan or reactivation, or change of a paid plan), and the old pages open it.
 */
@Component({
  selector: 'app-plan-billing-tab',
  standalone: true,
  imports: [PaginationComponent, CommonModule, TranslateModule, FeatherModule, CancelSubscriptionDialogComponent, ReferralCreditCardComponent,
    SubscriptionCheckoutComponent, ChangePlanComponent],
  templateUrl: './plan-billing-tab.component.html',
  styleUrl: './plan-billing-tab.component.scss',
})
export class PlanBillingTabComponent extends MySubscriptionComponent implements OnInit {
  readonly plansAnchor = SUBSCRIPTION_PLANS_ANCHOR;
  /** « Voir la formule » of the suggested plan: selected in the plans block. */
  preselectPlanId: number | null = null;

  override ngOnInit(): void {
    super.ngOnInit();
    // A change made in the plans block (or anywhere) refreshes the plan card at once.
    this.stateService.states$?.pipe(takeUntil(this.destroy$)).subscribe((state) => {
      if (state && !this.loading) this.state = state;
    });
  }

  /** Invoice whose details are open (2026-12-19). */
  shownInvoice: CoachInvoice | null = null;

  /** Width of the usage bar: active clients out of the plan limit, from 0 to 100. */
  get usagePercent(): number {
    const max = this.state?.maxActiveClients;
    if (!max || max <= 0 || this.unlimitedPlan) return 0;
    return Math.min(100, Math.round(((this.state?.activeClients ?? 0) / max) * 100));
  }

  /** No client limit (YoSales stores it as the largest whole number). */
  get unlimitedPlan(): boolean {
    return isUnlimitedUnits(this.state?.maxActiveClients);
  }

  /** Active clients the plan still accepts. */
  get seatsLeft(): number {
    return Math.max(0, (this.state?.maxActiveClients ?? 0) - (this.state?.activeClients ?? 0));
  }

  get statusTone(): BillingTone {
    return subscriptionTone(this.status, { free: this.isFreePlan, cancelling: !!this.state?.cancelAtPeriodEnd });
  }

  /** « 45 TND / mois » of a paid plan (the former price when it is kept); none in the trial, on the free plan, invited. */
  get priceLine(): { amount: string; cycleKey: string; usd: number | null } | null {
    const s = this.state;
    if (!s || this.isInvited || this.isFreePlan || this.isTrial) return null;
    const price = guaranteedPriceOf(s)?.price ?? s.planPrice;
    if (price == null || price <= 0) return null;
    return {
      amount: this.money(price),
      cycleKey: s.billingCycle === 'YEARLY' ? 'BILLING_PER_YEAR_SHORT' : 'BILLING_PER_MONTH_SHORT',
      usd: this.usd(price),
    };
  }

  /** visa, mastercard, amex or other: the color of the little card. */
  get cardBrand(): string {
    const brand = (this.state?.card?.brand ?? '').toLowerCase();
    return ['visa', 'mastercard', 'amex'].includes(brand) ? brand : 'other';
  }

  get cardBrandShort(): string {
    const brand = (this.state?.card?.brand ?? '').trim();
    return brand === 'mastercard' ? 'MC' : brand ? brand.slice(0, 4).toUpperCase() : 'CARD';
  }

  invoiceTone(invoice: CoachInvoice): string {
    return invoiceTone(invoice.status);
  }

  /** yyyy-MM-dd as « 5 déc. 2026 » in the language of the app. */
  longDay(day: string | null | undefined): string {
    if (!day) return '';
    const [y, m, d] = day.slice(0, 10).split('-').map(Number);
    if (!y || !m || !d) return day;
    const lang = this.translate?.currentLang || this.translate?.defaultLang || 'fr';
    return new Intl.DateTimeFormat(intlLocale(lang), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
      .format(new Date(Date.UTC(y, m - 1, d, 12)));
  }

  /**
   * Features offered on top of the plan (2027-01-02): « Site du coach », until its last day (none: without end). Only the
   * features the coach has now thanks to a gift of the admin.
   */
  get giftedFeatures(): { feature: string; until: string }[] {
    const lang = this.translate?.currentLang || this.translate?.defaultLang || 'fr';
    return (this.state?.features ?? []).filter((f) => f.gift && f.allowed).map((f) => {
      const byLang = lang === 'en' ? f.labelEn : lang === 'ar' ? f.labelAr : null;
      const t = f.giftEndsAt ? Date.parse(f.giftEndsAt) : NaN;
      // The end is midnight after the last day, in the coach's zone: 12 hours before is still the last day.
      const until = Number.isNaN(t) ? '' : new Intl.DateTimeFormat(intlLocale(lang), { day: 'numeric', month: 'long', year: 'numeric' })
        .format(new Date(t - 12 * 3600 * 1000));
      return { feature: byLang || f.labelFr || f.code, until };
    });
  }

  openInvoice(invoice: CoachInvoice): void {
    this.shownInvoice = invoice;
  }

  @HostListener('document:keydown.escape')
  closeInvoice(): void {
    this.shownInvoice = null;
  }

  /** At least one action can be shown in the footer of the plan card. */
  /** Late (PAST_DUE): the invoice to pay, offered as the first action of the plan card. */
  get lateInvoice(): CoachInvoice | null {
    if (this.isInvited || (this.state?.status ?? '').toUpperCase() !== 'PAST_DUE') return null;
    return this.invoices.find((invoice) => this.isPayable(invoice)) ?? null;
  }

  get hasPlanActions(): boolean {
    return this.canUpgradeToPaid || this.isReadOnly || this.canChangePlan || this.canResume || this.canCancel;
  }

  /** The plans block shown under the plan card. */
  get plansShown(): 'checkout' | 'change' | null {
    return plansBlock(this);
  }

  /** The plans are on this page: the button leads to them. */
  override reactivate(): void {
    this.showPlans();
  }

  override changePlan(planId?: number): void {
    if (planId) this.preselectPlanId = planId;
    this.showPlans();
  }

  private showPlans(): void {
    document.getElementById(this.plansAnchor)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}
