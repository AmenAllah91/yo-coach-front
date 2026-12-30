import { Injectable, Injector, inject, signal } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { YoMateService } from 'app/service/yomate.service';
import { TeamSpaceService } from 'app/service/team-space.service';
import { FeatureSwitchCode, FeatureSwitchService } from 'app/service/feature-switch.service';
import { CoachSubscriptionStateService, featureLocked } from 'app/service/coach-subscription-state.service';
import { CoachSettingsService } from 'app/service/coach-settings.service';
import { environment } from '@env/environment';
import { ROUTES } from 'app/template/layout/sidebar/sidebar-items';
import type { ShowMeGuide, ShowMeLang, ShowMeNeed, ShowMeSource, ShowMeText, ShowMeThemeInfo, ShowMeTour, ShowMeTourStep } from './show-me.model';
import {
  type ShowMeHere, clientOfPage, fillLabels, guideOpen, guidesOfPage, menuTitles, pageOfSearch, pathOf, searchGuides, showMeLang,
  textIn, tourSteps,
} from './show-me.rules';

/** The number of assistants of the offer (a plan feature with a quantity; 0 = no team). */
const TEAM_SEATS = 'feature.team_seats';

/** What a guide on screen tells the server (2026-12-29), for the admin's figures. */
export type ShowMeEvent = 'START' | 'STEP' | 'MISSING' | 'DONE' | 'CLOSE';

/** The steps go quietly: no loader, no red message (a lost step only makes a figure of the admin lower). */
const QUIET = new HttpHeaders({ 'X-Skip-Toast': 'true', 'X-Skip-Loader': 'true' });

/** 2026-12-30: the guide on screen, kept in the tab to take it back after a reload of the page (for 30 minutes). */
const KEPT = 'yc-show-me-tour';
const KEPT_MS = 30 * 60 * 1000;
/** A moment after a reload: the left menu, the switches and the coach's offer are there to say whether it still can be done. */
const RESTORE_MS = 900;

interface KeptTour {
  guide: string;
  index: number;
  clientId?: string;
  run?: string;
  source?: ShowMeSource;
  from?: string;
  at: number;
}

/**
 * « Montre-moi » (2026-12-28): the written guides of the coach website and the tour that frames each button on the
 * page. Free: no AI and no credit. Opened from « ? » in the top bar, from Fenko (what the coach types, Fenko's answers)
 * and from « Premiers pas ».
 */
@Injectable({ providedIn: 'root' })
export class ShowMeService {
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly fenko = inject(YoMateService);
  private readonly teamSpace = inject(TeamSpaceService);
  private readonly switches = inject(FeatureSwitchService);
  /** Optional: a page (or a test) without the server's client only sends no figures. */
  private readonly http = inject(HttpClient, { optional: true });
  private readonly injector = inject(Injector);
  /** The coach's subscription (taken when first needed: a test without the server's client then has none). */
  private billing: CoachSubscriptionStateService | null | undefined;

  /** Every guide, loaded the first time they are needed (their own small file). */
  readonly guides = signal<ShowMeGuide[]>([]);
  readonly themes = signal<ShowMeThemeInfo[]>([]);
  /** The list of guides (top right, like Fenko). */
  readonly panelOpen = signal(false);
  /** The guide shown in the list (its steps and « Montre-moi »); null = every guide. */
  readonly selected = signal<string | null>(null);
  /** The tour on screen: a frame around the button and a bubble. */
  readonly tour = signal<ShowMeTour | null>(null);
  /** A guide asked (by Fenko...) that this space cannot do: the list says so. */
  readonly notHere = signal(false);
  /**
   * 2026-12-30 (« Sur cette page »): numbered dots on the buttons of the page where its guides start (« Voir sur la
   * page »), and the guide of the list under the mouse, whose button lights up on the page.
   */
  readonly spots = signal(false);
  readonly hovered = signal<string | null>(null);

  private loading: Promise<void> | null = null;

  constructor() {
    const kept = readKept();
    if (kept) setTimeout(() => void this.restore(kept), RESTORE_MS);
  }

  /** The guide on screen; kept in the tab step by step, forgotten once it ends or is closed. */
  private setTour(tour: ShowMeTour | null): void {
    this.tour.set(tour);
    keep(tour);
  }

