import { SubscriptionNoticeComponent } from './subscription-notice.component';
import { SubscriptionNoticeService } from 'app/service/subscription-notice.service';
import { of } from 'rxjs';

/** No subscription state read, French app (plan features, 2026-11-11). */
const STATES = { snapshot: null, refresh: () => of(null) } as any;
const TRANSLATE = { currentLang: 'fr' } as any;

describe('SubscriptionNoticeComponent (SUB-29)', () => {
  const view = SubscriptionNoticeComponent.viewOf;

  it('test 15: read-only because the free plan allows fewer active clients: keep some, with the figures', () => {
    const v = view({ code: 'SUBSCRIPTION_READ_ONLY', reason: 'FREE_PLAN_OVER_LIMIT', activeClients: 5, maxClients: 3,
      clientsToArchive: 2 });
    expect(v.titleKey).toBe('NOTICE_FREE_PLAN_OVER_TITLE');
    expect(v.textKey).toBe('NOTICE_FREE_PLAN_OVER_TEXT');
    expect(v.textParams).toEqual({ max: 3, count: 5 });
    expect(v.actionKey).toBe('FREE_PLAN_KEEP_ACTION');
    expect(v.actionPath).toBe('/subscription/keep-clients');
    // Any other read-only refusal keeps « choose a plan ».
    expect(view({ code: 'SUBSCRIPTION_READ_ONLY' }).titleKey).toBe('NOTICE_READ_ONLY_TITLE');
  });

  it('2026-12-20: invited coach: the limit and lock messages name the invitation, never a plan or a price', () => {
    const limit = SubscriptionNoticeComponent.invitedView(
      view({ code: 'CLIENT_LIMIT_REACHED', reason: 'PLAN', limit: 10, current: 10, suggestedPlan: { planId: 2, planName: 'Pro', price: 89 } } as any),
      { code: 'CLIENT_LIMIT_REACHED', reason: 'PLAN' });
    expect(limit.textKey).toBe('NOTICE_LIMIT_INVITED_TEXT');
    expect(limit.textParams).toBeUndefined();
    expect(limit.actionKey).toBeUndefined();
    expect(limit.actionPath).toBeUndefined();

    const locked = SubscriptionNoticeComponent.invitedView(view({ code: 'FEATURE_LOCKED', feature: 'feature.join_link' } as any),
      { code: 'FEATURE_LOCKED' });
    expect(locked.textKey).toBe('NOTICE_FEATURE_INVITED_TEXT');
    expect(locked.actionKey).toBeUndefined();
  });

  it('trial limit: "Limit reached (5 active clients)" and a button to the payment screen', () => {
    const v = view({ code: 'CLIENT_LIMIT_REACHED', reason: 'TRIAL', limit: 5, current: 5 });
    expect(v.titleKey).toBe('NOTICE_LIMIT_TITLE');
    expect(v.titleParams).toEqual({ count: 5 });
    expect(v.textKey).toBe('NOTICE_LIMIT_TRIAL_TEXT');
    expect(v.actionPath).toBe('/subscription/checkout');
  });

  it('free plan (2026-11-10): the limit and the locked branding lead to the payment screen, with their own texts', () => {
    const limit = view({ code: 'CLIENT_LIMIT_REACHED', reason: 'FREE_PLAN', limit: 3, current: 3 });
    expect(limit.titleParams).toEqual({ count: 3 });
    expect(limit.textKey).toBe('NOTICE_LIMIT_FREE_PLAN_TEXT');
    expect(limit.actionKey).toBe('UPGRADE_TO_PAID_PLAN');
    expect(limit.actionPath).toBe('/subscription/checkout');

    const branding = view({ code: 'FEATURE_LOCKED', feature: 'WEBSITE', reason: 'FREE_PLAN' });
    expect(branding.textKey).toBe('NOTICE_BRANDING_FREE_PLAN_TEXT');
    expect(branding.actionPath).toBe('/subscription/checkout');
  });

  it('plan limit with a suggested plan: "Upgrade to plan Y for Z TND"', () => {
    const v = view({ code: 'CLIENT_LIMIT_REACHED', reason: 'PLAN', limit: 20, current: 20,
      suggestedPlan: { planId: 7, planName: 'Pro', price: 90, proratedCost: 13.333 } });
    expect(v.textKey).toBe('NOTICE_LIMIT_PLAN_SUGGESTED_NOW_TEXT');
    // Payment audit D6: each amount with its currency (TND when none is given).
    const nbsp = (s: unknown) => String(s).replace(/[  ]/g, ' ');
    expect(v.textParams?.['plan']).toBe('Pro');
    expect(nbsp(v.textParams?.['price'])).toBe('90 TND');
    expect(nbsp(v.textParams?.['now'])).toBe('13,333 TND');
    const dollars = view({ code: 'CLIENT_LIMIT_REACHED', reason: 'PLAN', limit: 20, current: 20,
      suggestedPlan: { planId: 7, planName: 'Pro', price: 29, proratedCost: 4.5, currency: 'USD' } });
    expect(nbsp(dollars.textParams?.['price'])).toBe('29 $');
    expect(nbsp(dollars.textParams?.['now'])).toBe('4,50 $');
    // SUB-46: the plan-change screen, the suggested plan preselected.
    expect(v.actionPath).toBe('/subscription/change-plan');
    expect(v.actionQuery).toEqual({ planId: 7 });
    const free = view({ code: 'CLIENT_LIMIT_REACHED', reason: 'PLAN', limit: 20, current: 20,
      suggestedPlan: { planId: 7, planName: 'Pro', price: 90, proratedCost: null } });
    expect(free.textKey).toBe('NOTICE_LIMIT_PLAN_SUGGESTED_TEXT');
  });

  it('plan limit without suggestion (no bigger plan): archive a client or choose a bigger plan', () => {
    const v = view({ code: 'CLIENT_LIMIT_REACHED', reason: 'PLAN', limit: 20, current: 20, suggestedPlan: null });
    expect(v.textKey).toBe('NOTICE_LIMIT_PLAN_TEXT');
    expect(v.actionPath).toBe('/clients');
  });

  it('limit lowered by a scheduled downgrade: take the scheduled change back, no upgrade offered', () => {
    const v = view({ code: 'CLIENT_LIMIT_REACHED', reason: 'SCHEDULED_DOWNGRADE', limit: 10, current: 10, suggestedPlan: null,
      scheduledPlanName: 'Starter' });
    expect(v.titleParams).toEqual({ count: 10 });
    expect(v.textParams).toEqual({ plan: 'Starter' });
    expect(v.actionKey).toBe('CHANGE_PLAN_CANCEL_SCHEDULED');
    expect(v.actionPath).toBe('/subscription/change-plan');
    expect(v.actionQuery).toBeUndefined();
  });

  it('locked branding: the validated message and "View plans / Unlock branding"', () => {
    const v = view({ code: 'FEATURE_LOCKED', feature: 'WEBSITE', reason: 'TRIAL' });
    expect(v.textKey).toBe('NOTICE_BRANDING_TEXT');
    expect(v.actionKey).toBe('NOTICE_UNLOCK_BRANDING');
    expect(v.actionPath).toBe('/subscription/checkout');
  });

  it('feature paused by the admin (2026-12-11): says it is paused, nothing to buy', () => {
    const v = view({ code: 'FEATURE_LOCKED', feature: 'feature.referral', reason: 'PAUSED', featureLabel: 'Parrainage' } as any);
    expect(v.titleKey).toBe('NOTICE_FEATURE_PAUSED_NAMED_TITLE');
    expect(v.titleParams).toEqual({ name: 'Parrainage' });
    expect(v.textKey).toBe('NOTICE_FEATURE_PAUSED_TEXT');
    expect(v.actionKey).toBeUndefined();
    expect(view({ code: 'FEATURE_LOCKED', feature: 'feature.website', reason: 'PAUSED' } as any).titleKey)
      .toBe('NOTICE_FEATURE_PAUSED_TITLE');
  });

  it('blocked account (read only, from any refusal): choose a plan', () => {
    for (const notice of [
      { code: 'SUBSCRIPTION_READ_ONLY' as const },
      { code: 'CLIENT_LIMIT_REACHED' as const, reason: 'READ_ONLY' },
      { code: 'FEATURE_LOCKED' as const, reason: 'READ_ONLY' },
    ]) {
      const v = view(notice);
      expect(v.titleKey).toBe('NOTICE_READ_ONLY_TITLE');
      expect(v.actionPath).toBe('/subscription/checkout');
    }
  });

  it('the button closes the window and goes to the screen', () => {
    const router = jasmine.createSpyObj('Router', ['navigate']);
    router.navigate.and.returnValue(Promise.resolve(true));
    const notices = new SubscriptionNoticeService();
    const c = new SubscriptionNoticeComponent(notices, router, STATES, TRANSLATE);
    c.ngOnInit();

    notices.publishIfSubscriptionRefusal({ code: 'CLIENT_LIMIT_REACHED', reason: 'TRIAL', limit: 5, current: 5 });
    expect(c.view).not.toBeNull();
    c.act();

    expect(c.view).toBeNull();
    expect(router.navigate).toHaveBeenCalledWith(['/subscription/checkout'], { queryParams: undefined });
    c.ngOnDestroy();
  });

  it('the suggested plan reaches the plan-change screen preselected', () => {
    const router = jasmine.createSpyObj('Router', ['navigate']);
    router.navigate.and.returnValue(Promise.resolve(true));
    const notices = new SubscriptionNoticeService();
    const c = new SubscriptionNoticeComponent(notices, router, STATES, TRANSLATE);
    c.ngOnInit();

    notices.publishIfSubscriptionRefusal({ code: 'CLIENT_LIMIT_REACHED', reason: 'PLAN', limit: 20, current: 20,
      suggestedPlan: { planId: 7, planName: 'Pro', price: 90, proratedCost: null } });
    c.act();

    expect(c.view).toBeNull();
    expect(router.navigate).toHaveBeenCalledWith(['/subscription/change-plan'], { queryParams: { planId: 7 } });
    c.ngOnDestroy();
  });

  it('only subscription refusals are published (other errors keep their usual handling)', () => {
    const notices = new SubscriptionNoticeService();
    expect(notices.publishIfSubscriptionRefusal({ code: 'CLIENT_ARCHIVED' })).toBeFalse();
    expect(notices.publishIfSubscriptionRefusal('Server error')).toBeFalse();
    expect(notices.publishIfSubscriptionRefusal(null)).toBeFalse();
    expect(notices.publishIfSubscriptionRefusal({ code: 'FEATURE_LOCKED' })).toBeTrue();
  });
});
