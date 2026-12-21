import { of, throwError } from 'rxjs';

import { MySubscriptionComponent } from './my-subscription.component';
import { CoachSubscriptionState } from 'app/models/coach-subscription-state.model';
import { formatAmount } from 'app/models/subscription-onboarding.model';

describe('MySubscriptionComponent (SUB-37)', () => {
  let stateService: jasmine.SpyObj<any>;
  let billing: jasmine.SpyObj<any>;
  let router: jasmine.SpyObj<any>;
  const translate = { instant: (key: string) => key } as any;

  const active: CoachSubscriptionState = {
    status: 'ACTIVE', readOnly: false, brandingAllowed: true, planName: 'Pro', billingCycle: 'MONTHLY',
    // Midnight 15/11 in Tunis = 14/11 23:00 UTC: the next payment is on 15/11.
    currentPeriodEnd: '2026-11-14T23:00:00Z', accessUntil: '2026-11-14T23:00:00Z', timeZone: 'Africa/Tunis',
    cancelAtPeriodEnd: false, maxActiveClients: 20, activeClients: 7,
  };
  const invoices = [
    { id: 90, status: 'UNPAID', amount: 30, invoiceDate: '2026-11-10', dueDate: '2026-11-15', planName: 'Pro', subscriptionId: 41 },
    { id: 80, status: 'PAID', amount: 30, invoiceDate: '2026-10-10', dueDate: '2026-10-15', planName: 'Pro', subscriptionId: 41 },
  ];

  function create(state: CoachSubscriptionState | null): MySubscriptionComponent {
    stateService.refresh.and.returnValue(of(state));
    const c = new MySubscriptionComponent(stateService, billing, translate, router);
    c.ngOnInit();
    return c;
  }

  beforeEach(() => {
    stateService = jasmine.createSpyObj('CoachSubscriptionStateService', ['refresh']);
    billing = jasmine.createSpyObj('CoachBillingService',
      ['getInvoices', 'initiateInvoicePayment', 'cancelSubscription', 'resumeSubscription']);
    billing.getInvoices.and.returnValue(of(invoices));
    router = jasmine.createSpyObj('Router', ['navigate']);
    router.navigate.and.returnValue(Promise.resolve(true));
  });

  it('shows the plan, the next payment date (coach zone) and the invoices', () => {
    const c = create(active);

    expect(c.state?.planName).toBe('Pro');
    expect(c.dateLine).toEqual({ key: 'MY_SUB_NEXT_PAYMENT', date: '15/11/2026' });
    expect(c.invoices.length).toBe(2);
    expect(c.isPayable(c.invoices[0])).toBeTrue();
    expect(c.isPayable(c.invoices[1])).toBeFalse();
    expect(c.formatDay('2026-11-10')).toBe('10/11/2026');
  });

  it('free plan (2026-11-10): "Free", no date, upgrade to a paid plan; nothing to cancel nor to change', async () => {
    billing.getInvoices.and.returnValue(of([]));
    const c = create({ status: 'ACTIVE', freePlan: true, readOnly: false, brandingAllowed: false, planName: 'Free',
      billingCycle: 'MONTHLY', currentPeriodEnd: null, accessUntil: null, timeZone: 'Africa/Tunis',
      cancelAtPeriodEnd: false, maxActiveClients: 3, activeClients: 2 });

    expect(c.isFreePlan).toBeTrue();
    expect(c.statusLabelKey).toBe('SUB_STATUS_FREE');
    expect(c.dateLine).toEqual({ key: 'MY_SUB_FREE_NO_END', date: '' });
    expect(c.canUpgradeToPaid).toBeTrue();
    expect(c.canChangePlan).toBeFalse();
    expect(c.canCancel).toBeFalse();
    expect(c.isReadOnly).toBeFalse();

    await c.cancel();
    expect(billing.cancelSubscription).not.toHaveBeenCalled();
    c.reactivate();
    expect(router.navigate).toHaveBeenCalledWith(['/subscription/checkout']);
  });

  it('a paying coach keeps the status badge, the plan change and the cancellation', () => {
    const c = create(active);

    expect(c.statusLabelKey).toBe('SUB_STATUS_ACTIVE');
    expect(c.canUpgradeToPaid).toBeFalse();
    expect(c.canChangePlan).toBeTrue();
    expect(c.canCancel).toBeTrue();
  });

  it('an invited coach (2026-12-18) only reads « Invité »: no date, no « unlimited »', () => {
    const c = create({ ...active, complimentary: true, planName: 'Illimité' });

    expect(c.isInvited).toBeTrue();
    expect(c.statusLabelKey).toBe('SUB_STATUS_INVITED');
    expect(c.dateLine).toBeNull();
  });

  it('pays an open invoice from the page (Flouci)', () => {
    billing.initiateInvoicePayment.and.returnValue(of({ redirectUrl: 'https://flouci.example/pay/90' }));
    const c = create(active);
    const redirect = spyOn<any>(c, 'redirectTo');

    c.pay(c.invoices[0]);

    expect(billing.initiateInvoicePayment).toHaveBeenCalledWith(90);
    expect(redirect).toHaveBeenCalledWith('https://flouci.example/pay/90');
  });

  it('cancels after confirmation, then can take the cancellation back', async () => {
    billing.cancelSubscription.and.returnValue(of({ cancelAtPeriodEnd: true }));
    const c = create(active);
    spyOn<any>(c, 'confirmCancellation').and.returnValue(Promise.resolve(true));
    expect(c.canCancel).toBeTrue();
    expect(c.canResume).toBeFalse();

    stateService.refresh.and.returnValue(of({ ...active, cancelAtPeriodEnd: true }));
    await c.cancel();

    expect(billing.cancelSubscription).toHaveBeenCalled();
    expect(c.canResume).toBeTrue();
    expect(c.dateLine).toEqual({ key: 'MY_SUB_ACCESS_UNTIL', date: '14/11/2026' });

    billing.resumeSubscription.and.returnValue(of({ cancelAtPeriodEnd: false }));
    stateService.refresh.and.returnValue(of(active));
    c.resume();
    expect(billing.resumeSubscription).toHaveBeenCalled();
    expect(c.canCancel).toBeTrue();
  });

  it('does not cancel when the coach keeps the subscription', async () => {
    const c = create(active);
    spyOn<any>(c, 'confirmCancellation').and.returnValue(Promise.resolve(false));

    await c.cancel();

    expect(billing.cancelSubscription).not.toHaveBeenCalled();
  });

  it('asks in the cancellation dialog, with the last day of access, and cancels only on confirmation', async () => {
    billing.cancelSubscription.and.returnValue(of({ cancelAtPeriodEnd: true }));
    const c = create(active);

    const kept = c.cancel();
    expect(c.cancelDialog).toEqual({ until: '14/11/2026' });
    c.closeCancelDialog(false);
    await kept;
    expect(c.cancelDialog).toBeNull();
    expect(billing.cancelSubscription).not.toHaveBeenCalled();

    const cancelled = c.cancel();
    c.closeCancelDialog(true);
    await cancelled;
    expect(billing.cancelSubscription).toHaveBeenCalledTimes(1);
  });

  it('a read-only coach sees "Reactivate", which leads to the payment screen', () => {
    const c = create({ status: 'EXPIRED', readOnly: true, brandingAllowed: false, planName: 'Pro' });

    expect(c.isReadOnly).toBeTrue();
    expect(c.canCancel).toBeFalse();
    c.reactivate();
    expect(router.navigate).toHaveBeenCalledWith(['/subscription/checkout']);
  });

  it('a late coach sees the last day to pay', () => {
    const c = create({ ...active, status: 'PAST_DUE', openInvoiceDueDate: '2026-11-22' });
    expect(c.dateLine).toEqual({ key: 'MY_SUB_PAY_BEFORE', date: '22/11/2026' });
  });

  it('shows the scheduled plan change with its plan and day (coach zone)', () => {
    expect(create(active).pendingChange).toBeNull();
    const c = create({ ...active, pendingPlanChange: { planId: 4, planName: 'Starter', effectiveAt: '2026-11-14T23:00:00Z' } });
    expect(c.pendingChange).toEqual({ plan: 'Starter', date: '15/11/2026' });
  });

  it('a resume refused after the end shows a clear message', () => {
    billing.resumeSubscription.and.returnValue(throwError(() => ({ error: { code: 'RESUME_NOT_ALLOWED' } })));
    const c = create({ ...active, cancelAtPeriodEnd: true });

    c.resume();

    expect(c.actionError).toBe('MY_SUB_RESUME_NOT_ALLOWED');
  });

  it('shows the invoices 5 per page and keeps the page after a reload', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ ...invoices[1], id: 100 + i }));
    billing.getInvoices.and.returnValue(of(many));
    const c = create(active);

    expect(c.invoicePageCount).toBe(3);
    expect(c.invoicePages).toEqual([0, 1, 2]);
    expect(c.pagedInvoices.map((i) => i.id)).toEqual([100, 101, 102, 103, 104]);

    c.goToInvoicePage(2);
    expect(c.pagedInvoices.map((i) => i.id)).toEqual([110, 111]);
    c.goToInvoicePage(3);
    c.goToInvoicePage(-1);
    expect(c.invoicePage).toBe(2);

    c.load();
    expect(c.invoicePage).toBe(2);
    billing.getInvoices.and.returnValue(of(many.slice(0, 4)));
    c.load();
    expect(c.invoicePage).toBe(0);
    expect(c.invoicePageCount).toBe(1);
  });

  describe('SUB-62: card saved at Stripe', () => {
    const byCard: CoachSubscriptionState = {
      ...active, paymentGateway: 'STRIPE', currency: 'USD', autoCharge: true,
      card: { brand: 'visa', last4: '4242', expMonth: 3, expYear: 2028 },
    };

    beforeEach(() => {
      billing.setAutoCharge = jasmine.createSpy('setAutoCharge').and.returnValue(of({ autoCharge: false }));
      billing.startCardChange = jasmine.createSpy('startCardChange').and.returnValue(of({ redirectUrl: 'https://checkout.stripe.test/setup' }));
    });

    it('shows the card and the automatic renewal date', () => {
      const c = create(byCard);
      expect(c.paidByCard).toBeTrue();
      expect(c.cardLabel).toBe('Visa •••• 4242');
      expect(c.cardExpiry).toBe('03/28');
      expect(c.dateLine).toEqual({ key: 'MY_SUB_NEXT_CHARGE', date: '15/11/2026' });
    });

    it('a coach paid by Flouci has no card section', () => {
      const c = create(active);
      expect(c.paidByCard).toBeFalse();
      expect(c.dateLine?.key).toBe('MY_SUB_NEXT_PAYMENT');
    });

    it('"I pay each invoice myself" after confirmation, and back to the automatic renewal', async () => {
      const c = create(byCard);
      const confirm = spyOn<any>(c, 'confirm').and.returnValue(Promise.resolve(false));
      await c.setAutoCharge(false);
      expect(billing.setAutoCharge).not.toHaveBeenCalled();

      confirm.and.returnValue(Promise.resolve(true));
      await c.setAutoCharge(false);
      expect(billing.setAutoCharge).toHaveBeenCalledWith(false);

      c.state = { ...byCard, autoCharge: false };
      await c.setAutoCharge(true);
      expect(billing.setAutoCharge).toHaveBeenCalledWith(true);
    });

    it('opens the Stripe page to change the card', () => {
      const c = create(byCard);
      const redirect = spyOn<any>(c, 'redirectTo');
      c.changeCard();
      expect(redirect).toHaveBeenCalledWith('https://checkout.stripe.test/setup');
    });
  });

  it('shows the referral credit of an invoice and "paid by credit" when it paid all of it (AFF-28)', () => {
    const c = create(active);
    const reduced = { ...invoices[0], amount: 62.3, referralCreditAmount: 26.7 } as any;
    const covered = { ...invoices[1], amount: 0, referralCreditAmount: 89, status: 'PAID' } as any;

    expect(c.creditLine(reduced)).toEqual({ total: c.money(89, 'TND'), credit: c.money(26.7, 'TND') });
    expect(c.creditLine(invoices[0] as any)).toBeNull();
    expect(c.invoiceStatusKey(reduced)).toBe('INVOICE_STATUS_UNPAID');
    expect(c.isPayable(reduced)).toBeTrue();
    expect(c.invoiceStatusKey(covered)).toBe('INVOICE_STATUS_PAID_BY_CREDIT');
    expect(c.isPayable(covered)).toBeFalse();
  });

  it('PRIX-07: a coach who keeps a former price sees it, with the day the current price applies', () => {
    const base: CoachSubscriptionState = {
      status: 'ACTIVE', readOnly: false, brandingAllowed: true, timeZone: 'America/Montreal', currency: 'TND',
      planId: 4, planName: 'Pro', planPrice: 69, currentPeriodEnd: '2026-12-15T05:00:00Z',
    } as CoachSubscriptionState;

    expect(create(base).guaranteedLine).toBeNull();
    expect(create({ ...base, guaranteedPrice: 49, guaranteedPlanId: 4 }).guaranteedLine)
      .toEqual({ key: 'MY_SUB_PRICE_GUARANTEED', params: { price: formatAmount(49, 'TND'), planPrice: formatAmount(69, 'TND'), date: '' } });
    // The end is a day in Tunis (00:00 on 01/03/2027), even for a coach whose zone is still on 28/02.
    const until = create({ ...base, guaranteedPrice: 49, guaranteedPlanId: 4, guaranteedPriceUntil: '2027-02-28T23:00:00Z' }).guaranteedLine;
    expect(until?.key).toBe('MY_SUB_PRICE_GUARANTEED_UNTIL');
    expect(until?.params['date']).toBe('01/03/2027');
    // For the plan of a scheduled change, or not below the current price: nothing to say here.
    expect(create({ ...base, guaranteedPrice: 49, guaranteedPlanId: 5 }).guaranteedLine).toBeNull();
    expect(create({ ...base, guaranteedPrice: 69, guaranteedPlanId: 4 }).guaranteedLine).toBeNull();
  });
});
