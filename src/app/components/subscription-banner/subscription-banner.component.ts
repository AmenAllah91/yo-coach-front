import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { Subject } from 'rxjs';
import { filter, switchMap, takeUntil } from 'rxjs/operators';

import { CoachSubscriptionStateService } from 'app/service/coach-subscription-state.service';
import { SubscriptionNoticeService } from 'app/service/subscription-notice.service';
import { CoachSubscriptionState, isInvitedCoach } from 'app/models/coach-subscription-state.model';
import { CHECKOUT_PATH, PAY_INVOICE_PATH } from 'app/template/layout/sidebar/sidebar.component';
import { KEEP_CLIENTS_PATH } from 'app/components/free-plan-keep-clients/keep-clients.path';
import { BANNER_HIDDEN_ON_KEY, bannerCanBeHidden, bannerHiddenToday, localDay } from './banner-hide';

/** The trial banner appears in the last 7 days. */
export const TRIAL_BANNER_DAYS = 7;

export interface BannerView {
  tone: 'info' | 'warning' | 'danger';
  icon: string;
  textKey: string;
  textParams?: Record<string, unknown>;
  /** No button when absent (payment incident: nothing to do, the access continues). */
  actionKey?: string;
  /**
   * 'pay' = page of the open invoice (amount, then confirmation); 'checkout' = payment screen; 'keep' = choose the
   * clients kept on the free plan (test 15).
   */
  action?: 'pay' | 'checkout' | 'keep';
  /** A second, lighter button (test 15: « Choisir une offre » next to « Garder mes clients »). */
  secondaryActionKey?: string;
  secondaryAction?: 'checkout';
  /**
   * 2026-12-19: what it means for the coach's clients, after the text: their programs are paused now
   * (BANNER_CLIENTS_PAUSED) or will be once the access ends (BANNER_CLIENTS_LATER).
   */
  clientsKey?: string;
}

/**
 * SUB-30: banner at the top of the app, from the subscription state computed by YoSales: trial ending (7 days or
 * less), trial over, late payment ("pay before ..."), read-only account. A SUBSCRIPTION_READ_ONLY refusal reloads the
 * state so the banner shows up at once.
 */
@Component({
  selector: 'app-subscription-banner',
  standalone: true,
  imports: [CommonModule, TranslateModule, FeatherModule],
  templateUrl: './subscription-banner.component.html',
  styleUrl: './subscription-banner.component.scss',
})
export class SubscriptionBannerComponent implements OnInit, OnDestroy {
  view: BannerView | null = null;
  private state: CoachSubscriptionState | null = null;
  /** « × » pressed today on an information banner (trial days left): hidden until tomorrow. */
  hiddenToday = bannerHiddenToday(SubscriptionBannerComponent.savedDay(), new Date());
  private destroy$ = new Subject<void>();

  constructor(
    private stateService: CoachSubscriptionStateService,
    private notices: SubscriptionNoticeService,
    private router: Router,
  ) {}

