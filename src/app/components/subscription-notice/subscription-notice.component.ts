import { Component, HostListener, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { Subject, takeUntil } from 'rxjs';

import { SubscriptionNotice, SubscriptionNoticeService } from 'app/service/subscription-notice.service';
import { CHANGE_PLAN_PATH } from 'app/components/change-plan/change-plan.path';
import { CHECKOUT_PATH } from 'app/template/layout/sidebar/sidebar.component';
import { KEEP_CLIENTS_PATH } from 'app/components/free-plan-keep-clients/keep-clients.path';
import { formatAmount } from 'app/models/subscription-onboarding.model';
import { CoachSubscriptionStateService, featureLabel } from 'app/service/coach-subscription-state.service';
import { TranslateService } from '@ngx-translate/core';
import { isInvitedCoach } from '../../models/coach-subscription-state.model';

export interface NoticeView {
  icon: string;
  titleKey: string;
  titleParams?: Record<string, unknown>;
  textKey: string;
  textParams?: Record<string, unknown>;
  /** Main button: label and route. None = only "Close". */
  actionKey?: string;
  actionPath?: string;
  actionQuery?: Record<string, unknown>;
}

/**
 * SUB-29: the message shown when CE refuses an action because of the subscription: active client limit (SUB-26),
 * paid branding (SUB-27) or blocked account (SUB-28). Placed once in the main layout.
 */
@Component({
  selector: 'app-subscription-notice',
  standalone: true,
  imports: [CommonModule, TranslateModule, FeatherModule],
  templateUrl: './subscription-notice.component.html',
  styleUrl: './subscription-notice.component.scss',
})
export class SubscriptionNoticeComponent implements OnInit, OnDestroy {
  view: NoticeView | null = null;
  private destroy$ = new Subject<void>();

  constructor(private notices: SubscriptionNoticeService, private router: Router,
              private states: CoachSubscriptionStateService, private translate: TranslateService) {}

  ngOnInit(): void {
    this.notices.notices$.pipe(takeUntil(this.destroy$)).subscribe((notice) => {
      // Plan features (2026-11-11): the name of the locked feature, from the plan the coach sees.
      const label = notice.code === 'FEATURE_LOCKED'
        ? featureLabel(this.states.snapshot, notice.feature, this.translate.currentLang) : null;
      this.view = SubscriptionNoticeComponent.viewOf(label ? { ...notice, featureLabel: label } : notice);
      const state = this.states.snapshot;
      if (this.view.actionPath === CHANGE_PLAN_PATH && notice.code === 'FEATURE_LOCKED'
          && (state?.freePlan || state?.status === 'TRIAL')) {
        this.view = { ...this.view, actionPath: CHECKOUT_PATH }; // the first paid plan is chosen on the payment screen
      }
      if (isInvitedCoach(state) && this.view) {
        this.view = SubscriptionNoticeComponent.invitedView(this.view, notice);
      }
      if (notice.code === 'FEATURE_LOCKED') {
        this.states.refresh().subscribe(); // the padlocks follow the answer of the server
      }
    });
  }

  /**
   * 2026-12-20: an invited coach sees no plan and no price. The limit and lock messages keep their title, say it is the
   * invitation that sets them, and have only « Close » (never « choose a plan », never a price).
   */
  static invitedView(view: NoticeView, notice: Pick<SubscriptionNotice, 'code' | 'reason'>): NoticeView {
    const plain = { ...view, actionKey: undefined, actionPath: undefined, actionQuery: undefined };
    if (notice.code === 'FEATURE_LOCKED' && notice.reason === 'PAUSED') return plain;
    if (notice.code === 'FEATURE_LOCKED') return { ...plain, textKey: 'NOTICE_FEATURE_INVITED_TEXT', textParams: undefined };
    if (notice.code === 'SUBSCRIPTION_READ_ONLY' || notice.reason === 'READ_ONLY') return plain;
    return { ...plain, textKey: 'NOTICE_LIMIT_INVITED_TEXT', textParams: undefined };
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  @HostListener('document:keydown.escape')
  close(): void {
    this.view = null;
  }

  act(): void {
    // Read before closing: the suggested plan must reach the plan-change screen.
    const path = this.view?.actionPath;
    const query = this.view?.actionQuery;
    this.view = null;
    if (path) {
      void this.router.navigate([path], { queryParams: query });
    }
  }

  /** The website and the app colors keep their own messages (paid branding). */
  static isBranding(feature: string | null | undefined): boolean {
    return !feature || ['WEBSITE', 'MOBILE_THEME', 'feature.website', 'feature.branding'].includes(feature);
  }

  static viewOf(notice: SubscriptionNotice): NoticeView {
    const blocked: NoticeView = {
      icon: 'lock',
      titleKey: 'NOTICE_READ_ONLY_TITLE',
      textKey: 'NOTICE_READ_ONLY_TEXT',
      actionKey: 'NOTICE_CHOOSE_PLAN',
      actionPath: CHECKOUT_PATH,
    };
    if (notice.code === 'SUBSCRIPTION_READ_ONLY' && notice.reason === 'FREE_PLAN_OVER_LIMIT') {
      // Test 15 (2026-12-19): on the free plan with too many active clients: keep few enough, or choose a plan (banner).
      return {
        icon: 'users',
        titleKey: 'NOTICE_FREE_PLAN_OVER_TITLE',
        textKey: 'NOTICE_FREE_PLAN_OVER_TEXT',
        textParams: { max: notice.maxClients ?? '', count: notice.activeClients ?? '' },
        actionKey: 'FREE_PLAN_KEEP_ACTION',
        actionPath: KEEP_CLIENTS_PATH,
      };
    }
    if (notice.code === 'SUBSCRIPTION_READ_ONLY' || notice.reason === 'READ_ONLY') {
      return blocked;
    }
    if (notice.code === 'FEATURE_LOCKED' && notice.reason === 'PAUSED') {
      // Feature switches (2026-12-11): turned off by YoCoach for every coach, nothing to buy.
      return {
        icon: 'pause-circle',
        titleKey: notice.featureLabel ? 'NOTICE_FEATURE_PAUSED_NAMED_TITLE' : 'NOTICE_FEATURE_PAUSED_TITLE',
        titleParams: { name: notice.featureLabel ?? '' },
        textKey: 'NOTICE_FEATURE_PAUSED_TEXT',
      };
    }
    if (notice.code === 'FEATURE_LOCKED' && !SubscriptionNoticeComponent.isBranding(notice.feature)) {
      // Plan features (2026-11-11): any other feature the plan does not include.
      return {
        icon: 'lock',
        titleKey: notice.featureLabel ? 'NOTICE_FEATURE_NAMED_TITLE' : 'NOTICE_FEATURE_TITLE',
        titleParams: { name: notice.featureLabel ?? '' },
        textKey: 'NOTICE_FEATURE_PLAN_TEXT',
        actionKey: 'NOTICE_CHOOSE_PLAN',
        actionPath: CHANGE_PLAN_PATH,
      };
    }
    if (notice.code === 'FEATURE_LOCKED') {
      return {
        icon: 'lock',
        titleKey: 'NOTICE_BRANDING_TITLE',
        // Free plan (2026-11-10): not "after your free trial", there is none.
        textKey: notice.reason === 'FREE_PLAN' ? 'NOTICE_BRANDING_FREE_PLAN_TEXT' : 'NOTICE_BRANDING_TEXT',
        actionKey: 'NOTICE_UNLOCK_BRANDING',
        actionPath: CHECKOUT_PATH,
      };
    }
    // CLIENT_LIMIT_REACHED
    const title = { titleKey: 'NOTICE_LIMIT_TITLE', titleParams: { count: notice.limit ?? notice.current ?? '' } };
    if (notice.reason === 'TRIAL') {
      return {
        icon: 'users',
        ...title,
        textKey: 'NOTICE_LIMIT_TRIAL_TEXT',
        actionKey: 'UPGRADE_TO_PAID_PLAN',
        actionPath: CHECKOUT_PATH,
      };
    }
    if (notice.reason === 'FREE_PLAN') {
      // Free plan (2026-11-10): the first paid plan is chosen on the payment screen, like after a trial.
      return {
        icon: 'users',
        ...title,
        textKey: 'NOTICE_LIMIT_FREE_PLAN_TEXT',
        actionKey: 'UPGRADE_TO_PAID_PLAN',
        actionPath: CHECKOUT_PATH,
      };
    }
    if (notice.reason === 'SCHEDULED_DOWNGRADE') {
      // The limit is the one of the smaller plan scheduled for the renewal: taking that change back gives the places
      // again (no upgrade to suggest). The plan-change screen shows the scheduled change and its "Cancel" button.
      return {
        icon: 'users',
        ...title,
        textKey: 'NOTICE_LIMIT_PLAN_TEXT',
        // For the dedicated text (to add to the i18n files): "the limit of the {{plan}} plan applies until the renewal".
        textParams: { plan: notice.scheduledPlanName ?? '' },
        actionKey: 'CHANGE_PLAN_CANCEL_SCHEDULED',
        actionPath: CHANGE_PLAN_PATH,
      };
    }
    if (notice.suggestedPlan?.planName) {
      const plan = notice.suggestedPlan;
      return {
        icon: 'users',
        ...title,
        textKey: plan.proratedCost ? 'NOTICE_LIMIT_PLAN_SUGGESTED_NOW_TEXT' : 'NOTICE_LIMIT_PLAN_SUGGESTED_TEXT',
        // Payment audit D6: amounts with their own currency (the one of the subscription), never "TND" written in.
        textParams: {
          plan: plan.planName,
          price: formatAmount(plan.price, plan.currency),
          now: formatAmount(plan.proratedCost, plan.currency),
        },
        // SUB-46: the plan-change screen, the suggested plan preselected.
        actionKey: 'NOTICE_CHANGE_TO_PLAN',
        actionPath: CHANGE_PLAN_PATH,
        actionQuery: plan.planId ? { planId: plan.planId } : undefined,
      };
    }
    return {
      icon: 'users',
      ...title,
      textKey: 'NOTICE_LIMIT_PLAN_TEXT',
      actionKey: 'NOTICE_MANAGE_CLIENTS',
      actionPath: '/clients',
    };
  }
}