  /** After a reload of the page: the guide comes back at the step it was at, if it still can be done here. */
  private async restore(kept: KeptTour): Promise<void> {
    await this.load();
    const guide = this.guide(kept.guide);
    if (this.tour() || !guide || !this.isAvailable(guide)) {
      if (!this.tour()) keep(null);
      return;
    }
    const steps = tourSteps(guide, { url: kept.from ?? this.router.url, clientId: kept.clientId });
    if (!steps.length) return;
    this.setTour({
      guide,
      steps,
      index: Math.max(0, Math.min(kept.index, steps.length - 1)),
      finished: false,
      clientId: kept.clientId,
      run: kept.run,
      source: kept.source,
      from: kept.from,
    });
  }

  load(): Promise<void> {
    this.loading ??= import('./show-me.guides').then((m) => {
      this.guides.set(m.SHOW_ME_GUIDES);
      this.themes.set(m.SHOW_ME_THEMES);
    }).catch(() => {
      this.loading = null; // tried again next time (a new version of the site was put online meanwhile...)
    });
    return this.loading;
  }

  lang(): ShowMeLang {
    return showMeLang(this.translate.currentLang || this.translate.defaultLang);
  }

  /** A text of a guide in the screen's language, the buttons named as the screen shows them (in bold). */
  say(text: Partial<ShowMeText> | null | undefined): string {
    return fillLabels(textIn(text, this.lang()), (key) => {
      const label = this.translate.instant(key);
      return typeof label === 'string' && label !== key ? label : '';
    });
  }

  /** What a step of the tour says (the first one goes through the left menu). */
  stepText(tour: ShowMeTour, step: ShowMeTourStep): string {
    return step.menu ? this.menuText(tour.guide) : this.say(step.text);
  }

  /** « Dans le menu, cliquez sur **Nutrition** puis **Plans** ». */
  private menuText(guide: ShowMeGuide): string {
    const titles = menuTitles(ROUTES, guide.route).map((key) => this.translate.instant(key));
    if (titles.length === 2) return this.translate.instant('SHOW_ME.MENU_TWO', { group: titles[0], page: titles[1] });
    return this.translate.instant('SHOW_ME.MENU_ONE', { page: titles[0] ?? '' });
  }

  /**
   * The steps of a guide as the list shows them, from the page the coach is on (2026-12-30: no « Dans le menu… » for a
   * guide of this page; on a client's page, the client is already chosen).
   */
  cardSteps(guide: ShowMeGuide): string[] {
    const url = this.router.url;
    return tourSteps(guide, { url, clientId: clientOfPage(url) })
      .map((step) => (step.menu ? this.menuText(guide) : this.say(step.text)));
  }

  // ------------------------------------------------------------------ the guides of this page (2026-12-30)

  /** The guides of the page the coach is on that can be done here (« Sur cette page »), in the list's order. */
  pageGuides(): ShowMeGuide[] {
    return guidesOfPage(this.available(), this.router.url);
  }

  /** The name of the page, as the left menu says it (« Questionnaires »); « Fiche client » for a client; else none. */
  pageName(): string {
    const url = this.router.url;
    if (clientOfPage(url)) return this.translate.instant('SHOW_ME.CLIENT_PAGE');
    const titles = menuTitles(ROUTES, pathOf(url));
    const key = titles[titles.length - 1];
    if (key) return this.translate.instant(key);
    return pathOf(url) === '/configuration' ? this.translate.instant('SETTINGS') : '';
  }

  /** The marker of the button where the guide starts, from this page (the menu entry when it starts elsewhere). */
  firstTarget(guide: ShowMeGuide): string | null {
    const url = this.router.url;
    return tourSteps(guide, { url, clientId: clientOfPage(url) })[0]?.target ?? null;
  }

  /** « Voir sur la page »: the list makes room, numbered dots go on the buttons where the page's guides start. */
  showSpots(): void {
    this.panelOpen.set(false);
    this.hovered.set(null);
    this.spots.set(true);
  }

  hideSpots(): void {
    this.spots.set(false);
  }

  /**
   * The guide can be done here (2026-12-29, show-me.rules.ts guideOpen): not turned off by the admin, in the coach's
   * offer, allowed to the assistant in a team space, and its page in the left menu now (the menu already hides what the
   * switches, the coach's settings or a team space close).
   */
  isAvailable(guide: ShowMeGuide): boolean {
    return guideOpen(guide, this.here());
  }

