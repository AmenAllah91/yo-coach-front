import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatIcon } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { of, retry, timeout, timer } from 'rxjs';

import { AuthService } from '../../../config/auth.service';
import { CoachInvitesService } from '../../../service/coach-invites.service';
import { SalesBillingCycle, SubscriptionPlanDto, planFeatureText } from '../../../models/subscription-onboarding.model';
import { intlLocale } from '@shared/i18n/app-lang';
import { LanguageService } from '../../../service/language.service';
import { SubscriptionOnboardingService } from '../../../service/subscription-onboarding.service';
import {
  ClientRange,
  PRICE_DISPLAY_KEY,
  PriceDisplay,
  availableCycles,
  chargeableUsd,
  clientRange,
  defaultCycle,
  initialPriceDisplay,
  plansOfCycle,
  sellablePlans,
  trialOf
} from './plans-catalog';

/** The public site: the logo goes back to it. */
const SITE_URL = 'https://yo-coach.app';

/** A plan as its card shows it; texts with a translation are translated in the template. */
export interface PlanCardView {
  id: number;
  name: string;
  tagline: string;
  price: string;
  currency: string;
  periodKey: string;
  /** Dollar price, formatted; null when the plan has none. */
  usd: string | null;
  /** true when the dollar price is really charged (else it is only indicative, with "≈"). */
  usdReal: boolean;
  clients: { key: string; params?: Record<string, number> } | null;
  extraFee: string | null;
  features: { text: string; locked: boolean }[];
  trial: { days: number; maxClients: number | null } | null;
  /** The middle card is lit when there are 3 plans, as on the site. */
  lit: boolean;
}

/**
 * The plans page (/plans-landing), where /register sends a coach who has no plan yet.
 * Same plans, same rules and same look as the pricing of yo-coach.app (2026-11-26): see plans-catalog.ts.
 */
@Component({
  selector: 'app-plans-landing-page',
  standalone: true,
  imports: [CommonModule, MatIcon, RouterLink, TranslateModule],
  templateUrl: './plans-landing-page.component.html',
  styleUrl: './plans-landing-page.component.scss'
})
export class PlansLandingPageComponent implements OnInit {
  private readonly onboardingService = inject(SubscriptionOnboardingService);
  private readonly authService = inject(AuthService);
  private readonly languageService = inject(LanguageService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly invites = inject(CoachInvitesService);
  private readonly router = inject(Router);

  readonly siteUrl = SITE_URL;
  readonly languages = this.languageService.languages;
  readonly periods: SalesBillingCycle[] = ['MONTHLY', 'YEARLY'];
  readonly displays: PriceDisplay[] = ['TND', 'USD'];

  /** Wait before trying the plans again (the site tries 3 times); 0 in the tests. */
  retryDelayMs = 1000;

  lang = this.languageService.getCurrentLanguage();
  catalogPlans: SubscriptionPlanDto[] = [];
  cards: PlanCardView[] = [];
  isLoading = true;
  loadError = false;
  display: PriceDisplay = 'TND';
  cycles: Record<SalesBillingCycle, boolean> = { MONTHLY: false, YEARLY: false };
  cycle: SalesBillingCycle = 'MONTHLY';
  /** Until the server says whether YoCoach is on invitation: the plans stay hidden, the door may come instead. */
  checkingDoor = true;

  ngOnInit(): void {
    this.display = initialPriceDisplay(this.savedDisplay(), this.visitorTimeZone());
    this.translate.onLangChange.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((event) => {
      // The new language comes with the event: it is saved only after (LanguageService.setLanguage).
      this.lang = event?.lang ?? this.languageService.getCurrentLanguage();
      this.refreshCards();
    });
    this.checkDoor();
    this.loadPlans();
  }

  /** Loading: the plans, or the answer « on invitation or not ». */
  get busy(): boolean {
    return this.isLoading || this.checkingDoor;
  }

  /** On invitation (switch « signup.open » off): the closed door instead of the plans (2026-12-13). */
  private checkDoor(): void {
    this.invites.check(null, true).pipe(timeout(8000), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (answer) => {
        if (answer?.inviteOnly) {
          void this.router.navigate(['/invitation'], { replaceUrl: true });
          return;
        }
        this.checkingDoor = false;
      },
      // Unknown: the plans show; the server still refuses a sign-up without a code.
      error: () => (this.checkingDoor = false)
    });
  }

