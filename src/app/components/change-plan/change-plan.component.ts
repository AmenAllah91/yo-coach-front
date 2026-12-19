import { Component, HostBinding, Input, OnDestroy, OnInit } from '@angular/core';
import { SubscriptionPlanDto } from 'app/models/subscription-onboarding.model';
import { PlanFeatureListComponent } from 'app/components/plan-feature-list/plan-feature-list.component';
import { CoachSubscriptionState, cardLabel, guaranteedPriceOf, losesGuaranteedPrice, planChangePaidAhead } from 'app/models/coach-subscription-state.model';
import { formatAmount, isUnlimitedUnits } from 'app/models/subscription-onboarding.model';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { Observable, Subject, forkJoin, of } from 'rxjs';
import { catchError, takeUntil } from 'rxjs/operators';

import { CoachBillingService } from 'app/service/coach-billing.service';
import { CoachSubscriptionStateService } from 'app/service/coach-subscription-state.service';
import { MySubscriptionComponent } from 'app/components/my-subscription/my-subscription.component';
import { CHECKOUT_PATH } from 'app/template/layout/sidebar/sidebar.component';
import { SalesBillingCycle } from 'app/models/subscription-onboarding.model';
import {
  PaidPlanChangeResult,
  PlanChangeOption,
  PlanChangeOptions,
  ScheduledPlanChangeResult,
} from 'app/models/plan-change.model';

const MY_SUBSCRIPTION_PATH = '/subscription';

/** Refusals with their own message; anything else gets the generic one. */
const KNOWN_ERRORS = ['PLAN_TOO_SMALL', 'UPGRADE_PENDING', 'PAY_FIRST', 'UPGRADE_USE_CHECKOUT', 'PLAN_ARCHIVED',
  'NOT_SAME_LEVEL', 'PAYMENT_IN_PROGRESS', 'NO_PENDING_REQUEST', 'NO_PENDING_DOWNGRADE'];
/** Blocked codes with their own text; another one (PLAN_PAID_AHEAD...) gets the generic "not possible now" text. */
const BLOCKED_TEXTS = ['PAY_FIRST', 'UPGRADE_USE_CHECKOUT', 'PLAN_CHANGE_NOT_ALLOWED'];

/**
 * SUB-46: plan-change screen. Every amount and date comes from YoSales (plan-change-options), computed as the change
 * will apply: upgrade (pay now, at once), downgrade (at renewal), monthly -> yearly (pay now, the year starts at the
 * start of the current period), yearly -> monthly (at the end of the year). The coach confirms before any payment.
 * {@code ?planId=} preselects a plan (suggested plan of the client-limit notice, SUB-29).
 */
import { PaymentIncidentNoticeComponent, incidentAccessMessage } from 'app/components/payment-incident-notice/payment-incident-notice.component';

@Component({
  selector: 'app-change-plan',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslateModule, FeatherModule, PaymentIncidentNoticeComponent, PlanFeatureListComponent],
  templateUrl: './change-plan.component.html',
  styleUrl: './change-plan.component.scss',
})
export class ChangePlanComponent implements OnInit, OnDestroy {
  /** Shown inside Réglages › Abonnement (2026-12-09, the one subscription page): no title nor back button. */
  @HostBinding('class.embedded') @Input() embedded = false;

  /** A plan to select (« Voir la formule » of the page around): selected as soon as the options are known. */
  @Input() set preselect(planId: number | null | undefined) {
    if (!planId) return;
    const wanted = this.options?.plans.find((p) => p.planId === planId);
    if (!this.options) {
      this.requestedPlanId = planId;
    } else if (wanted?.allowed && !this.busy) {
      this.cycle = wanted.billingCycle ?? this.cycle;
      this.selectedPlanId = wanted.planId;
      this.error = '';
      this.success = null;
    }
  }

  loading = true;
  loadError = false;
  busy = false;
  error = '';
  success: { key: string; params: Record<string, unknown> } | null = null;
  options: PlanChangeOptions | null = null;
  timeZone: string | undefined;
  cycle: SalesBillingCycle = 'MONTHLY';
  selectedPlanId: number | null = null;
  private requestedPlanId: number | null = null;
  private destroy$ = new Subject<void>();

