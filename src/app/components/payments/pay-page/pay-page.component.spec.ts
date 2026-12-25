import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';

import { PublicPayment } from 'app/service/client-payments.service';
import { PayPageComponent } from './pay-page.component';
import { BuyPageComponent } from '../buy-page/buy-page.component';

/** 2026-12-19: a payment page left open, then « Pay » after the link changed. */
describe('PayPageComponent: a page left open', () => {
  let payments: jasmine.SpyObj<any>;
  let translate: jasmine.SpyObj<any>;
  let router: jasmine.SpyObj<any>;

  const payment = (status: string): PublicPayment => ({
    coachName: 'Karim B.', offerName: '3 mois', offerDescription: null, amount: '150.00', currency: 'EUR',
    durationDays: 90, status, paidUntil: null, card: true, paypal: true, newClient: false, joinUrl: null,
  } as unknown as PublicPayment);

  function create(): PayPageComponent {
    const route = { snapshot: { paramMap: { get: () => 'tok' }, queryParamMap: { get: () => null } } } as any;
    const component = new PayPageComponent(route, router, payments, translate);
    component.ngOnInit();
    return component;
  }

  beforeEach(() => {
    payments = jasmine.createSpyObj('ClientPaymentsService', ['publicPayment', 'startStripe', 'startPayPal', 'confirm']);
    translate = jasmine.createSpyObj('TranslateService', ['instant']);
    translate.instant.and.callFake((key: string) => key);
    router = jasmine.createSpyObj('Router', ['navigate']);
  });

  it('2026-12-25: a link of a client the coach no longer follows is refused and the page says why', () => {
    const left = { ...payment('CANCELLED'), closedReason: 'CLIENT_LEFT' } as PublicPayment;
    payments.publicPayment.and.returnValues(of(payment('PENDING')), of(left));
    payments.startStripe.and.returnValue(throwError(() => new HttpErrorResponse({ status: 400 })));
    const c = create();

    c.pay('card');

    expect(c.payment?.closedReason).toBe('CLIENT_LEFT');
    expect(c.open).toBeFalse();
    expect(c.error).toBe('');
  });

  it('a link withdrawn meanwhile says it is no longer valid, not « try again »', () => {
    payments.publicPayment.and.returnValues(of(payment('PENDING')), of(payment('CANCELLED')));
    payments.startStripe.and.returnValue(throwError(() => new HttpErrorResponse({ status: 400 })));
    const c = create();

    c.pay('card');

    expect(payments.publicPayment).toHaveBeenCalledTimes(2);
    expect(c.payment?.status).toBe('CANCELLED');
    expect(c.open).toBeFalse();
    expect(c.error).toBe('');
    expect(c.redirecting).toBeFalse();
  });

  it('a link paid in another tab says it is paid', () => {
    payments.publicPayment.and.returnValues(of(payment('PENDING')), of(payment('PAID')));
    payments.startPayPal.and.returnValue(throwError(() => new HttpErrorResponse({ status: 400 })));
    const c = create();

    c.pay('paypal');

    expect(c.payment?.status).toBe('PAID');
    expect(c.error).toBe('');
  });

  it('still open after a refusal: the start error stays', () => {
    payments.publicPayment.and.returnValue(of(payment('PENDING')));
    payments.startStripe.and.returnValue(throwError(() => new HttpErrorResponse({ status: 400 })));
    const c = create();

    c.pay('card');

    expect(c.open).toBeTrue();
    expect(c.error).toBe('PAY_PUBLIC_START_ERROR');
  });

  it('Stripe or PayPal not reached: « try again », the payment is not read again', () => {
    payments.publicPayment.and.returnValue(of(payment('PENDING')));
    payments.startStripe.and.returnValue(throwError(() => new HttpErrorResponse({ status: 502 })));
    const c = create();

    c.pay('card');

    expect(payments.publicPayment).toHaveBeenCalledTimes(1);
    expect(c.error).toBe('PAY_PUBLIC_START_ERROR');
  });
});

describe('BuyPageComponent: a page left open', () => {
  it('an offer no longer sold says so, not « try again »', () => {
    const payments = jasmine.createSpyObj('ClientPaymentsService', ['publicOffer', 'buy']);
    payments.publicOffer.and.returnValue(of({ coachName: 'Karim B.', offerName: '3 mois', offerDescription: null,
      amount: '150.00', currency: 'EUR', durationDays: 90, card: true, paypal: false }));
    payments.buy.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    const translate = jasmine.createSpyObj('TranslateService', ['instant']);
    translate.instant.and.callFake((key: string) => key);
    const route = { snapshot: { paramMap: { get: () => 'buy-tok' } } } as any;
    const c = new BuyPageComponent(route, payments, translate);
    c.ngOnInit();
    c.name = 'Sami';
    c.email = 'sami@mail.test';

    c.buy('CARD');

    expect(c.notFound).toBeTrue();
    expect(c.offer).toBeNull();
    expect(c.error).toBe('');
  });
});
