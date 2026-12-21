import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';

import { AuthService } from '../../../config/auth.service';
import { SubscriptionPlanDto } from '../../../models/subscription-onboarding.model';
import { SubscriptionOnboardingService } from '../../../service/subscription-onboarding.service';
import { CoachInvitesService } from '../../../service/coach-invites.service';
import { PlansLandingPageComponent } from './plans-landing-page.component';
import {
  availableCycles,
  chargeableUsd,
  clientRange,
  defaultCycle,
  initialPriceDisplay,
  sellablePlans,
  trialOf
} from './plans-catalog';

/** A plan as /public/subscription-plans sends it (the 3 plans of integration on 2026-11-26). */
function plan(overrides: Partial<SubscriptionPlanDto>): SubscriptionPlanDto {
  return {
    id: 4,
    planCode: '777777',
    name: 'beginner',
    description: 'desc',
    price: 10,
    pricingModel: 'STAIR_STEP',
    billingCycle: 'MONTHLY',
    freeTrialDays: 15,
    trialMaxClients: 5,
    productId: 8,
    currency: 'TND',
    extraFeePerUnit: 0,
    fromUnits: 0,
    toUnits: 5,
    features: [],
    ...overrides
  };
}

const CATALOG: SubscriptionPlanDto[] = [
  plan({ id: 6, planCode: '6666', name: 'VIP', description: '', price: 25, fromUnits: 16, toUnits: 2147483647 }),
  plan({ id: 4 }),
  plan({ id: 5, planCode: '888888', name: 'advanced', description: '', price: 15, fromUnits: 6, toUnits: 15 }),
  plan({ id: 9, name: 'old', archived: true })
];

describe('plans catalog (rules of yo-coach.app)', () => {
  it('hides archived plans and sorts by client range, then price', () => {
    expect(sellablePlans(CATALOG).map((p) => p.id)).toEqual([4, 5, 6]);
    expect(sellablePlans(null)).toEqual([]);
  });

  it('reads the client range like the site', () => {
    expect(clientRange(plan({ fromUnits: 0, toUnits: 5 }))).toEqual({ kind: 'upTo', max: 5 });
    expect(clientRange(plan({ fromUnits: 1, toUnits: 5 }))).toEqual({ kind: 'upTo', max: 5 });
    expect(clientRange(plan({ fromUnits: 6, toUnits: 15 }))).toEqual({ kind: 'between', min: 6, max: 15 });
    expect(clientRange(plan({ fromUnits: 16, toUnits: 2147483647 }))).toEqual({ kind: 'unlimited' });
    expect(clientRange(plan({ toUnits: null }))).toEqual({ kind: 'none' });
  });

  it('gives the trial with its client limit', () => {
    expect(trialOf(plan({}))).toEqual({ days: 15, maxClients: 5 });
    expect(trialOf(plan({ trialMaxClients: null }))).toEqual({ days: 15, maxClients: null });
    expect(trialOf(plan({ freeTrialDays: 0 }))).toBeNull();
  });

  it('opens on monthly, yearly only when there is no monthly plan', () => {
    expect(defaultCycle(CATALOG)).toBe('MONTHLY');
    expect(defaultCycle([plan({ billingCycle: 'YEARLY' })])).toBe('YEARLY');
    expect(availableCycles(CATALOG)).toEqual({ MONTHLY: true, YEARLY: false });
  });

  it('only counts a dollar price that is really charged', () => {
    expect(chargeableUsd(plan({ usdChargeable: true, prices: { USD: 12 } }))).toBe(12);
    expect(chargeableUsd(plan({ usdChargeable: true, priceUsd: 9 }))).toBe(9);
    expect(chargeableUsd(plan({ usdChargeable: false, prices: { USD: 12 } }))).toBeNull();
  });

  it('shows TND in Tunisia and USD elsewhere, unless the visitor chose', () => {
    expect(initialPriceDisplay(null, 'Africa/Tunis')).toBe('TND');
    expect(initialPriceDisplay(null, null)).toBe('TND');
    expect(initialPriceDisplay(null, 'Europe/Paris')).toBe('USD');
    expect(initialPriceDisplay('TND', 'Europe/Paris')).toBe('TND');
  });
});