  /** SUB-62: "Visa •••• 4242" when the payment is charged on the saved card, empty otherwise. */
  savedCard = '';
  /** How the subscription is paid (decided by YoSales): the label follows the method, not the currency. */
  paymentMethod = 'FLOUCI';
  /** The scheduled change is already paid (renewal paid ahead with that plan): it can no longer be cancelled. */
  scheduledPaidAhead = false;
  /** PRIX-07: the state of YoSales, for the former price the coach keeps (if any). */
  coachState: CoachSubscriptionState | null = null;

  /** PRIX-07: the current plan shows what the coach really pays (a former price kept after an increase). */
  shownPrice(plan: PlanChangeOption): number | null | undefined {
    const g = plan.kind === 'CURRENT' ? guaranteedPriceOf(this.coachState) : null;
    return g && g.price < (plan.price ?? Infinity) ? g.price : plan.price;
  }

  /** PRIX-07: the current plan is billed at a former price. */
  keepsFormerPrice(plan: PlanChangeOption): boolean {
    return this.shownPrice(plan) !== plan.price;
  }

  /** PRIX-07: moving to this plan ends the former price the coach keeps. */
  losesGuarantee(plan: PlanChangeOption): boolean {
    return plan.kind !== 'CURRENT' && losesGuaranteedPrice(this.coachState, plan.planId);
  }

  /** SUB-61: amounts in the currency of the subscription ("50 TND" / "15 $"). */
  money(amount: number | null | undefined): string {
    return formatAmount(amount, this.options?.currency ?? 'TND');
  }

  constructor(
    private billing: CoachBillingService,
    public stateService: CoachSubscriptionStateService,
    private route: ActivatedRoute,
    private router: Router,
  ) {}

