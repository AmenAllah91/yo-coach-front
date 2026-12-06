import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { of, throwError } from 'rxjs';
import { ClientPaymentsService, PaymentAccount } from 'app/service/client-payments.service';
import { CoachPaymentsComponent } from './coach-payments.component';

/** Clients pay their coach (2026-11-30): the coach links their own Stripe or PayPal from this page. */
describe('CoachPaymentsComponent', () => {
  const notLinked: PaymentAccount = {
    stripeConnected: false, stripeKeyHint: null, stripeTestMode: false,
    paypalConnected: false, paypalClientIdHint: null, paypalSandbox: false,
    currencies: ['EUR', 'USD', 'AED'], paypalCurrencies: ['EUR', 'USD'],
  };
  let service: jasmine.SpyObj<ClientPaymentsService>;
  let fixture: ComponentFixture<CoachPaymentsComponent>;

  function text(): string {
    return (fixture.nativeElement as HTMLElement).textContent || '';
  }

  beforeEach(async () => {
    service = jasmine.createSpyObj<ClientPaymentsService>('ClientPaymentsService',
      ['account', 'offers', 'list', 'summary', 'exportCsv', 'linkStripe', 'unlinkStripe', 'linkPayPal', 'unlinkPayPal']);
    service.account.and.returnValue(of(notLinked));
    service.offers.and.returnValue(of([{ id: 'o1', name: '3 mois', description: null, amountMinor: 15000, amount: '150.00',
      currency: 'EUR', durationDays: 90, buyUrl: 'https://app.test/buy/tok' }]));
    service.summary.and.returnValue(of({ receivedThisMonth: [{ currency: 'EUR', amountMinor: 45000, amount: '450.00' }],
      pendingCount: 2, pending: [], ended: [] }));
    service.list.and.returnValue(of({ content: [], totalElements: 0, totalPages: 0, number: 0 }));
    await TestBed.configureTestingModule({
      imports: [CoachPaymentsComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [provideRouter([]), { provide: ClientPaymentsService, useValue: service }],
    }).compileComponents();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('fr', {
      PAY_LINKED_WITH: 'Relié (clé {{hint}})',
      PAY_ERR_STRIPE_SECRET_KEY_REFUSED: 'Clé secrète refusée',
      PAY_ERROR: 'Erreur',
      PAY_STRIPE_LINKED: 'Stripe relié',
    });
    translate.use('fr');
    fixture = TestBed.createComponent(CoachPaymentsComponent);
    fixture.detectChanges();
  });

  it('asks for the coach own keys, with a guide, when nothing is linked', () => {
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('input[name="stripeKey"]')).withContext('Stripe key field').not.toBeNull();
    expect(page.querySelector('input[name="paypalClientId"]')).withContext('PayPal Client ID field').not.toBeNull();
    expect(page.querySelector('input[name="paypalSecret"]')?.getAttribute('type')).toBe('password');
    expect(page.querySelectorAll('details.pay-guide').length).toBe(2);
  });

  it('shows the month at a glance, the export and each offer buying link', () => {
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelectorAll('.pay-glance__item').length).toBe(3);
    expect(text()).toMatch(/450/);
    expect(page.querySelector('[title="PAY_COPY_BUY_LINK"]')).withContext('buying link button').not.toBeNull();
    expect(text()).toContain('PAY_EXPORT');
  });

  it('links the Stripe key, then shows only its last characters', () => {
    service.linkStripe.and.returnValue(of({ ...notLinked, stripeConnected: true, stripeKeyHint: '…WXYZ', stripeTestMode: true }));
    fixture.componentInstance.stripeKey = '  rk_live_51AbCdEfGhWXYZ ';
    fixture.componentInstance.linkStripe();
    fixture.detectChanges();

    expect(service.linkStripe).toHaveBeenCalledWith('rk_live_51AbCdEfGhWXYZ');
    expect(fixture.componentInstance.stripeKey).toBe('');
    expect(text()).toContain('Relié (clé …WXYZ)');
    expect(text()).not.toContain('rk_live_');
    expect((fixture.nativeElement as HTMLElement).querySelector('input[name="stripeKey"]')).toBeNull();
  });

  it('explains why Stripe refused a key', () => {
    service.linkStripe.and.returnValue(throwError(() => ({ status: 400, error: { error: 'STRIPE_SECRET_KEY_REFUSED' } })));
    fixture.componentInstance.stripeKey = 'sk_live_123';
    fixture.componentInstance.linkStripe();
    fixture.detectChanges();

    expect(text()).toContain('Clé secrète refusée');
  });

  it('links PayPal with both codes and shows the general error for an unknown problem', () => {
    service.linkPayPal.and.returnValue(throwError(() => ({ status: 502, error: 'SOMETHING_NEW' })));
    fixture.componentInstance.paypalClientId = 'AbCdEfGhIjKlMnOpQrStUv';
    fixture.componentInstance.paypalSecret = 'EfGhIjKlMnOpQrStUvWxYz';
    fixture.componentInstance.linkPayPal();
    fixture.detectChanges();

    expect(service.linkPayPal).toHaveBeenCalledWith('AbCdEfGhIjKlMnOpQrStUv', 'EfGhIjKlMnOpQrStUvWxYz');
    expect(text()).toContain('Erreur');
  });
});
