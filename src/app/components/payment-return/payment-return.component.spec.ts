import { discardPeriodicTasks, fakeAsync, tick } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';

import { POLL_INTERVAL_MS, POLL_MAX_ATTEMPTS, PaymentReturnComponent, REDIRECT_DELAY_MS } from './payment-return.component';

describe('PaymentReturnComponent (SUB-23)', () => {
  let billing: jasmine.SpyObj<any>;
  let stateService: jasmine.SpyObj<any>;
  let router: jasmine.SpyObj<any>;
  let yomate: jasmine.SpyObj<any>;

  function create(outcome: 'success' | 'failed', invoiceId: string | null): PaymentReturnComponent {
    const route = {
      snapshot: { data: { outcome }, queryParamMap: { get: (k: string) => (k === 'invoiceId' ? invoiceId : null) } },
    } as any;
    const component = new PaymentReturnComponent(route, router, billing, stateService, yomate);
    component.ngOnInit();
    return component;
  }

  const status = (paid: boolean, paymentFailed = false) => of({ invoiceId: 90, status: paid ? 'PAID' : 'UNPAID', paid, paymentFailed });

  beforeEach(() => {
    billing = jasmine.createSpyObj('CoachBillingService', ['getInvoicePaymentStatus', 'checkout']);
    stateService = jasmine.createSpyObj('CoachSubscriptionStateService', ['refresh']);
    stateService.refresh.and.returnValue(of(null));
    router = jasmine.createSpyObj('Router', ['navigate']);
    router.navigate.and.returnValue(Promise.resolve(true));
    yomate = jasmine.createSpyObj('YoMateService', ['openChat', 'openPacks']);
  });

  const pack = (paid: boolean, paymentFailed = false) =>
    of({ invoiceId: 90, status: paid ? 'PAID' : 'DRAFT', paid, paymentFailed, credits: 450 });

  it('a pack of Fenko credits paid says « +450 » and opens Fenko, without touching the subscription', fakeAsync(() => {
    billing.getInvoicePaymentStatus.and.returnValues(pack(false), pack(true));
    const c = create('success', '90');

    tick(POLL_INTERVAL_MS);
    expect(c.phase).toBe('paid');
    expect(c.isPack).toBeTrue();
    expect(c.packCredits).toBe(450);
    expect(stateService.refresh).not.toHaveBeenCalled();

    tick(REDIRECT_DELAY_MS);
    expect(router.navigate).toHaveBeenCalledWith(['/coach-dashboard']);
    expect(yomate.openChat).toHaveBeenCalled();
  }));

  it('a pack not paid is bought again from Fenko, not from « Mes factures »', fakeAsync(() => {
    billing.getInvoicePaymentStatus.and.returnValues(pack(false, true));
    const c = create('success', '90');

    tick(0);
    expect(c.phase).toBe('failed');
    c.retry();
    tick(0);
    expect(router.navigate).toHaveBeenCalledWith(['/coach-dashboard']);
    expect(router.navigate).not.toHaveBeenCalledWith(['/billing/pay'], jasmine.anything());
    expect(yomate.openPacks).toHaveBeenCalled();
  }));

  it('shows "verifying" then the success without reloading, refreshes the state and goes to the dashboard', fakeAsync(() => {
    billing.getInvoicePaymentStatus.and.returnValues(status(false), status(false), status(true));
    const c = create('success', '90');

    expect(c.phase).toBe('checking');
    tick(POLL_INTERVAL_MS * 2);
    expect(c.phase).toBe('paid');
    expect(billing.getInvoicePaymentStatus).toHaveBeenCalledTimes(3);
    expect(stateService.refresh).toHaveBeenCalled();

    tick(REDIRECT_DELAY_MS);
    expect(router.navigate).toHaveBeenCalledWith(['/coach-dashboard']);
    // Polling stopped.
    tick(POLL_INTERVAL_MS * 3);
    expect(billing.getInvoicePaymentStatus).toHaveBeenCalledTimes(3);
  }));

  it('a refused payment shows the message and "try again" goes back to the payment screen of the invoice', fakeAsync(() => {
    billing.getInvoicePaymentStatus.and.returnValues(status(false), status(false, true));
    const c = create('success', '90');

    tick(POLL_INTERVAL_MS);
    expect(c.phase).toBe('failed');

    c.retry();
    expect(router.navigate).toHaveBeenCalledWith(['/billing/pay'], { queryParams: { invoiceId: 90 } });
    // The return page never creates an invoice.
    expect(billing.checkout).not.toHaveBeenCalled();
  }));

  it('"try again" without a known invoice goes back to the checkout', () => {
    const c = create('failed', null);
    c.retry();
    expect(router.navigate).toHaveBeenCalledWith(['/subscription/checkout']);
  });

  it('a cancelled invoice (VOID) stops the checks: payment not applied, choose a plan', fakeAsync(() => {
    billing.getInvoicePaymentStatus.and.returnValue(
      of({ invoiceId: 90, status: 'VOID', paid: false, paymentFailed: false, paymentRejected: false, invoiceVoid: true }));
    const c = create('success', '90');

    tick(0);
    expect(c.phase).toBe('notApplied');
    expect(c.notAppliedReason).toBe('void');
    expect(c.notAppliedTextKey).toBe('PAY_INVOICE_NOT_PAYABLE');
    expect(stateService.refresh).toHaveBeenCalled();
    tick(POLL_INTERVAL_MS * 3);
    expect(billing.getInvoicePaymentStatus).toHaveBeenCalledTimes(1);

    c.toCheckout();
    expect(router.navigate).toHaveBeenCalledWith(['/subscription/checkout']);
  }));

  it('an unknown invoice (404) stops the checks', fakeAsync(() => {
    billing.getInvoicePaymentStatus.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    const c = create('success', '90');

    tick(0);
    expect(c.phase).toBe('notApplied');
    expect(c.notAppliedReason).toBe('notFound');
    expect(c.notAppliedTextKey).toBe('PAY_INVOICE_NOT_FOUND');
    tick(POLL_INTERVAL_MS * 3);
    expect(billing.getInvoicePaymentStatus).toHaveBeenCalledTimes(1);
  }));

  it('a payment received but not applied (rejected, to refund) stops the checks', fakeAsync(() => {
    billing.getInvoicePaymentStatus.and.returnValue(
      of({ invoiceId: 90, status: 'UNPAID', paid: false, paymentFailed: false, paymentRejected: true }));
    const c = create('success', '90');

    tick(0);
    expect(c.phase).toBe('notApplied');
    expect(c.notAppliedReason).toBe('rejected');
    // 2026-12-19: the money was taken: « received, it will be refunded », never only « not completed ».
    expect(c.notAppliedTitleKey).toBe('PAYMENT_NOT_APPLIED_TITLE');
    expect(c.notAppliedTextKey).toBe('PAYMENT_NOT_APPLIED_TEXT');
    expect(c.invoiceClosed).toBeFalse();
    tick(POLL_INTERVAL_MS * 3);
    expect(billing.getInvoicePaymentStatus).toHaveBeenCalledTimes(1);

    // The invoice is still open (its amount changed): the coach sees what is due now.
    c.retry();
    expect(router.navigate).toHaveBeenCalledWith(['/billing/pay'], { queryParams: { invoiceId: 90 } });
  }));

  it('a page left open and paid after the invoice was cancelled says the payment will be refunded', fakeAsync(() => {
    billing.getInvoicePaymentStatus.and.returnValue(
      of({ invoiceId: 90, status: 'VOID', paid: false, paymentFailed: false, paymentRejected: true, invoiceVoid: true }));
    const c = create('success', '90');

    tick(0);
    expect(c.phase).toBe('notApplied');
    expect(c.notAppliedReason).toBe('rejected');
    expect(c.notAppliedTitleKey).toBe('PAYMENT_NOT_APPLIED_TITLE');
    expect(c.notAppliedTextKey).toBe('PAYMENT_NOT_APPLIED_TEXT');
    expect(c.invoiceClosed).toBeTrue();
  }));

  it('a page that expired on a cancelled invoice (nothing taken) keeps « not completed »', fakeAsync(() => {
    billing.getInvoicePaymentStatus.and.returnValue(
      of({ invoiceId: 90, status: 'VOID', paid: false, paymentFailed: true, paymentRejected: false, invoiceVoid: true }));
    const c = create('failed', '90');

    tick(0);
    expect(c.notAppliedReason).toBe('void');
    expect(c.notAppliedTitleKey).toBe('PAYMENT_FAILED_TITLE');
    expect(c.notAppliedTextKey).toBe('PAY_INVOICE_NOT_PAYABLE');
  }));

  it('a failed return checks once: a payment that went through anyway is shown as paid', fakeAsync(() => {
    billing.getInvoicePaymentStatus.and.returnValue(status(true));
    const c = create('failed', '90');

    tick(0);
    expect(c.phase).toBe('paid');
    tick(REDIRECT_DELAY_MS);
  }));

  it('a failed return without confirmation shows the failure after one check', fakeAsync(() => {
    billing.getInvoicePaymentStatus.and.returnValue(status(false));
    const c = create('failed', '90');

    tick(0);
    expect(c.phase).toBe('failed');
    expect(billing.getInvoicePaymentStatus).toHaveBeenCalledTimes(1);
  }));

  it('after 2 minutes without answer it says the payment is still being verified', fakeAsync(() => {
    billing.getInvoicePaymentStatus.and.returnValue(throwError(() => new Error('down')));
    const c = create('success', '90');

    tick(POLL_INTERVAL_MS * (POLL_MAX_ATTEMPTS - 1));
    expect(c.phase).toBe('timeout');
    expect(billing.getInvoicePaymentStatus).toHaveBeenCalledTimes(POLL_MAX_ATTEMPTS);
    // The confirmation may have arrived meanwhile: the subscription state is read again.
    expect(stateService.refresh).toHaveBeenCalled();
    tick(POLL_INTERVAL_MS * 2);
    expect(billing.getInvoicePaymentStatus).toHaveBeenCalledTimes(POLL_MAX_ATTEMPTS);
    discardPeriodicTasks();
  }));

  it('a failure without invoice offers to try again', () => {
    expect(create('failed', null).phase).toBe('failed');
    expect(billing.getInvoicePaymentStatus).not.toHaveBeenCalled();
  });
});
