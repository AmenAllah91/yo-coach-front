import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { YoMateService } from 'app/service/yomate.service';
import { TeamSpaceService } from 'app/service/team-space.service';
import { FeatureSwitchService } from 'app/service/feature-switch.service';
import { environment } from '@env/environment';
import { ROUTES } from 'app/template/layout/sidebar/sidebar-items';
import type { ShowMeGuide, ShowMeLang, ShowMeSource, ShowMeText, ShowMeThemeInfo, ShowMeTour, ShowMeTourStep } from './show-me.model';
import { fillLabels, menuTitles, pathOf, searchGuides, showMeLang, textIn, tourSteps } from './show-me.rules';

/** What a guide on screen tells the server (2026-12-29), for the admin's figures. */
export type ShowMeEvent = 'START' | 'STEP' | 'MISSING' | 'DONE' | 'CLOSE';

/** The steps go quietly: no loader, no red message (a lost step only makes a figure of the admin lower). */
const QUIET = new HttpHeaders({ 'X-Skip-Toast': 'true', 'X-Skip-Loader': 'true' });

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

  private loading: Promise<void> | null = null;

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

  /** The steps of a guide as the list shows them: from anywhere on the site, through the left menu first. */
  cardSteps(guide: ShowMeGuide): string[] {
    return tourSteps(guide, { url: '' }).map((step) => (step.menu ? this.menuText(guide) : this.say(step.text)));
  }

  /**
   * The guide can be done here: its page is in the left menu now (the menu already hides what the admin's switches, the
   * coach's settings or a team space close), and a page of the account owner is not offered in a team space.
   */
  isAvailable(guide: ShowMeGuide): boolean {
    if (guide.ownerOnly && this.teamSpace.isTeamSpace()) return false;
    if (guide.feature && !this.switches.isOn(guide.feature)) return false;
    return guide.noMenu || !!document.querySelector(`[data-guide~="menu:${guide.route}"]`);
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
    this.notHere.set(false);
    this.selected.set(guideId && this.guide(guideId) ? guideId : null);
    this.panelOpen.set(true);
  }

  closePanel(): void {
    this.panelOpen.set(false);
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
    const forClient = clientId && guide.clientTab ? clientId : undefined;
    const steps = tourSteps(guide, { url: this.router.url, clientId: forClient });
    if (forClient) {
      await this.router.navigate(['/clients/profil-client', forClient], { queryParams: { tab: guide.clientTab } });
    } else if (!steps[0]?.menu && (guide.noMenu || pathOf(this.router.url) !== pathOf(guide.route))) {
      await this.openPage(guide);
    }
    const previous = this.tour();
    if (previous && !previous.finished) this.report(previous, 'CLOSE');
    const tour: ShowMeTour = { guide, steps, index: 0, finished: false, clientId: forClient, run: newRun(), source };
    this.tour.set(tour);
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
    this.tour.set(moved);
    this.report(moved, moved.finished ? 'DONE' : 'STEP');
  }

  /** Ends the tour; `back`: the guide comes back in the list (to read it again or show it again). */
  quit(back = false): void {
    const tour = this.tour();
    this.tour.set(null);
    if (tour && !tour.finished) this.report(tour, 'CLOSE');
    if (back && tour) void this.openPanel(tour.guide.id);
  }

  /** The button of the step is not on the screen (the bubble says so): the admin sees which steps get lost. */
  missing(): void {
    const tour = this.tour();
    if (tour && !tour.finished) this.report(tour, 'MISSING');
  }

  /** One thing that happened in the guide on screen, for the admin's figures; never a message to the coach. */
  private report(tour: ShowMeTour, event: ShowMeEvent): void {
    if (!tour.run || !this.http || !environment.baseApiUrl) return;
    const step = tour.finished ? null : tour.steps[tour.index];
    const body = {
      run: tour.run,
      guide: tour.guide.id,
      source: tour.source ?? 'list',
      event,
      step: step?.target ?? null,
      index: tour.finished ? tour.steps.length : tour.index,
      steps: tour.steps.length,
    };
    this.http.post(`${environment.baseApiUrl}/api/show-me/events`, body, { headers: QUIET })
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

/** An id for one showing of a guide (its later steps name it). */
function newRun(): string {
  const random = globalThis.crypto?.randomUUID?.();
  return random ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