  ngOnInit(): void {
    // A read-only refusal means the account just got blocked: read the state again (banner + buttons follow).
    this.notices.notices$
      .pipe(
        filter((n) => n.code === 'SUBSCRIPTION_READ_ONLY' || n.reason === 'READ_ONLY'),
        switchMap(() => this.stateService.refresh()),
        takeUntil(this.destroy$),
      )
      .subscribe();
    this.stateService.getState().subscribe();
    this.stateService.states$
      .pipe(takeUntil(this.destroy$))
      .subscribe((state) => {
        this.state = state;
        this.view = SubscriptionBannerComponent.viewOf(state);
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  /** The banner on screen: an information banner hidden today is not shown. */
  get shown(): BannerView | null {
    return this.view && !(this.canHide && this.hiddenToday) ? this.view : null;
  }

  get canHide(): boolean {
    return bannerCanBeHidden(this.view);
  }

  hideForToday(): void {
    this.hiddenToday = true;
    try {
      localStorage.setItem(BANNER_HIDDEN_ON_KEY, localDay(new Date()));
    } catch {
      // Storage refused (private mode): hidden until the page is reloaded.
    }
  }

  private static savedDay(): string | null {
    try {
      return localStorage.getItem(BANNER_HIDDEN_ON_KEY);
    } catch {
      return null;
    }
  }

  act(which: 'main' | 'secondary' = 'main'): void {
    const view = this.view;
    const action = which === 'secondary' ? view?.secondaryAction : view?.action;
    if (!view || !action) return;
    if (action === 'keep') {
      void this.router.navigate([KEEP_CLIENTS_PATH]);
      return;
    }
    const invoiceId = this.state?.openInvoiceId;
    if (action === 'pay' && invoiceId) {
      // Late payment: the invoice page shows the amount and the method (or saved card) and pays only after the
      // coach confirms (payment audit CE-M6); the banner never charges in one click.
      void this.router.navigate([PAY_INVOICE_PATH], { queryParams: { invoiceId } });
      return;
    }
    void this.router.navigate([CHECKOUT_PATH]);
  }

  static viewOf(state: CoachSubscriptionState | null): BannerView | null {
    const view = SubscriptionBannerComponent.accessViewOf(state);
    const clientsKey = view && state ? SubscriptionBannerComponent.clientsKeyOf(state, view) : null;
    return view && clientsKey ? { ...view, clientsKey } : view;
  }

  /**
   * 2026-12-19: the coach's clients see « Programme en pause » while the account is blocked or over the free plan
   * (server rule, said by clientProgramsPause: before the end, only when the free plan cannot hold every client).
   * Nothing during a payment incident (nobody is cut), nor before a trial the saved card pays.
   */
  private static clientsKeyOf(state: CoachSubscriptionState, view: BannerView): string | null {
    if (!state.clientProgramsPause || view.textKey === 'BANNER_PAYMENT_INCIDENT' || view.textKey === 'BANNER_NO_SUBSCRIPTION') return null;
    // Blocked, or the free plan over its limit (test 15): paused now, until the coach pays or keeps few enough.
    if (state.readOnly) return 'BANNER_CLIENTS_PAUSED';
    if (state.status === 'TRIAL' && state.autoCharge) return null;
    return view.tone === 'danger' ? null : 'BANNER_CLIENTS_LATER';
  }

  private static accessViewOf(state: CoachSubscriptionState | null): BannerView | null {
    // 2026-12-20: invited coach: full access and nothing to pay, so no trial, plan or payment banner.
    if (!state || isInvitedCoach(state)) return null;
    // Payment incident (admin switch): paying is impossible for now, nobody is cut; no button to press.
    if (state.paymentIncident && state.status && (state.status !== 'ACTIVE' || state.openInvoiceId)) {
      return { tone: 'info', icon: 'info', textKey: 'BANNER_PAYMENT_INCIDENT' };
    }
    // Audit 2026-11-27: let in without paying during a payment incident, now over: access until the end of its extra
    // days, then read only again unless the open invoice is paid.
    if (!state.readOnly && state.cutoffDeferredUntil && state.status && ['EXPIRED', 'CANCELLED', 'PENDING'].includes(state.status)) {
      return {
        tone: 'warning',
        icon: 'clock',
        textKey: 'BANNER_INCIDENT_ACCESS_UNTIL',
        textParams: { date: SubscriptionBannerComponent.lastDayOf(state.cutoffDeferredUntil, state.timeZone) },
        actionKey: 'BANNER_PAY',
        action: state.openInvoiceId ? 'pay' : 'checkout',
      };
    }
    switch (state.status) {
      case 'TRIAL': {
        // YoSales counts today: 1 = today is the last day (the "Last day" email goes out at 1), 0 = the trial is over.
        const days = state.trialDaysLeft;
        if (days == null || days > TRIAL_BANNER_DAYS) return null;
        if (days <= 0 && state.cutoffDeferredUntil) {
          // Trial over but the cut-off was put off (admin deferral / after an incident): access until that day.
          return {
            tone: 'warning',
            icon: 'clock',
            textKey: 'BANNER_ACCESS_KEPT_UNTIL',
            textParams: { date: SubscriptionBannerComponent.lastDayOf(state.cutoffDeferredUntil, state.timeZone) },
            actionKey: 'NOTICE_CHOOSE_PLAN',
            action: 'checkout',
          };
        }
        if (days <= 0) {
          return { tone: 'danger', icon: 'lock', textKey: 'BANNER_TRIAL_OVER', actionKey: 'NOTICE_CHOOSE_PLAN', action: 'checkout' };
        }
        return {
          tone: 'info',
          icon: 'clock',
          textKey: days === 1 ? 'BANNER_TRIAL_LAST_DAY' : days === 2 ? 'BANNER_TRIAL_ONE_DAY' : 'BANNER_TRIAL_DAYS',
          textParams: { count: days },
          actionKey: 'UPGRADE_TO_PAID_PLAN',
          action: 'checkout',
        };
      }
      case 'PAST_DUE':
        return {
          tone: 'warning',
          icon: 'alert-triangle',
          textKey: state.openInvoiceDueDate ? 'BANNER_PAST_DUE_BEFORE' : 'BANNER_PAST_DUE',
          textParams: { date: SubscriptionBannerComponent.formatDay(state.openInvoiceDueDate) },
          actionKey: 'BANNER_PAY',
          action: state.openInvoiceId ? 'pay' : 'checkout',
        };
      case 'EXPIRED':
        // Never paid (no paid period): the trial is over. Otherwise the paid subscription ended unpaid.
        return state.currentPeriodEnd
          ? { tone: 'danger', icon: 'lock', textKey: 'BANNER_EXPIRED', actionKey: 'BANNER_REACTIVATE', action: 'checkout' }
          : { tone: 'danger', icon: 'lock', textKey: 'BANNER_TRIAL_OVER', actionKey: 'NOTICE_CHOOSE_PLAN', action: 'checkout' };
      case 'CANCELLED':
        return { tone: 'danger', icon: 'lock', textKey: 'BANNER_CANCELLED', actionKey: 'BANNER_REACTIVATE', action: 'checkout' };
      case 'PENDING':
        return { tone: 'danger', icon: 'lock', textKey: 'BANNER_PENDING', actionKey: 'BANNER_PAY', action: 'checkout' };
      case 'ACTIVE':
        // Test 15 (2026-12-19): moved to the free plan with more active clients than it allows: read-only until the
        // coach keeps few enough (the others are archived) or chooses a plan.
        if (state.freePlanOverLimit) {
          return {
            tone: 'danger',
            icon: 'lock',
            textKey: 'BANNER_FREE_PLAN_OVER_LIMIT',
            textParams: { max: state.maxActiveClients ?? '', count: state.activeClients ?? '' },
            actionKey: 'FREE_PLAN_KEEP_ACTION',
            action: 'keep',
            secondaryActionKey: 'NOTICE_CHOOSE_PLAN',
            secondaryAction: 'checkout',
          };
        }
        return null;
      default:
        // No subscription at all: read-only.
        return state.readOnly
          ? { tone: 'danger', icon: 'lock', textKey: 'BANNER_NO_SUBSCRIPTION', actionKey: 'NOTICE_CHOOSE_PLAN', action: 'checkout' }
          : null;
    }
  }

  /**
   * Last day of access before an instant that is the first one without access (midnight, coach zone): the day
   * before, as dd/MM/yyyy.
   */
  static lastDayOf(firstInstantWithout: string, timeZone?: string | null): string {
    const at = new Date(new Date(firstInstantWithout).getTime() - 1000);
    if (isNaN(at.getTime())) return '';
    try {
      return new Intl.DateTimeFormat('fr-FR', { timeZone: timeZone || 'Africa/Tunis', day: '2-digit', month: '2-digit', year: 'numeric' }).format(at);
    } catch {
      return new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(at);
    }
  }

  /** yyyy-MM-dd (coach zone, from YoSales) shown as dd/MM/yyyy, without any time-zone conversion. */
  static formatDay(day: string | null | undefined): string {
    if (!day) return '';
    const [y, m, d] = day.split('-');
    return d && m && y ? `${d}/${m}/${y}` : day;
  }
}