  ngOnInit(): void {
    const planId = Number(this.route.snapshot.queryParamMap.get('planId'));
    this.requestedPlanId = Number.isFinite(planId) && planId > 0 ? planId : this.requestedPlanId;
    this.load();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  load(): void {
    this.loading = true;
    this.loadError = false;
    // Plan features (2026-11-11): the plans of YoSales, to show what the coach gains or loses.
    this.billing.getPlans().pipe(catchError(() => of([])), takeUntil(this.destroy$))
      .subscribe((plans) => (this.catalogPlans = plans ?? []));
    forkJoin({
      options: this.billing.getPlanChangeOptions().pipe(catchError(() => of(null))),
      state: this.stateService.refresh(),
    })
      .pipe(takeUntil(this.destroy$))
      .subscribe(({ options, state }) => {
        this.loading = false;
        if (!options) {
          this.loadError = true;
          return;
        }
        this.options = options;
        this.timeZone = state?.timeZone || undefined;
        this.coachState = state ?? null; // PRIX-07
        // SUB-62: the payment confirmed here is charged on the saved card (no page).
        this.savedCard = state?.autoCharge && state?.card ? cardLabel(state.card) : '';
        this.paymentMethod = (state?.paymentGateway ?? 'FLOUCI').toUpperCase();
        this.scheduledPaidAhead = options.blockedCode === 'PLAN_PAID_AHEAD' || planChangePaidAhead(state);
        const wanted = options.plans.find((p) => p.planId === (this.requestedPlanId ?? this.selectedPlanId));
        this.cycle = wanted?.billingCycle ?? options.currentCycle ?? 'MONTHLY';
        this.selectedPlanId = wanted && wanted.allowed ? wanted.planId : null;
        this.requestedPlanId = null;
      });
  }

  /** « Illimité » instead of « Jusqu'à 2147483647 clients » (YoSales stores no limit as a huge number). */
  unlimited(plan: PlanChangeOption): boolean {
    return isUnlimitedUnits(plan.toUnits);
  }

  get visiblePlans(): PlanChangeOption[] {
    return (this.options?.plans ?? []).filter((p) => p.billingCycle === this.cycle);
  }

  get showCycleToggle(): boolean {
    const plans = this.options?.plans ?? [];
    return plans.some((p) => p.billingCycle === 'MONTHLY') && plans.some((p) => p.billingCycle === 'YEARLY');
  }

  /** Plan features (2026-11-11): the plans as YoSales sends them (features of each plan). */
  catalogPlans: SubscriptionPlanDto[] = [];

  /** The plan of YoSales behind an option (null when unknown). */
  catalogPlan(planId: number | null | undefined): SubscriptionPlanDto | null {
    return this.catalogPlans.find((p) => p.id === planId) ?? null;
  }

  /** The current plan of the coach, as YoSales sends it. */
  get currentCatalogPlan(): SubscriptionPlanDto | null {
    return this.catalogPlan(this.options?.plans.find((p) => p.kind === 'CURRENT')?.planId);
  }

  get selected(): PlanChangeOption | null {
    return this.options?.plans.find((p) => p.planId === this.selectedPlanId) ?? null;
  }

  /** Nothing can be changed now (late, blocked, trial): the screen says what to do instead. */
  get blockedCode(): string | null {
    return this.options?.blockedCode ?? null;
  }

  /** Text of the blocked notice: CHANGE_PLAN_BLOCKED_PLAN_PAID_AHEAD does not exist yet, so the generic one. */
  get blockedKey(): string {
    const code = this.blockedCode ?? '';
    return BLOCKED_TEXTS.includes(code) ? `CHANGE_PLAN_BLOCKED_${code}` : 'CHANGE_PLAN_BLOCKED_PLAN_CHANGE_NOT_ALLOWED';
  }

  setCycle(cycle: SalesBillingCycle): void {
    if (this.cycle === cycle || this.busy) return;
    this.cycle = cycle;
    this.selectedPlanId = null;
    this.error = '';
  }

  select(plan: PlanChangeOption): void {
    if (!plan.allowed || this.busy) return;
    this.selectedPlanId = plan.planId;
    this.error = '';
    this.success = null;
  }

  /** The line under a plan: what the change costs and when it applies, or why it is not possible. */
  lineOf(plan: PlanChangeOption): { key: string; params: Record<string, unknown> } | null {
    if (plan.kind === 'CURRENT') return { key: 'CHANGE_PLAN_LINE_CURRENT', params: {} };
    if (!plan.allowed) {
      const code = plan.refusalCode ?? '';
      return {
        key: KNOWN_ERRORS.includes(code) ? `CHANGE_PLAN_REFUSED_${code}` : 'CHANGE_PLAN_REFUSED',
        params: { count: plan.clientsToArchive ?? '' },
      };
    }
    switch (plan.kind) {
      case 'UPGRADE':
        return plan.amountNow
          ? { key: 'CHANGE_PLAN_LINE_UPGRADE', params: { amount: this.amount(plan.amountNow) } }
          : { key: 'CHANGE_PLAN_LINE_UPGRADE_FREE', params: {} };
      case 'TO_YEARLY':
        return {
          key: plan.amountNow ? 'CHANGE_PLAN_LINE_TO_YEARLY' : 'CHANGE_PLAN_LINE_TO_YEARLY_FREE',
          params: { amount: this.amount(plan.amountNow ?? 0), start: this.day(plan.periodStart), end: this.lastDay(plan.periodEnd) },
        };
      case 'DOWNGRADE':
        return { key: 'CHANGE_PLAN_LINE_DOWNGRADE', params: { date: this.day(plan.effectiveAt) } };
      case 'TO_MONTHLY':
        return { key: 'CHANGE_PLAN_LINE_TO_MONTHLY', params: { date: this.day(plan.effectiveAt) } };
      default:
        return null;
    }
  }

  /** The change needs a payment now: the button says how much. */
  paysNow(plan: PlanChangeOption): boolean {
    return (plan.kind === 'UPGRADE' || plan.kind === 'TO_YEARLY') && !!plan.amountNow;
  }

  confirm(): void {
    const plan = this.selected;
    // Audit 2026-11-27: allowed during a payment incident too: the change is given without payment until it works again.
    if (!plan || !plan.allowed || this.busy) return;
    this.busy = true;
    this.error = '';
    this.success = null;
    switch (plan.kind) {
      case 'UPGRADE':
        this.paid(plan, this.billing.requestUpgrade(plan.planId));
        break;
      case 'TO_YEARLY':
        this.paid(plan, this.billing.switchToYearly(plan.planId));
        break;
      case 'DOWNGRADE':
        this.scheduled(plan, this.billing.requestDowngrade(plan.planId));
        break;
      case 'TO_MONTHLY':
        this.scheduled(plan, this.billing.switchToMonthly(plan.planId));
        break;
      default:
        this.busy = false;
    }
  }

  /** Pays the change waiting for payment (Flouci, ClicToPay or Stripe, chosen by the system). */
  payPending(): void {
    const pending = this.options?.pendingRequest;
    if (!pending || this.busy || pending.paymentInProgress) return;
    this.busy = true;
    this.error = '';
    this.pay(pending.invoiceId);
  }

  cancelPending(): void {
    if (!this.options?.pendingRequest || this.busy) return;
    this.run(this.billing.cancelPendingRequest(), { key: 'CHANGE_PLAN_PENDING_CANCELLED', params: {} });
  }

  cancelScheduled(): void {
    if (!this.options?.scheduledChange || this.busy || this.scheduledPaidAhead) return;
    this.run(this.billing.cancelScheduledChange(), { key: 'CHANGE_PLAN_SCHEDULED_CANCELLED', params: {} });
  }

  /** Where a blocked coach goes: pay the late renewal on "My subscription", else the payment screen. */
  goToPayment(): void {
    const late = this.options?.status === 'PAST_DUE';
    void this.router.navigate([late ? MY_SUBSCRIPTION_PATH : CHECKOUT_PATH]);
  }

  backToSubscription(): void {
    void this.router.navigate([MY_SUBSCRIPTION_PATH]);
  }

  day(instant: string | null | undefined): string {
    return instant ? MySubscriptionComponent.day(instant, this.timeZone) : '';
  }

  /** Last day included before an exclusive end. */
  lastDay(instant: string | null | undefined): string {
    return instant ? MySubscriptionComponent.lastDay(instant, this.timeZone) : '';
  }

  /** SUB-61: an amount with its currency ("50 TND", "4,33 $"): the texts no longer say TND themselves. */
  amount(value: number | null | undefined): string {
    return formatAmount(value ?? 0, this.options?.currency ?? 'TND');
  }

  protected redirectTo(url: string): void {
    window.location.assign(url);
  }

  private paid(plan: PlanChangeOption, request: Observable<PaidPlanChangeResult>): void {
    request.pipe(takeUntil(this.destroy$)).subscribe({
      next: (result) => {
        if (result?.invoice?.id) {
          this.pay(result.invoice.id);
          return;
        }
        this.done({ key: 'CHANGE_PLAN_DONE_NOW', params: { plan: plan.planName } });
      },
      error: (error: HttpErrorResponse) => this.fail(error),
    });
  }

  private scheduled(plan: PlanChangeOption, request: Observable<ScheduledPlanChangeResult>): void {
    request.pipe(takeUntil(this.destroy$)).subscribe({
      next: (result) => this.done({
        key: 'CHANGE_PLAN_DONE_SCHEDULED',
        params: { plan: plan.planName, date: this.day(result?.effectiveAt ?? plan.effectiveAt) },
      }),
      error: (error: HttpErrorResponse) => this.fail(error),
    });
  }

  private pay(invoiceId: number): void {
    this.billing.initiateInvoicePayment(invoiceId).pipe(takeUntil(this.destroy$)).subscribe({
      next: (response) => {
        const url = response?.redirectUrl?.trim();
        if (url) {
          this.redirectTo(url);
          return;
        }
        if (response?.status === 'PAID') {
          // SUB-49: nothing to pay (100% promo code): already paid, no Flouci page.
          void this.router.navigate(['/payment/success'], { queryParams: { invoiceId } });
          return;
        }
        const incident = incidentAccessMessage(response?.status);
        if (incident) {
          // Audit 2026-11-27: payment down: the bigger plan is given now, the request waits to be paid.
          this.done({ key: incident, params: {} });
          return;
        }
        this.busy = false;
        this.error = 'CHECKOUT_PAYMENT_PAGE_ERROR';
        this.load(); // the request now waits for payment: show it
      },
      error: () => {
        this.busy = false;
        this.error = 'CHECKOUT_PAYMENT_ERROR';
        this.load();
      },
    });
  }

  private run(request: Observable<unknown>, success: { key: string; params: Record<string, unknown> }): void {
    this.busy = true;
    this.error = '';
    this.success = null;
    request.pipe(takeUntil(this.destroy$)).subscribe({
      next: () => this.done(success),
      error: (error: HttpErrorResponse) => this.fail(error),
    });
  }

  private done(success: { key: string; params: Record<string, unknown> }): void {
    this.busy = false;
    this.success = success;
    this.selectedPlanId = null;
    this.load(); // options, state (sidebar, banner, limits through states$)
  }

  private fail(error: HttpErrorResponse): void {
    this.busy = false;
    const code = error?.error?.code ?? '';
    this.error = KNOWN_ERRORS.includes(code) ? `CHANGE_PLAN_ERROR_${code}` : 'CHANGE_PLAN_ERROR';
    this.load(); // the situation changed meanwhile: show the current one
  }
}