  private here(): ShowMeHere {
    const subscription = this.subscription();
    const state = subscription?.snapshot ?? null;
    const has = (need: ShowMeNeed): boolean => {
      switch (need) {
        // A coach invited by YoCoach has no offer, no price and no invoice; an account without subscription neither.
        case 'billing':
          return !subscription?.noSubscription && state?.complimentary !== true;
        // As the referral card of the menu: the program open in YoSales, an account with a subscription.
        case 'referral':
          return !subscription?.noSubscription && state?.referralProgramAvailable !== false;
        case 'team-seats': {
          const seats = (state?.features ?? []).find((f) => f.code === TEAM_SEATS);
          return !seats || (seats.allowed && seats.limit !== 0);
        }
        case 'fenko':
          return this.fenkoHere();
        // 2026-12-30: « Programmes d'entraînement en PDF / Excel » on in the coach's settings (on when unknown).
        case 'workout-files':
          try {
            return this.injector.get(CoachSettingsService, null)?.shouldUseWorkoutFiles() !== false;
          } catch {
            return true;
          }
      }
    };
    return {
      teamSpace: this.teamSpace.isTeamSpace(),
      level: (module) => this.teamSpace.level(module),
      switchOn: (code) => this.switches.isOn(code as FeatureSwitchCode),
      planLocked: (code) => featureLocked(state, code),
      has,
      inMenu: (route) => !!document.querySelector(`[data-guide~="menu:${route}"]`),
    };
  }

  private subscription(): CoachSubscriptionStateService | null {
    if (this.billing === undefined) {
      try {
        this.billing = this.injector.get(CoachSubscriptionStateService, null);
      } catch {
        this.billing = null;
      }
    }
    return this.billing;
  }

  available(): ShowMeGuide[] {
    return this.guides().filter((guide) => this.isAvailable(guide));
  }

  search(question: string, max = 4): ShowMeGuide[] {
    return searchGuides(this.available(), question, this.lang(), max);
  }

  guide(id: string | null | undefined): ShowMeGuide | undefined {
    return this.guides().find((guide) => guide.id === id);
  }

  // ------------------------------------------------------------------ the list

  async openPanel(guideId: string | null = null): Promise<void> {
    await this.load();
    this.fenko.open.set(false);
    this.spots.set(false);
    this.notHere.set(false);
    this.selected.set(guideId && this.guide(guideId) ? guideId : null);
    this.panelOpen.set(true);
  }

  closePanel(): void {
    this.panelOpen.set(false);
    this.hovered.set(null);
  }

  // ------------------------------------------------------------------ the tour

  /**
   * Starts the tour of a guide; for one client, on the client's page. `source`: where it was opened (the admin's
   * figures say which ways the coaches use).
   */
  async show(guideId: string, clientId?: string | null, source: ShowMeSource = 'list'): Promise<void> {
    await this.load();
    const guide = this.guide(guideId);
    if (!guide || !this.isAvailable(guide)) {
      await this.openPanel(null);
      this.notHere.set(true);
      return;
    }
    this.fenko.open.set(false);
    this.panelOpen.set(false);
    this.hovered.set(null);
    this.spots.set(false);
    // 2026-12-30: on a client's page, a guide for one client is for this client (no « choose the client »).
    const client = clientId ?? clientOfPage(this.router.url);
    const forClient = client && guide.clientTab ? client : undefined;
    const from = this.router.url;
    const steps = tourSteps(guide, { url: from, clientId: forClient });
    if (forClient) {
      await this.router.navigate(['/clients/profil-client', forClient], { queryParams: { tab: guide.clientTab } });
    } else if (!steps[0]?.menu && !guide.anywhere && (guide.noMenu || pathOf(this.router.url) !== pathOf(guide.route))) {
      await this.openPage(guide);
    }
    const previous = this.tour();
    if (previous && !previous.finished) this.report(previous, 'CLOSE');
    const tour: ShowMeTour = { guide, steps, index: 0, finished: false, clientId: forClient, run: newRun(), source, from };
    this.setTour(tour);
    this.report(tour, 'START');
  }

  /** The page of the guide, without the tour (« Ouvrir la page »); also when the left menu is not on screen. */
  openPage(guide: ShowMeGuide): Promise<boolean> {
    this.panelOpen.set(false);
    return this.router.navigate([guide.route], { queryParams: guide.query });
  }

