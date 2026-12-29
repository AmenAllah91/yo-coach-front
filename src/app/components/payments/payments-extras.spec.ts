import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';

import { ClientPayment, PublicOffer, PublicPayment } from 'app/service/client-payments.service';
import { PayPageComponent } from './pay-page/pay-page.component';
import { BuyPageComponent } from './buy-page/buy-page.component';
import { RefundFormComponent, refundableMinor } from './refund-form.component';
import { brandAccent, promoErrorKey } from './payment-brand.component';

/** 2026-12-28: automatic renewal, promo codes, the coach's brand on the payment pages, refunds. */
describe('Payment pages 2026-12-28', () => {
  let translate: jasmine.SpyObj<any>;

  beforeEach(() => {
    translate = jasmine.createSpyObj('TranslateService', ['instant']);
    translate.instant.and.callFake((key: string) => key);
  });

  describe('the coach\'s brand', () => {
    it('keeps only a real color (#RRGGBB) for the accents', () => {
      expect(brandAccent({ name: 'Karim', logo: null, color: '#18ABE9' })).toBe('#18ABE9');
      expect(brandAccent({ name: 'Karim', logo: null, color: 'red;background:url(x)' })).toBeNull();
      expect(brandAccent(null)).toBeNull();
    });

    it('turns a refused code into its sentence, anything else into the general one', () => {
      expect(promoErrorKey(new HttpErrorResponse({ status: 400, error: { error: 'PROMO_ENDED' } }))).toBe('PAY_PROMO_ERR_PROMO_ENDED');
      expect(promoErrorKey(new HttpErrorResponse({ status: 429 }))).toBe('PAY_PUBLIC_TOO_MANY');
      expect(promoErrorKey(new HttpErrorResponse({ status: 400, error: { error: 'SOMETHING' } }))).toBe('PAY_PROMO_ERR_GENERIC');
    });
  });

  describe('PayPageComponent', () => {
    let payments: jasmine.SpyObj<any>;
    const payment = (extra: Partial<PublicPayment> = {}): PublicPayment => ({
      coachName: 'Karim B.', offerName: '3 mois', offerDescription: null, amount: '150.00', currency: 'EUR',
      durationDays: 90, status: 'PENDING', paidUntil: null, card: true, paypal: true, newClient: false, joinUrl: null,
      ...extra,
    } as unknown as PublicPayment);

    function create(): PayPageComponent {
      const route = { snapshot: { paramMap: { get: () => 'tok' }, queryParamMap: { get: () => null } } } as any;
      const c = new PayPageComponent(route, jasmine.createSpyObj('Router', ['navigate']), payments, translate);
      c.ngOnInit();
      return c;
    }

    beforeEach(() => {
      payments = jasmine.createSpyObj('ClientPaymentsService', ['publicPayment', 'startStripe', 'startPayPal', 'confirm', 'applyPromo']);
      // A refusal keeps the test on this page (a success would leave it for Stripe).
      payments.startStripe.and.returnValue(throwError(() => new HttpErrorResponse({ status: 502 })));
    });

    it('sends the client\'s choice of automatic renewal only when the offer has it', () => {
      payments.publicPayment.and.returnValue(of(payment({ autoRenew: true } as any)));
      const c = create();
      c.autoRenewChosen = false;
      c.pay('card');
      expect(payments.startStripe).toHaveBeenCalledWith('tok', false);

      payments.publicPayment.and.returnValue(of(payment()));
      const plain = create();
      plain.pay('card');
      expect(payments.startStripe.calls.mostRecent().args).toEqual(['tok', null]);
    });

    it('applies a promo code: the page shows the new price; a refused code says why', () => {
      payments.publicPayment.and.returnValue(of(payment()));
      payments.applyPromo.and.returnValue(of(payment({ amount: '120.00',
        promotion: { name: 'Rentrée', amountBefore: '150.00', endsOn: null, code: 'RENTREE' } } as any)));
      const c = create();
      c.promoCode = ' RENTREE ';
      c.applyPromo();
      expect(payments.applyPromo).toHaveBeenCalledWith('tok', 'RENTREE');
      expect(c.payment?.amount).toBe('120.00');
      expect(c.promoError).toBe('');

      payments.applyPromo.and.returnValue(throwError(() => new HttpErrorResponse({ status: 400, error: { error: 'PROMO_USED_UP' } })));
      c.promoCode = 'OLD';
      c.applyPromo();
      expect(c.promoError).toBe('PAY_PROMO_ERR_PROMO_USED_UP');
    });

    it('puts the coach\'s name and color on the page, not « YoCoach »', () => {
      payments.publicPayment.and.returnValue(of(payment({ brand: { name: 'Karim Fit', logo: null, color: '#ff6600' } } as any)));
      const c = create();
      expect(c.accent).toBe('#ff6600');
      expect(c.coach).toBe('Karim Fit');
    });
  });

  describe('BuyPageComponent', () => {
    let payments: jasmine.SpyObj<any>;
    const offer: PublicOffer = {
      coachName: 'Karim B.', offerName: '3 mois', offerDescription: null, amount: '150.00', currency: 'EUR',
      durationDays: 90, card: true, paypal: true, autoRenew: true, promoCodes: true,
    } as unknown as PublicOffer;

    function create(): BuyPageComponent {
      const route = { snapshot: { paramMap: { get: () => 'buy-tok' } } } as any;
      const c = new BuyPageComponent(route, payments, translate);
      c.ngOnInit();
      c.name = 'Sami';
      c.email = 'sami@mail.test';
      return c;
    }

    beforeEach(() => {
      payments = jasmine.createSpyObj('ClientPaymentsService', ['publicOffer', 'buy', 'previewPromo']);
      payments.publicOffer.and.returnValue(of(offer));
      payments.buy.and.returnValue(throwError(() => new HttpErrorResponse({ status: 502 })));
    });

    it('buys with the code accepted and the automatic renewal chosen (card only)', () => {
      payments.previewPromo.and.returnValue(of({ amount: '120.00', currency: 'EUR',
        promotion: { name: 'Rentrée', amountBefore: '150.00', endsOn: '2027-01-15', code: 'RENTREE' } }));
      const c = create();
      c.promoCode = 'RENTREE';
      c.applyPromo();
      expect(c.price).toBe('120.00');
      expect(c.priceBefore).toBe('150.00');
      expect(c.promotionName).toBe('Rentrée');

      c.buy('CARD');
      expect(payments.buy).toHaveBeenCalledWith('buy-tok', 'Sami', 'sami@mail.test', 'CARD', 'RENTREE', true);

      c.buy('PAYPAL');
      expect(payments.buy.calls.mostRecent().args).toEqual(['buy-tok', 'Sami', 'sami@mail.test', 'PAYPAL', 'RENTREE', null]);
    });

    it('a code that ended meanwhile is said under the field and the old price comes back', () => {
      payments.previewPromo.and.returnValue(of({ amount: '120.00', currency: 'EUR',
        promotion: { name: 'Rentrée', amountBefore: '150.00', endsOn: null, code: 'RENTREE' } }));
      payments.buy.and.returnValue(throwError(() => new HttpErrorResponse({ status: 400, error: { error: 'PROMO_ENDED' } })));
      const c = create();
      c.promoCode = 'RENTREE';
      c.applyPromo();

      c.buy('CARD');

      expect(c.applied).toBeNull();
      expect(c.price).toBe('150.00');
      expect(c.promoError).toBe('PAY_PROMO_ERR_PROMO_ENDED');
      expect(c.notFound).toBeFalse();
    });
  });

  describe('RefundFormComponent', () => {
    let payments: jasmine.SpyObj<any>;
    const paid = { id: 'p1', status: 'PAID', amountMinor: 15000, refundedMinor: 5000, currency: 'EUR',
      method: 'STRIPE' } as unknown as ClientPayment;

    function create(payment: ClientPayment = paid): RefundFormComponent {
      const c = new RefundFormComponent(payments, translate);
      c.payment = payment;
      c.ngOnChanges();
      return c;
    }

    beforeEach(() => {
      payments = jasmine.createSpyObj('ClientPaymentsService', ['refund']);
      payments.refund.and.returnValue(of({}));
    });

    it('knows what is left to give back', () => {
      expect(refundableMinor(paid)).toBe(10000);
      expect(refundableMinor({ ...paid, test: true } as ClientPayment)).toBe(0);
      expect(refundableMinor({ ...paid, status: 'PENDING' } as ClientPayment)).toBe(0);
    });

    it('everything left: sent as a full refund, the paid days stop', () => {
      const c = create();
      const done = jasmine.createSpy('done');
      c.done.subscribe(done);
      expect(c.amount).toBe(100);

      c.send();

      expect(payments.refund).toHaveBeenCalledWith('p1', { amount: null, viaProvider: true, endPeriod: true });
      expect(done).toHaveBeenCalledWith('PAY_REFUND_DONE');
    });

    it('a part, only noted, the client keeps the paid days', () => {
      const c = create();
      c.amount = 30;
      c.via = 'noted';
      c.endPeriod = false;

      c.send();

      expect(payments.refund).toHaveBeenCalledWith('p1', { amount: 30, viaProvider: false, endPeriod: false });
    });

    it('more than what is left cannot be sent; a missing Stripe right is explained', () => {
      const c = create();
      c.amount = 120;
      expect(c.valid).toBeFalse();
      c.send();
      expect(payments.refund).not.toHaveBeenCalled();

      payments.refund.and.returnValue(throwError(() => new HttpErrorResponse({ status: 400, error: { error: 'STRIPE_REFUND_RIGHT' } })));
      c.amount = 20;
      c.send();
      expect(c.error).toBe('PAY_REFUND_ERR_RIGHT');
    });

    it('Stripe not reached (502 from the server) gives the « try again » sentence', () => {
      payments.refund.and.returnValue(throwError(() => new HttpErrorResponse({ status: 502,
        error: { status: 502, error: 'Bad Gateway', message: 'REFUND_FAILED' } })));
      const c = create();
      c.send();
      expect(c.error).toBe('PAY_REFUND_ERR_FAILED');
    });
  });
});