describe('PlansLandingPageComponent', () => {
  let fixture: ComponentFixture<PlansLandingPageComponent>;
  let component: PlansLandingPageComponent;
  let onboardingService: jasmine.SpyObj<SubscriptionOnboardingService>;
  let invitesService: jasmine.SpyObj<CoachInvitesService>;

  async function create(): Promise<HTMLElement> {
    fixture = TestBed.createComponent(PlansLandingPageComponent);
    component = fixture.componentInstance;
    component.retryDelayMs = 0;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(async () => {
    localStorage.removeItem('yocoach-price-display');
    onboardingService = jasmine.createSpyObj<SubscriptionOnboardingService>('SubscriptionOnboardingService', ['getPlans']);
    onboardingService.getPlans.and.returnValue(of(CATALOG));
    invitesService = jasmine.createSpyObj<CoachInvitesService>('CoachInvitesService', ['check']);
    invitesService.check.and.returnValue(of({ inviteOnly: false, status: 'UNKNOWN' }));

    await TestBed.configureTestingModule({
      imports: [PlansLandingPageComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: SubscriptionOnboardingService, useValue: onboardingService },
        { provide: CoachInvitesService, useValue: invitesService },
        { provide: AuthService, useValue: jasmine.createSpyObj<AuthService>('AuthService', { login: Promise.resolve() }) }
      ]
    }).compileComponents();
  });

  it('shows the plans of the catalog in the order of the site', async () => {
    const page = await create();
    const names = Array.from(page.querySelectorAll('.plan-name')).map((el) => el.textContent?.trim());

    expect(names).toEqual(['beginner', 'advanced', 'VIP']);
    expect(page.querySelectorAll('.plan-index')[2].textContent?.trim()).toBe('03');
  });

  it('shows the price, client range and trial like the site, without the plan code', async () => {
    const page = await create();
    const [beginner, advanced, vip] = component.cards;

    expect(beginner.price).toBe('10');
    expect(beginner.currency).toBe('TND');
    expect(beginner.tagline).toBe('desc');
    expect(advanced.tagline).toBe('');
    expect(beginner.clients).toEqual({ key: 'PLANS_PAGE_UP_TO', params: { max: 5 } });
    expect(advanced.clients).toEqual({ key: 'PLANS_PAGE_BETWEEN', params: { min: 6, max: 15 } });
    expect(vip.clients).toEqual({ key: 'PLANS_PAGE_UNLIMITED' });
    expect(vip.trial).toEqual({ days: 15, maxClients: 5 });
    expect(beginner.extraFee).toBeNull();
    expect(page.textContent).not.toContain('2147483647');
    expect(page.textContent).not.toContain('777777');
    expect(page.querySelectorAll('.plan-tagline').length).toBe(1);
  });

  it('lights the middle card of 3, as on the site', async () => {
    await create();

    expect(component.cards.map((card) => card.lit)).toEqual([false, true, false]);
  });

  it('sends each card to the sign-up with its plan', async () => {
    const page = await create();
    const links = Array.from(page.querySelectorAll<HTMLAnchorElement>('a.plan-cta')).map((a) => a.getAttribute('href'));

    expect(links).toEqual(['/register?planId=4', '/register?planId=5', '/register?planId=6']);
  });

  it('lists the features of the catalog (Plan features), not the old free texts (2026-12-21)', async () => {
    onboardingService.getPlans.and.returnValue(of([plan({
      features: [{ textFr: 'Ancienne phrase' }],
      featureValues: [
        { code: 'feature.ai_connect', kind: 'QUANTITY', labelFr: 'ChatGPT / Claude', paid: 300, trial: 300 },
        { code: 'feature.website', kind: 'ON_OFF', labelFr: 'Site', paid: null, trial: 0 },
        { code: 'feature.branding', kind: 'ON_OFF', labelFr: 'Branding', paid: 0, trial: 0 },
        { code: 'feature.hidden', kind: 'ON_OFF', labelFr: 'Cachée', paid: null, shownToBuyers: false }
      ]
    })]));
    const page = await create();
    const items = Array.from(page.querySelectorAll<HTMLElement>('.plan-features li'));

    expect(page.textContent).not.toContain('Ancienne phrase');
    expect(items.map((li) => li.dataset['feature'])).toEqual(['feature.ai_connect', 'feature.website', 'feature.branding']);
    expect(items[0].textContent).toContain('PLAN_FEATURE_PER_MONTH');
    expect(items[0].classList).not.toContain('locked');
    expect(items[1].textContent).toContain('PLANS_PAGE_AFTER_TRIAL');
    expect(items[1].classList).toContain('locked');
    expect(items[2].classList).toContain('excluded');
  });

  it('marks yearly as coming soon when no plan is yearly', async () => {
    const page = await create();
    const [monthly, yearly] = Array.from(page.querySelectorAll<HTMLButtonElement>('.pill'));

    expect(monthly.classList).toContain('active');
    expect(yearly.disabled).toBeTrue();
    expect(yearly.textContent).toContain('PLANS_PAGE_COMING_SOON');
  });

  it('shows the TND / USD switch only when a plan has a dollar price', async () => {
    let page = await create();
    expect(page.querySelector('.display-switch')).toBeNull();

    onboardingService.getPlans.and.returnValue(of([plan({ usdChargeable: true, prices: { USD: 4 } })]));
    component.loadPlans();
    fixture.detectChanges();
    page = fixture.nativeElement;
    expect(page.querySelector('.display-switch')).not.toBeNull();

    component.chooseDisplay('USD');
    fixture.detectChanges();
    expect(page.querySelector('.price-amount')?.textContent?.trim()).toBe('4 $');
    expect(localStorage.getItem('yocoach-price-display')).toBe('USD');
    localStorage.removeItem('yocoach-price-display');
  });

  it('tries 3 times, then offers to try again', async () => {
    onboardingService.getPlans.and.returnValue(throwError(() => new Error('down')));
    const page = await create();

    expect(component.loadError).toBeTrue();
    expect(page.querySelector('.plans-retry')).not.toBeNull();
    expect(page.querySelector('.plans-grid')).toBeNull();
  });

  it('sends to the closed door while YoCoach is on invitation (2026-12-13)', async () => {
    invitesService.check.and.returnValue(of({ inviteOnly: true, status: 'UNKNOWN' }));
    const router = TestBed.inject(Router);
    const navigate = spyOn(router, 'navigate').and.resolveTo(true);
    const page = await create();

    expect(navigate).toHaveBeenCalledWith(['/invitation'], { replaceUrl: true });
    expect(page.querySelector('.plans-grid')).toBeNull();
  });

  it('shows the plans when the door cannot be checked (the server still asks for a code)', async () => {
    invitesService.check.and.returnValue(throwError(() => new Error('down')));
    const page = await create();

    expect(page.querySelectorAll('.plan').length).toBe(3);
  });
});