  get hasPlans(): boolean {
    return this.catalogPlans.length > 0;
  }

  /** The TND / USD switch only shows when a plan has a dollar price. */
  get hasUsd(): boolean {
    return this.catalogPlans.some((plan) => (plan.indicativeUsd ?? 0) > 0 || chargeableUsd(plan) != null);
  }

  get showUsd(): boolean {
    return this.display === 'USD' && this.hasUsd;
  }

  get allUsdReal(): boolean {
    return this.cards.length > 0 && this.cards.every((card) => card.usdReal);
  }

  loadPlans(): void {
    this.isLoading = true;
    this.loadError = false;
    this.onboardingService.getPlans(true).pipe(
      timeout(15000),
      retry({ count: 2, delay: () => (this.retryDelayMs > 0 ? timer(this.retryDelayMs) : of(0)) }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: (plans) => {
        this.catalogPlans = sellablePlans(plans);
        this.cycles = availableCycles(this.catalogPlans);
        this.cycle = defaultCycle(this.catalogPlans);
        this.refreshCards();
        this.isLoading = false;
      },
      error: () => {
        this.catalogPlans = [];
        this.cards = [];
        this.loadError = true;
        this.isLoading = false;
      }
    });
  }

  chooseCycle(cycle: SalesBillingCycle): void {
    if (!this.cycles[cycle]) return;
    this.cycle = cycle;
    this.refreshCards();
  }

  chooseDisplay(display: PriceDisplay): void {
    this.display = display;
    try {
      localStorage.setItem(PRICE_DISPLAY_KEY, display);
    } catch {
      // Private browsing: the choice is only kept for this visit.
    }
  }

  setLanguage(lang: string): void {
    this.languageService.setLanguage(lang);
  }

  signIn(): void {
    void this.authService.login(new URL('/', window.location.origin).toString()).catch((error) => {
      console.error('Unable to start authentication:', error);
    });
  }

  /** The light of the card follows the pointer, as on the site. */
  spotlight(event: PointerEvent): void {
    const card = event.currentTarget as HTMLElement | null;
    if (!card) return;
    const box = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${event.clientX - box.left}px`);
    card.style.setProperty('--my', `${event.clientY - box.top}px`);
  }

  trackPlan(_index: number, card: PlanCardView): number {
    return card.id;
  }

  private refreshCards(): void {
    // Arabic keeps the digits 0-9, as everywhere in the app (app-lang.ts).
    const locale = intlLocale(this.lang, 'en-TN', 'fr-TN');
    const format = (value: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);
    const plans = plansOfCycle(this.catalogPlans, this.cycle);
    this.cards = plans.map((plan, index) => {
      const currency = plan.currency || '';
      const usd = chargeableUsd(plan);
      return {
        id: plan.id,
        name: plan.name,
        tagline: plan.description || '',
        price: format(plan.price),
        currency,
        periodKey: plan.billingCycle === 'YEARLY' ? 'PLANS_PAGE_PER_YEAR' : 'PLANS_PAGE_PER_MONTH',
        usd: usd != null ? format(usd) : plan.indicativeUsd && plan.indicativeUsd > 0 ? String(plan.indicativeUsd) : null,
        usdReal: usd != null,
        clients: this.clientsLabel(clientRange(plan)),
        extraFee: plan.extraFeePerUnit != null && plan.extraFeePerUnit > 0
          ? `${format(plan.extraFeePerUnit)} ${currency}`.trim()
          : null,
        features: (plan.features ?? []).map((feature) => ({
          text: planFeatureText(feature, this.lang),
          locked: feature.includedInTrial === false
        })),
        trial: trialOf(plan),
        lit: index === 1 && plans.length === 3
      };
    });
  }

  private clientsLabel(range: ClientRange): PlanCardView['clients'] {
    switch (range.kind) {
      case 'upTo':
        return { key: 'PLANS_PAGE_UP_TO', params: { max: range.max } };
      case 'between':
        return { key: 'PLANS_PAGE_BETWEEN', params: { min: range.min, max: range.max } };
      case 'unlimited':
        return { key: 'PLANS_PAGE_UNLIMITED' };
      default:
        return null;
    }
  }

  private savedDisplay(): string | null {
    try {
      return localStorage.getItem(PRICE_DISPLAY_KEY);
    } catch {
      return null;
    }
  }

  private visitorTimeZone(): string | null {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
    } catch {
      return null;
    }
  }
}
