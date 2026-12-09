import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { takeUntil } from 'rxjs/operators';

import { MySubscriptionComponent } from 'app/components/my-subscription/my-subscription.component';
import { CancelSubscriptionDialogComponent } from 'app/components/my-subscription/cancel-subscription-dialog/cancel-subscription-dialog.component';
import { ReferralCreditCardComponent } from 'app/components/referral/referral-credit-card/referral-credit-card.component';
import { SubscriptionCheckoutComponent } from 'app/components/subscription-checkout/subscription-checkout.component';
import { ChangePlanComponent } from 'app/components/change-plan/change-plan.component';
import { SUBSCRIPTION_PLANS_ANCHOR, plansBlock } from 'app/components/my-subscription/subscription-page';

/**
 * "Plan & Billing" tab of the coach settings: the same information and actions as "My subscription" (SUB-37),
 * laid out like the other settings tabs. The behaviour is the one of MySubscriptionComponent, only the view differs.
 * Since 2026-12-09 it is the one « Abonnement » page: the plans are listed directly under the current plan (payment
 * of a first paid plan or reactivation, or change of a paid plan), and the old pages open it.
 */
@Component({
  selector: 'app-plan-billing-tab',
  standalone: true,
  imports: [CommonModule, TranslateModule, CancelSubscriptionDialogComponent, ReferralCreditCardComponent,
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

  /** Width of the usage bar: active clients out of the plan limit, from 0 to 100. */
  get usagePercent(): number {
    const max = this.state?.maxActiveClients;
    if (!max || max <= 0) return 0;
    return Math.min(100, Math.round(((this.state?.activeClients ?? 0) / max) * 100));
  }

  /** At least one action can be shown in the footer of the plan card. */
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
