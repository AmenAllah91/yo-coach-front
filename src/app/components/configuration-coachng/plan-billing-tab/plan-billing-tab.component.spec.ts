import { Subject, of } from 'rxjs';

import { PlanBillingTabComponent } from './plan-billing-tab.component';
import { CoachSubscriptionState } from 'app/models/coach-subscription-state.model';

describe('PlanBillingTabComponent (settings, same as My subscription)', () => {
  let stateService: jasmine.SpyObj<any>;
  let billing: jasmine.SpyObj<any>;
  let router: jasmine.SpyObj<any>;
  let states: Subject<CoachSubscriptionState | null>;
  const translate = { instant: (key: string) => key } as any;

  const active: CoachSubscriptionState = {
    status: 'ACTIVE', readOnly: false, brandingAllowed: true, planName: 'Pro', billingCycle: 'MONTHLY',
    currentPeriodEnd: '2026-11-14T23:00:00Z', accessUntil: '2026-11-14T23:00:00Z', timeZone: 'Africa/Tunis',
    cancelAtPeriodEnd: false, maxActiveClients: 20, activeClients: 7,
  };
  const invoices = [
    { id: 90, status: 'UNPAID', amount: 30, invoiceDate: '2026-11-10', dueDate: '2026-11-15', planName: 'Pro', subscriptionId: 41 },
  ];

  function create(state: CoachSubscriptionState | null): PlanBillingTabComponent {
    stateService.refresh.and.returnValue(of(state));
    const c = new PlanBillingTabComponent(stateService, billing, translate, router);
    c.ngOnInit();
    return c;
  }

  beforeEach(() => {
    stateService = jasmine.createSpyObj('CoachSubscriptionStateService', ['refresh']);
    states = new Subject<CoachSubscriptionState | null>();
    stateService.states$ = states.asObservable();
    billing = jasmine.createSpyObj('CoachBillingService', ['getInvoices', 'initiateInvoicePayment']);
    billing.getInvoices.and.returnValue(of(invoices));
    router = jasmine.createSpyObj('Router', ['navigate']);
    router.navigate.and.returnValue(Promise.resolve(true));
  });

  it('shows the same plan, date and invoices as My subscription', () => {
    const c = create(active);

    expect(c.state?.planName).toBe('Pro');
    expect(c.dateLine).toEqual({ key: 'MY_SUB_NEXT_PAYMENT', date: '15/11/2026' });
    expect(c.invoices.length).toBe(1);
    expect(c.isPayable(c.invoices[0])).toBeTrue();
    expect(c.canChangePlan).toBeTrue();
    expect(c.hasPlanActions).toBeTrue();
  });

  it('2026-12-20: invited coach: no plan, no price, no button, no card, nothing to pay, even on an ended trial', () => {
    for (const base of [
      { ...active, complimentary: true, freePlan: true },
      { ...active, complimentary: true, status: 'TRIAL' as const, trialDaysLeft: 2 },
      { ...active, complimentary: true, status: 'EXPIRED' as const, paymentGateway: 'STRIPE', planPrice: 45 },
      { ...active, complimentary: true, status: 'PAST_DUE' as const, guaranteedPrice: 30, guaranteedPlanId: 1, planId: 1, planPrice: 45,
        pendingPlanChange: { planId: 4, planName: 'Starter', effectiveAt: '2026-11-14T23:00:00Z' } },
    ]) {
      const c = create(base);
      expect(c.isInvited).withContext(base.status).toBeTrue();
      expect(c.plansShown).withContext(base.status).toBeNull();
      expect(c.hasPlanActions).withContext(base.status).toBeFalse();
      expect(c.isReadOnly).withContext(base.status).toBeFalse();
      expect(c.priceLine).withContext(base.status).toBeNull();
      expect(c.lateInvoice).withContext(base.status).toBeNull();
      expect(c.paidByCard).withContext(base.status).toBeFalse();
      expect(c.guaranteedLine).withContext(base.status).toBeNull();
      expect(c.pendingChange).withContext(base.status).toBeNull();
      expect(c.dateLine).withContext(base.status).toBeNull();
    }
  });

  it('2027-01-02: lists the features offered on top of the plan, until their last day', () => {
    const c = create({ ...active, planName: 'Starter', features: [
      { code: 'feature.website', labelFr: 'Site du coach', allowed: true, gift: true, giftEndsAt: '2027-03-31T23:00:00Z' },
      { code: 'feature.branding', labelFr: 'Couleurs', allowed: true, gift: true, giftEndsAt: null },
      { code: 'feature.contact_form', labelFr: 'Formulaire de contact', allowed: true, gift: false },
      { code: 'feature.team', labelFr: 'Équipe', allowed: false, gift: true },
    ] });

    expect(c.giftedFeatures.map((g) => g.feature)).toEqual(['Site du coach', 'Couleurs']);
    expect(c.giftedFeatures[0].until).toContain('2027');
    expect(c.giftedFeatures[0].until).toContain('31');
    expect(c.giftedFeatures[1].until).toBe('');
    expect(create(active).giftedFeatures).toEqual([]);
  });

  it('fills the usage bar with the active clients out of the plan limit', () => {
    expect(create(active).usagePercent).toBe(35);
    expect(create({ ...active, activeClients: 30 }).usagePercent).toBe(100);
    expect(create({ ...active, maxActiveClients: null }).usagePercent).toBe(0);
    expect(create({ ...active, activeClients: 0, maxActiveClients: 2147483647 }).usagePercent).toBe(0);
  });

  it('pays an open invoice from the tab (Flouci)', () => {
    billing.initiateInvoicePayment.and.returnValue(of({ redirectUrl: 'https://flouci.example/pay/90' }));
    const c = create(active);
    const redirect = spyOn<any>(c, 'redirectTo');

    c.pay(c.invoices[0]);

    expect(billing.initiateInvoicePayment).toHaveBeenCalledWith(90);
    expect(redirect).toHaveBeenCalledWith('https://flouci.example/pay/90');
  });

  it('shows the scheduled plan change, like My subscription', () => {
    const c = create({ ...active, pendingPlanChange: { planId: 4, planName: 'Starter', effectiveAt: '2026-11-14T23:00:00Z' } });

    expect(c.pendingChange).toEqual({ plan: 'Starter', date: '15/11/2026' });
  });

  it('offers the paid plan during the trial, listed on the page itself (one subscription page)', () => {
    const c = create({ ...active, status: 'TRIAL', trialEndsAt: '2026-10-20T23:00:00Z' });

    expect(c.isTrial).toBeTrue();
    expect(c.canChangePlan).toBeFalse();
    expect(c.plansShown).toBe('checkout');
    c.reactivate();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('lists the other plans of a paying coach and selects the suggested one there', () => {
    const c = create(active);

    expect(c.plansShown).toBe('change');
    c.changePlan(4);
    expect(c.preselectPlanId).toBe(4);
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('follows a change made in the plans block', () => {
    const c = create(active);

    states.next({ ...active, pendingPlanChange: { planId: 4, planName: 'Starter', effectiveAt: '2026-11-14T23:00:00Z' } });

    expect(c.pendingChange).toEqual({ plan: 'Starter', date: '15/11/2026' });
    c.ngOnDestroy();
  });
});