  next(): void {
    const tour = this.tour();
    if (!tour || tour.finished) return;
    this.goTo(tour.index + 1);
  }

  /** Goes to a step further on (an optional step left out), or ends when there is none. */
  goTo(index: number): void {
    const tour = this.tour();
    if (!tour || tour.finished || index <= tour.index) return;
    const moved: ShowMeTour = index < tour.steps.length ? { ...tour, index } : { ...tour, finished: true };
    this.setTour(moved);
    this.report(moved, moved.finished ? 'DONE' : 'STEP');
  }

  /** Ends the tour; `back`: the guide comes back in the list (to read it again or show it again). */
  quit(back = false): void {
    const tour = this.tour();
    this.setTour(null);
    if (tour && !tour.finished) this.report(tour, 'CLOSE');
    if (back && tour) void this.openPanel(tour.guide.id);
  }

  /**
   * The button of the step is not on the screen (the bubble says so): the admin sees which steps get lost. 2026-12-30:
   * `marker` says why, when known: « empty:<step> » (nothing to choose yet), « failed:<step> » (the save did not work).
   */
  missing(marker?: string): void {
    const tour = this.tour();
    if (tour && !tour.finished) this.report(tour, 'MISSING', marker);
  }

  /** One thing that happened in the guide on screen, for the admin's figures; never a message to the coach. */
  private report(tour: ShowMeTour, event: ShowMeEvent, marker?: string): void {
    if (!tour.run || !this.http || !environment.baseApiUrl) return;
    const step = tour.finished ? null : tour.steps[tour.index];
    const body = {
      run: tour.run,
      guide: tour.guide.id,
      source: tour.source ?? 'list',
      event,
      step: marker ?? step?.target ?? null,
      index: tour.finished ? tour.steps.length : tour.index,
      steps: tour.steps.length,
    };
    this.http.post(`${environment.baseApiUrl}/api/show-me/events`, body, { headers: QUIET })
      .subscribe({ error: () => undefined });
  }

  /**
   * 2026-12-30: a search of the list that found no guide (« Aucun guide pour cela »), for the admin's page of the guides:
   * which guides to write next. The server keeps clean words only; never a message to the coach.
   */
  searchMissed(text: string): void {
    const words = text.trim();
    if (words.length < 3 || words.length > 120 || !this.http || !environment.baseApiUrl) return;
    const body = { text: words, lang: this.lang(), page: pageOfSearch(this.router.url) };
    this.http.post(`${environment.baseApiUrl}/api/show-me/searches`, body, { headers: QUIET })
      .subscribe({ error: () => undefined });
  }

  /** « Fenko le fait » : the chat opens with the request written in the box (the coach sends it, or not). */
  askFenko(guide: ShowMeGuide): void {
    const request = textIn(guide.fenko, this.lang());
    if (!request) return;
    this.panelOpen.set(false);
    this.fenko.openChat(request);
  }

  /** Fenko is there for this coach: switched on, the account owner, not in a team space (as the layout shows it). */
  fenkoHere(): boolean {
    return this.fenko.available() && !this.teamSpace.isTeamSpace() && this.switches.isOn('ai.yomate');
  }
}

/** The guide kept in the tab, if it is recent (a reload of the page). */
function readKept(): KeptTour | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEPT) ?? 'null') as KeptTour | null;
    if (!kept || typeof kept.guide !== 'string' || typeof kept.index !== 'number') return null;
    return Date.now() - (kept.at ?? 0) < KEPT_MS ? kept : null;
  } catch {
    return null;
  }
}

/** Keeps the guide on screen in the tab, or forgets it (ended, closed). */
function keep(tour: ShowMeTour | null): void {
  try {
    if (!tour || tour.finished) {
      sessionStorage.removeItem(KEPT);
      return;
    }
    const kept: KeptTour = {
      guide: tour.guide.id, index: tour.index, clientId: tour.clientId, run: tour.run, source: tour.source, from: tour.from, at: Date.now(),
    };
    sessionStorage.setItem(KEPT, JSON.stringify(kept));
  } catch {
    // no storage (private mode...): the guide simply does not come back after a reload
  }
}

/** An id for one showing of a guide (its later steps name it). */
function newRun(): string {
  const random = globalThis.crypto?.randomUUID?.();
  return random ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
