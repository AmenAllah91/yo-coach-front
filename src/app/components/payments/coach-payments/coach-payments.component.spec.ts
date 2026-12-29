import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { of, throwError } from 'rxjs';
import { ClientPaymentsService, PaymentAccount } from 'app/service/client-payments.service';
import { CoachPaymentsComponent } from './coach-payments.component';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';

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

  /** Ctrl+V of `value` in the box named `name`. */
  function paste(name: string, value: string): void {
    const data = new DataTransfer();
    data.setData('text', value);
    const input = (fixture.nativeElement as HTMLElement).querySelector(`input[name="${name}"]`) as HTMLInputElement;
    input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    fixture.detectChanges();
  }

  beforeEach(async () => {
    service = jasmine.createSpyObj<ClientPaymentsService>('ClientPaymentsService',
      ['account', 'offers', 'buyStatus', 'list', 'summary', 'exportCsv', 'linkStripe', 'unlinkStripe', 'linkPayPal', 'unlinkPayPal',
        'promotions', 'createPromotion', 'updatePromotion', 'archivePromotion', 'offerChoices', 'createOffer', 'updateOffer',
        'checkStripeRights', 'refund']);
    service.account.and.returnValue(of(notLinked));
    service.promotions.and.returnValue(of([]));
    service.offerChoices.and.returnValue(of({ workouts: [{ id: 'w1', name: 'Full Body' }], nutrition: [],
      questionnaires: [{ id: 'f1', name: 'Bilan de départ' }] }));
    service.buyStatus.and.returnValue(of({ open: true, reason: null }));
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
      PAY_KEY_ENDING: 'Clé',
      PAY_STATUS_LINKED: 'Relié',
      PAY_ERR_STRIPE_SECRET_KEY_REFUSED: 'Clé secrète refusée',
      PAY_ERROR: 'Erreur',
      PAY_STRIPE_LINKED: 'Stripe relié',
      PAY_PASTE_BLOCKED: 'Collez avec Ctrl+V',
    });
    translate.use('fr');
    fixture = TestBed.createComponent(CoachPaymentsComponent);
    fixture.detectChanges();
  });

  it('asks for the coach own keys, in 3 steps each, when nothing is linked', () => {
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('input[name="stripeKey"]')).withContext('Stripe key field').not.toBeNull();
    expect(page.querySelector('input[name="paypalClientId"]')).withContext('PayPal Client ID field').not.toBeNull();
    expect(page.querySelector('input[name="paypalSecret"]')?.getAttribute('type')).toBe('password');
    expect(page.querySelectorAll('.pay-steps--stripe > li').length).toBe(3);
    expect(page.querySelectorAll('.pay-steps--paypal > li').length).toBe(3);
    expect(text()).toContain('PAY_MONEY_DIRECT');
    expect(text()).toContain('PAY_STRIPE_SAFE');
    expect(text()).toContain('PAY_PAYPAL_CLIENT_ID_HINT');
    expect(text()).toContain('PAY_PAYPAL_SECRET_HINT');
  });

  it('opens Stripe and PayPal in a new tab from step 1', () => {
    const page = fixture.nativeElement as HTMLElement;
    const stripe = page.querySelector('.pay-steps--stripe > li:first-child a') as HTMLAnchorElement;
    const paypal = page.querySelector('.pay-steps--paypal > li:first-child a') as HTMLAnchorElement;
    expect(stripe.href).toBe('https://dashboard.stripe.com/apikeys');
    expect(paypal.href).toBe('https://developer.paypal.com/dashboard/applications/live');
    for (const link of [stripe, paypal]) {
      expect(link.target).toBe('_blank');
      expect(link.rel).toContain('noopener');
    }
  });

  it('checks a pasted restricted key at once', () => {
    service.linkStripe.and.returnValue(of({ ...notLinked, stripeConnected: true, stripeKeyHint: '…WXYZ' }));
    paste('stripeKey', ' rk' + '_live_51AbCdEfGhIjKlMnWXYZ\n');

    expect(service.linkStripe).toHaveBeenCalledWith('rk' + '_live_51AbCdEfGhIjKlMnWXYZ');
    // 2026-12-19: « Relié » next to the title, only the end of the key below.
    expect(text()).toContain('Relié');
    expect(text()).toContain('Clé …WXYZ');
  });

  it('does not send a pasted secret key and says why at once', () => {
    paste('stripeKey', 'sk' + '_live_51AbCdEfGhIjKlMn');

    expect(service.linkStripe).not.toHaveBeenCalled();
    expect(text()).toContain('Clé secrète refusée');
  });

  it('checks PayPal at once when the second code is pasted', () => {
    service.linkPayPal.and.returnValue(of({ ...notLinked, paypalConnected: true, paypalClientIdHint: '…7M6R' }));
    paste('paypalClientId', 'FakeClientId_0000aaaa1111bbbb2222cccc3333dddd4444eeee5555ffff-66667777');
    expect(service.linkPayPal).not.toHaveBeenCalled();

    paste('paypalSecret', 'FakeSecret_9999zzzz8888yyyy7777xxxx6666wwww5555vvvv-4444');
    expect(service.linkPayPal).toHaveBeenCalledWith(
      'FakeClientId_0000aaaa1111bbbb2222cccc3333dddd4444eeee5555ffff-66667777',
      'FakeSecret_9999zzzz8888yyyy7777xxxx6666wwww5555vvvv-4444');
  });

  it('says how to paste by hand when the browser refuses the « Coller » button', async () => {
    if (!navigator.clipboard) {
      pending('no clipboard in this browser');
      return;
    }
    spyOn(navigator.clipboard, 'readText').and.returnValue(Promise.reject(new Error('NotAllowedError')));
    await fixture.componentInstance.pasteStripe();
    fixture.detectChanges();

    expect(service.linkStripe).not.toHaveBeenCalled();
    expect(text()).toContain('Collez avec Ctrl+V');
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
    fixture.componentInstance.stripeKey = '  rk' + '_live_51AbCdEfGhWXYZ ';
    fixture.componentInstance.linkStripe();
    fixture.detectChanges();

    expect(service.linkStripe).toHaveBeenCalledWith('rk' + '_live_51AbCdEfGhWXYZ');
    expect(fixture.componentInstance.stripeKey).toBe('');
    // 2026-12-19: « Relié » next to the title, only the end of the key below.
    expect(text()).toContain('Relié');
    expect(text()).toContain('Clé …WXYZ');
    expect(text()).not.toContain('rk' + '_live_');
    expect((fixture.nativeElement as HTMLElement).querySelector('input[name="stripeKey"]')).toBeNull();
  });

  it('explains why Stripe refused a key', () => {
    service.linkStripe.and.returnValue(throwError(() => ({ status: 400, error: { error: 'STRIPE_SECRET_KEY_REFUSED' } })));
    fixture.componentInstance.stripeKey = 'sk' + '_live_123';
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

  // ── 2026-12-28: automatic renewal, what an offer gives, promotions, refunds ──

  it('says which right the Stripe key misses, and asks Stripe again on « Vérifier à nouveau »', () => {
    const linked = { ...notLinked, stripeConnected: true, stripeKeyHint: '…WXYZ', stripeCanCharge: false, stripeCanRefund: true };
    service.account.and.returnValue(of(linked));
    service.checkStripeRights.and.returnValue(of({ ...linked, stripeCanCharge: true }));
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();

    const rights = (fixture.nativeElement as HTMLElement).querySelector('.pay-rights') as HTMLElement;
    expect(rights).withContext('missing rights box').not.toBeNull();
    expect(rights.textContent).toContain('PaymentIntents');
    expect(rights.textContent).not.toContain('Refunds');

    fixture.componentInstance.checkRights();
    fixture.detectChanges();
    expect(service.checkStripeRights).toHaveBeenCalledTimes(1);
    expect((fixture.nativeElement as HTMLElement).querySelector('.pay-rights')).toBeNull();
    expect(text()).toContain('PAY_RIGHTS_OK');
  });

  it('saves an offer with the automatic renewal and what it gives after the purchase', () => {
    service.createOffer.and.returnValue(of({ id: 'o2', name: 'Pack', description: null, amountMinor: 9000, amount: '90.00',
      currency: 'EUR', durationDays: 30, buyUrl: null, autoRenew: true, workoutProgramId: 'w1', workoutProgramName: 'Full Body' }));
    const c = fixture.componentInstance;
    c.newOffer();
    expect(service.offerChoices).toHaveBeenCalledTimes(1);
    c.offerForm!.name = 'Pack';
    c.offerForm!.amount = 90;
    c.offerForm!.autoRenew = true;
    c.offerForm!.workoutProgramId = 'w1';
    c.saveOffer();
    fixture.detectChanges();

    expect(service.createOffer).toHaveBeenCalledWith(jasmine.objectContaining({ autoRenew: true, workoutProgramId: 'w1',
      nutritionProgramId: '', questionnaireId: '' }));
    expect(text()).toContain('PAY_OFFER_AUTO_TAG');
    expect(c.offerGives(c.offers[1])).toBe('Full Body');
  });

  it('makes a promotion with a code in capitals, or for everyone without a code', () => {
    service.createPromotion.and.callFake((body) => of({ id: 'p1', name: body.name, code: body.code, percentOff: body.percentOff,
      amountOffMinor: null, amountOff: null, currency: null, offerIds: [], startsOn: null, endsOn: null, maxUses: null,
      usedCount: 0, onRenewals: false, state: 'ACTIVE' }));
    const c = fixture.componentInstance;
    c.newPromotion();
    c.promotionForm!.name = 'Rentrée';
    c.promotionForm!.code = 'rentree 20';
    c.cleanPromotionCode();
    c.savePromotion();
    fixture.detectChanges();

    expect(service.createPromotion).toHaveBeenCalledWith(jasmine.objectContaining({ name: 'Rentrée', code: 'RENTREE20',
      percentOff: 20, amountOff: null, currency: null }));
    expect(text()).toContain('RENTREE20');
    expect(text()).toContain('−20 %');

    c.newPromotion();
    c.promotionForm!.name = 'Black Friday';
    c.promotionForm!.withCode = false;
    c.promotionForm!.kind = 'amount';
    c.promotionForm!.amountOff = 30;
    c.savePromotion();
    expect(service.createPromotion.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({ code: null,
      percentOff: null, amountOff: 30, currency: 'EUR' }));
  });

  it('says why a promotion was not saved (a code already used)', () => {
    service.createPromotion.and.returnValue(throwError(() => ({ status: 400, error: { error: 'PROMO_CODE_TAKEN' } })));
    TestBed.inject(TranslateService).setTranslation('fr', { PAY_PROMO_SAVE_PROMO_CODE_TAKEN: 'Code déjà pris' }, true);
    const c = fixture.componentInstance;
    c.newPromotion();
    c.promotionForm!.name = 'Rentrée';
    c.promotionForm!.code = 'RENTREE';
    c.savePromotion();

    expect(c.promotionError).toBe('Code déjà pris');
    expect(c.promotionForm).not.toBeNull();
  });

  it('offers « Rembourser » on a paid payment only, never on a test or one fully refunded', () => {
    const paid = { id: 'p1', clientId: 'c1', clientName: 'Sami', offerName: '3 mois', amountMinor: 15000, amount: '150.00',
      currency: 'EUR', status: 'PAID', method: 'STRIPE', renewal: false } as any;
    const c = fixture.componentInstance;
    expect(c.canRefund(paid)).toBeTrue();
    expect(c.canRefund({ ...paid, test: true })).toBeFalse();
    expect(c.canRefund({ ...paid, refundedMinor: 15000 })).toBeFalse();
    expect(c.canRefund({ ...paid, status: 'PENDING' })).toBeFalse();
  });

  it('removes Stripe only after « Retirer » in the app\'s window (2026-12-09), never the browser\'s', async () => {
    const dialog = TestBed.inject(ConfirmDialogService);
    const browserWindow = spyOn(window, 'confirm');
    service.unlinkStripe.and.returnValue(of(notLinked));
    const ask = spyOn(dialog, 'ask').and.resolveTo(false);

    await fixture.componentInstance.unlinkStripe();
    expect(ask).toHaveBeenCalledWith(jasmine.objectContaining({ title: 'CONFIRM_ACTION.UNLINK_STRIPE_TITLE', confirm: 'PAY_UNLINK' }));
    expect(service.unlinkStripe).not.toHaveBeenCalled();

    ask.and.resolveTo(true);
    await fixture.componentInstance.unlinkStripe();
    expect(service.unlinkStripe).toHaveBeenCalledTimes(1);
    expect(browserWindow).not.toHaveBeenCalled();
  });
});
