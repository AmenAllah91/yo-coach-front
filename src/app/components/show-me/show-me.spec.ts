import { Component, signal } from '@angular/core';
import { Observable, of } from 'rxjs';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { YoMateService } from 'app/service/yomate.service';
import { TeamSpaceService } from 'app/service/team-space.service';
import { FeatureSwitchService } from 'app/service/feature-switch.service';
import { CoachSubscriptionStateService } from 'app/service/coach-subscription-state.service';
import type { CoachSubscriptionState } from 'app/models/coach-subscription-state.model';
import { ShowMeService } from './show-me.service';
import { ShowMePanelComponent } from './show-me-panel.component';
import { ShowMeTourComponent } from './show-me-tour.component';
import { ShowMeHintComponent } from './show-me-hint.component';
import { EmptyStateComponent } from 'app/shared/components/empty-state/empty-state.component';

@Component({ standalone: true, template: '' })
class BlankComponent {}

/** A few frames of the browser (the tour follows the button at each frame). */
const frames = (ms = 120) => new Promise((resolve) => setTimeout(resolve, ms));

describe('« Montre-moi » (guides of the site)', () => {
  let show: ShowMeService;
  let router: Router;
  let teamSpace: { isTeamSpace: ReturnType<typeof signal<boolean>> };
  let fenko: { open: ReturnType<typeof signal<boolean>>; available: ReturnType<typeof signal<boolean>>; openChat: jasmine.Spy };
  const added: HTMLElement[] = [];
  /** The admin's switches that are off in a test. */
  let switchedOff: string[] = [];
  /** The coach's subscription in a test (2026-12-29): what the offer includes, an invited coach... */
  let billing: {
    snapshot: Partial<CoachSubscriptionState> | null; noSubscription: boolean;
    states$: Observable<null>; getState: () => Observable<null>;
  };
  /** An assistant's rights in a team space (« EDIT » when not said). */
  let levels: Record<string, string>;

  /** An element of the page (the menu, a button), placed where the test wants it. */
  function put(html: string): HTMLElement {
    const box = document.createElement('div');
    box.innerHTML = html.trim();
    const el = box.firstElementChild as HTMLElement;
    document.body.appendChild(el);
    added.push(el);
    return el;
  }

  beforeEach(async () => {
    switchedOff = [];
    // states$ / getState: read by the « write » buttons of the empty block (WriteActionDirective).
    billing = { snapshot: null, noSubscription: false, states$: of(null), getState: () => of(null) };
    levels = {};
    teamSpace = { isTeamSpace: signal(false) };
    fenko = { open: signal(false), available: signal(true), openChat: jasmine.createSpy('openChat') };
    await TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [
        provideRouter([
          { path: 'coach-dashboard', component: BlankComponent },
          { path: 'clients', component: BlankComponent },
          { path: 'chat', component: BlankComponent },
          { path: 'configuration', component: BlankComponent },
          { path: 'websites/create', component: BlankComponent },
        ]),
        { provide: YoMateService, useValue: fenko },
        {
          provide: TeamSpaceService,
          // me / ownerId: read by the « write » buttons (WriteActionDirective) of the empty block.
          useValue: {
            isTeamSpace: () => teamSpace.isTeamSpace(), me: signal(null), ownerId: signal(null), canEdit: () => true,
            level: (module: string) => levels[module] ?? 'EDIT',
          },
        },
        { provide: CoachSubscriptionStateService, useValue: billing },
        { provide: FeatureSwitchService, useValue: { isOn: (key: string) => !switchedOff.includes(key) } },
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    }).compileComponents();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('fr', {
      ADD_CLIENT: 'Inviter un client',
      SEND_INVITATION: 'Envoyer l’invitation',
      CLIENTS: 'Clients',
      SHOW_ME: { MENU_ONE: 'Dans le menu, cliquez sur **{{page}}**.', STEP: 'Étape {{number}} sur {{total}}' },
    });
    translate.use('fr');
    show = TestBed.inject(ShowMeService);
    router = TestBed.inject(Router);
    await show.load();
  });

  afterEach(() => {
    show.quit();
    show.closePanel();
    added.splice(0).forEach((el) => el.remove());
  });

  describe('the list', () => {
    let fixture: ComponentFixture<ShowMePanelComponent>;

    beforeEach(() => {
      fixture = TestBed.createComponent(ShowMePanelComponent);
      fixture.detectChanges();
    });

    const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';

    it('shows the guides of the pages in the menu, and the owner\'s page outside it', async () => {
      put('<a data-guide="menu:/clients" style="position:fixed;left:0;top:0;width:80px;height:30px">Clients</a>');
      await show.openPanel();
      fixture.detectChanges();
      TestBed.flushEffects();
      fixture.detectChanges();
      expect(text()).toContain('Inviter un client');
      expect(text()).toContain('Ajouter ma photo et ma présentation');
      expect(text()).not.toContain('Créer un programme d’entraînement'); // its page is not in this menu
    });

    it('a team space does not see the pages of the account owner', async () => {
      teamSpace.isTeamSpace.set(true);
      put('<a data-guide="menu:/clients" style="position:fixed;left:0;top:0;width:80px;height:30px">Clients</a>');
      await show.openPanel();
      fixture.detectChanges();
      TestBed.flushEffects();
      fixture.detectChanges();
      expect(text()).not.toContain('Inviter un client');
      expect(text()).not.toContain('Ajouter ma photo');
      expect(text()).toContain('Voir l’application comme mon client');
    });

    it('finds a guide as the coach types, then shows its steps with the buttons\' names', async () => {
      put('<a data-guide="menu:/clients" style="position:fixed;left:0;top:0;width:80px;height:30px">Clients</a>');
      await show.openPanel();
      fixture.detectChanges();
      TestBed.flushEffects();
      fixture.componentInstance.query = 'comment inviter un client';
      fixture.detectChanges();
      const result = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.gp-item');
      expect(result?.textContent).toContain('Inviter un client');
      result!.click();
      fixture.detectChanges();
      const steps = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.gp-steps li')).map((li) => li.textContent?.trim());
      expect(steps[0]).toBe('Dans le menu, cliquez sur Clients.');
      expect(steps[1]).toBe('Cliquez sur Inviter un client.');
      expect((fixture.nativeElement as HTMLElement).querySelector('.gp-steps strong')?.textContent).toBe('Clients');
    });

    it('does not offer a page that a switch of the admin closes (2026-12-29)', async () => {
      expect(show.isAvailable(show.guide('client-payments')!)).toBeTrue();
      switchedOff = ['feature.client_payments'];
      expect(show.isAvailable(show.guide('client-payments')!)).toBeFalse();
    });

    it('a guide goes with its feature: the offer, the admin, the team, Fenko (2026-12-29)', async () => {
      const here = (id: string) => show.isAvailable(show.guide(id)!);
      put('<a data-guide="menu:/forms" style="position:fixed;left:0;top:300px;width:80px;height:30px">Questionnaires</a>');
      put('<a data-guide="menu:/nutrition/plans" style="position:fixed;left:0;top:340px;width:80px;height:30px">Plans</a>');
      // The offer without the questionnaires: the menu keeps the page with a padlock, the guide goes.
      expect(here('create-questionnaire')).toBeTrue();
      billing.snapshot = { features: [{ code: 'feature.checkins', allowed: false }] };
      expect(here('create-questionnaire')).toBeFalse();
      expect(here('create-meal-plan')).toBeTrue();
      // The referral: turned off by the admin, out of the offer, its program closed.
      billing.snapshot = {};
      expect(here('refer-coach')).toBeTrue();
      switchedOff = ['feature.referral'];
      expect(here('refer-coach')).toBeFalse();
      switchedOff = [];
      billing.snapshot = { features: [{ code: 'feature.referral', allowed: false }] };
      expect(here('refer-coach')).toBeFalse();
      billing.snapshot = { referralProgramAvailable: false };
      expect(here('refer-coach')).toBeFalse();
      // No place for an assistant in the offer: no guide to add one.
      billing.snapshot = { features: [{ code: 'feature.team_seats', kind: 'QUANTITY', allowed: true, limit: 0 }] };
      expect(here('add-team-member')).toBeFalse();
      billing.snapshot = { features: [{ code: 'feature.team_seats', kind: 'QUANTITY', allowed: true, limit: 2 }] };
      expect(here('add-team-member')).toBeTrue();
      // A coach invited by YoCoach (no offer, no invoice); an account without subscription (no referral either).
      expect(here('choose-plan')).toBeTrue();
      expect(here('pay-invoice')).toBeTrue();
      billing.snapshot = { complimentary: true };
      expect(here('choose-plan')).toBeFalse();
      expect(here('pay-invoice')).toBeFalse();
      billing.snapshot = null;
      billing.noSubscription = true;
      expect(here('choose-plan')).toBeFalse();
      expect(here('refer-coach')).toBeFalse();
      // Fenko off: no guide to ask Fenko.
      expect(here('ask-fenko')).toBeTrue();
      fenko.available.set(false);
      expect(here('ask-fenko')).toBeFalse();
      // An assistant who may only read the nutrition: no guide that changes it.
      teamSpace.isTeamSpace.set(true);
      levels = { NUTRITION: 'READ' };
      expect(here('create-meal-plan')).toBeFalse();
      levels = {};
      expect(here('create-meal-plan')).toBeTrue();
    });

    it('closes when Fenko opens', async () => {
      await show.openPanel();
      fixture.detectChanges();
      fenko.open.set(true);
      TestBed.flushEffects();
      expect(show.panelOpen()).toBeFalse();
    });
  });

  describe('the tour', () => {
    let fixture: ComponentFixture<ShowMeTourComponent>;

    beforeEach(() => {
      // The browser pauses its frames while the test page is not on the screen: frames by the clock instead.
      spyOn(window, 'requestAnimationFrame').and.callFake((cb: FrameRequestCallback) => window.setTimeout(() => cb(performance.now()), 16));
      spyOn(window, 'cancelAnimationFrame').and.callFake((id: number) => window.clearTimeout(id));
      fixture = TestBed.createComponent(ShowMeTourComponent);
      fixture.autoDetectChanges(true);
    });

    const frame = () => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.sm-frame');
    const bubble = () => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.sm-bubble');

    it('frames the button on the page, and goes on when the coach clicks it', async () => {
      await router.navigateByUrl('/clients');
      put('<a data-guide="menu:/clients" style="position:fixed;left:0;top:300px;width:80px;height:30px">Clients</a>');
      const button = put('<button data-guide="clients.invite" style="position:fixed;left:200px;top:150px;width:140px;height:40px">Inviter</button>');
      await show.show('invite-client');
      await frames();
      expect(show.tour()?.index).toBe(0);
      const f = frame()!.getBoundingClientRect();
      const b = button.getBoundingClientRect();
      expect(f.left).toBeLessThan(b.left);
      expect(f.right).toBeGreaterThan(b.right);
      expect(f.top).toBeLessThan(b.top);
      expect(f.bottom).toBeGreaterThan(b.bottom);
      expect(bubble()?.textContent).toContain('Cliquez sur Inviter un client.');
      expect(bubble()?.textContent).toContain('Étape 1 sur 3');
      button.click();
      await frames(400);
      expect(show.tour()?.index).toBe(1);
    });

    it('puts the bubble beside a window, not over what the coach fills in (2026-12-29)', async () => {
      // On a phone the window takes the whole width: the bubble stays under the button there.
      if (window.innerWidth < 1200) pending('a computer screen (1200 px or more) is needed for this check');
      await router.navigateByUrl('/clients');
      const overlay = put('<div style="position:fixed;inset:0;background:rgba(0,0,0,.4)">'
        + '<div class="win" role="dialog" style="position:absolute;left:400px;top:60px;width:400px;height:420px;background:#fff">'
        + '<input data-guide="invite.email" style="position:absolute;left:20px;top:200px;width:360px;height:36px">'
        + '<button data-guide="invite.send" style="position:absolute;left:20px;top:300px;width:360px;height:40px">Envoyer</button>'
        + '</div></div>');
      put('<a data-guide="menu:/clients" style="position:fixed;left:0;top:300px;width:80px;height:30px">Clients</a>');
      await show.show('invite-client');
      show.next();
      await frames();
      expect(show.tour()?.steps[show.tour()!.index].target).toBe('invite.email');
      const win = overlay.querySelector('.win')!.getBoundingClientRect();
      const b = bubble()!.getBoundingClientRect();
      expect(b.left >= win.right || b.right <= win.left).withContext(`bubble ${b.left}-${b.right}, window ${win.left}-${win.right}`).toBeTrue();
    });

    it('leaves out the optional steps as soon as a later step is on the screen (2026-12-29: a site already made)', async () => {
      await router.navigateByUrl('/websites/create');
      put('<a data-guide="menu:/websites/create" style="position:fixed;left:0;top:300px;width:80px;height:30px">Site</a>');
      put('<button data-guide="site.copy" style="position:fixed;left:400px;top:20px;width:140px;height:36px">Copier le lien</button>');
      await show.show('coach-website');
      await frames(700);
      const tour = show.tour()!;
      expect(tour.steps[tour.index].target).toBe('site.copy');
    });

    it('in a window as big as the screen, puts the bubble where it covers no field nor button (2026-12-29)', async () => {
      if (window.innerWidth < 1200) {
        pending('needs a wide screen');
        return;
      }
      await router.navigateByUrl('/clients');
      put('<a data-guide="menu:/clients" style="position:fixed;left:0;top:300px;width:80px;height:30px">Clients</a>');
      const overlay = put('<div style="position:fixed;inset:0;background:rgba(0,0,0,.3);z-index:10">'
        + '<div class="win" role="dialog" style="position:absolute;left:60px;right:60px;top:20px;bottom:20px;background:#fff">'
        + '<label data-guide="invite.email" style="position:absolute;left:300px;top:110px;width:600px;height:40px;display:block">E-mail</label>'
        + '<div class="types" style="position:absolute;left:300px;right:40px;top:170px;display:flex;gap:8px">'
        + '<button>Petit-déjeuner</button><button>Déjeuner</button><button>Dîner</button><button>Collation</button>'
        + '<button>Avant la séance</button><button>Après la séance</button><button>Une autre</button><button>Encore une</button></div>'
        + '<textarea style="position:absolute;left:40px;right:40px;top:230px;height:300px"></textarea>'
        + '<button style="position:absolute;right:40px;bottom:30px">Enregistrer</button></div></div>');
      await show.show('invite-client');
      show.next();
      await frames(500);
      const tour = show.tour()!;
      expect(tour.steps[tour.index].target).toBe('invite.email');
      const b = bubble()!.getBoundingClientRect();
      const covered = Array.from(overlay.querySelectorAll('button, textarea, label')).filter((el) => {
        const o = el.getBoundingClientRect();
        return b.left < o.right && b.right > o.left && b.top < o.bottom && b.bottom > o.top;
      });
      expect(covered.map((el) => el.textContent)).toEqual([]);
    });

    it('hears a click inside a window that stops its clicks, so as not to close itself (2026-12-29)', async () => {
      await router.navigateByUrl('/clients');
      put('<a data-guide="menu:/clients" style="position:fixed;left:0;top:300px;width:80px;height:30px">Clients</a>');
      const win = put('<div role="dialog" style="position:fixed;left:300px;top:60px;width:500px;height:400px;background:#fff">'
        + '<input data-guide="invite.email" style="position:absolute;left:20px;top:100px;width:300px;height:36px">'
        + '<button data-guide="invite.send" style="position:absolute;left:20px;top:200px;width:300px;height:40px">'
        + '<span class="label">Envoyer</span></button></div>');
      win.addEventListener('click', (event) => event.stopPropagation());
      await show.show('invite-client');
      show.next();
      show.next();
      await frames();
      expect(show.tour()?.steps[show.tour()!.index].target).toBe('invite.send');
      win.querySelector<HTMLElement>('.label')!.click();
      await frames(400);
      expect(show.tour()?.finished).toBeTrue();
    });

    it('goes on when the framed button opens a window over itself at once (2026-12-29)', async () => {
      await router.navigateByUrl('/websites/create');
      put('<a data-guide="menu:/websites/create" style="position:fixed;left:0;top:300px;width:80px;height:30px">Site</a>');
      const copy = put('<button data-guide="site.copy" style="position:fixed;left:400px;top:20px;width:140px;height:36px">Copier le lien</button>');
      copy.addEventListener('click', () => put('<div role="dialog" style="position:fixed;inset:0;background:#fff;z-index:10"></div>'));
      await show.show('coach-website');
      await frames(700);
      expect(show.tour()?.index).toBe(4);
      copy.click();
      await frames(400);
      expect(show.tour()?.finished).toBeTrue();
    });

    it('waits for a button hidden behind a window, and frames the window (2026-12-29)', async () => {
      await router.navigateByUrl('/websites/create');
      put('<a data-guide="menu:/websites/create" style="position:fixed;left:0;top:300px;width:80px;height:30px">Site</a>');
      put('<button data-guide="site.copy" style="position:fixed;left:400px;top:20px;width:140px;height:36px">Copier le lien</button>');
      put('<div role="dialog" style="position:fixed;inset:0;background:#fff;z-index:10">'
        + '<button data-guide="site.next-photos" style="position:absolute;left:300px;top:300px;width:160px;height:40px">Continuer</button></div>');
      await show.show('coach-website');
      await frames(700);
      expect(show.tour()?.index).toBe(0);
      expect(bubble()?.textContent).toContain('Ajoutez votre photo');
    });

    it('starts through the menu from another page, and goes on when the page opens', async () => {
      await router.navigateByUrl('/chat');
      put('<a data-guide="menu:/clients" style="position:fixed;left:0;top:100px;width:120px;height:36px">Clients</a>');
      await show.show('invite-client');
      await frames();
      expect(show.tour()?.steps[0].menu).toBeTrue();
      expect(bubble()?.textContent).toContain('Dans le menu, cliquez sur Clients.');
      await router.navigateByUrl('/clients');
      await frames();

      expect(show.tour()?.index).toBe(1);
    });

    it('opens the page itself when the menu is not on the screen (a phone)', async () => {
      await router.navigateByUrl('/chat');
      // The menu is there, but out of the screen (closed on a phone).
      put('<a data-guide="menu:/clients" style="position:fixed;left:-400px;top:100px;width:120px;height:36px">Clients</a>');
      await show.show('invite-client');
      await frames(900);
      expect(router.url).toBe('/clients');
      expect(show.tour()?.index).toBe(1);
    });

    it('for one client: the client\'s page on the right tab, without choosing the client', async () => {
      put('<a data-guide="menu:/clients" style="position:fixed;left:0;top:300px;width:80px;height:30px">Clients</a>');
      const navigate = spyOn(router, 'navigate').and.resolveTo(true);
      await show.show('assign-program', 'c42');
      expect(navigate).toHaveBeenCalledWith(['/clients/profil-client', 'c42'], { queryParams: { tab: 'workouts' } });
      expect(show.tour()?.steps[0].target).toBe('client.assign-workout');
    });

    it('Fenko\'s guide starts where the coach is, on Fenko\'s round (2026-12-29)', async () => {
      await router.navigateByUrl('/chat');
      put('<button data-guide="fenko.open" style="position:fixed;right:20px;top:10px;width:40px;height:40px">Fenko</button>');
      await show.show('ask-fenko');
      expect(router.url).toBe('/chat');
      expect(show.tour()?.steps[0].target).toBe('fenko.open');
    });

    it('a page outside the menu opens directly', async () => {
      await router.navigateByUrl('/chat');
      await show.show('profile-photo');
      expect(router.url).toBe('/configuration?tab=publicProfile');
      expect(show.tour()?.steps[0].target).toBe('profile.photo');
    });

    it('skips an optional button that does not come', async () => {
      await router.navigateByUrl('/clients');
      put('<a data-guide="menu:/clients" style="position:fixed;left:0;top:300px;width:80px;height:30px">Clients</a>');
      put('<button data-guide="clients.invite" style="position:fixed;left:200px;top:150px;width:140px;height:40px">Inviter</button>');
      await show.show('invite-client');
      show.tour.set({ ...show.tour()!, steps: [{ target: 'nothing.here', optional: true, text: { fr: 'x', en: 'x', ar: 'x' } }, ...show.tour()!.steps], index: 0 });
      await frames(1800);
      expect(show.tour()?.index).toBe(1);
    });

    it('a guide this space cannot do opens the list and says so', async () => {
      teamSpace.isTeamSpace.set(true);
      await show.show('invite-client');
      expect(show.tour()).toBeNull();
      expect(show.panelOpen()).toBeTrue();
      expect(show.notHere()).toBeTrue();
    });
  });

  describe('the figures of the admin (2026-12-29)', () => {
    let http: HttpTestingController;
    /** What the guide told the server, in order. */
    const sent = () => http.match((req) => req.url.endsWith('/api/show-me/events')).map((req) => {
      expect(req.request.method).toBe('POST');
      expect(req.request.headers.has('X-Skip-Toast')).toBeTrue();
      expect(req.request.headers.has('X-Skip-Loader')).toBeTrue();
      return req.request.body;
    });

    beforeEach(() => {
      http = TestBed.inject(HttpTestingController);
    });

    it('tells each step: the start with where it was opened, the steps, a button not found, the end', async () => {
      await router.navigateByUrl('/clients');
      put('<a data-guide="menu:/clients">Clients</a>');
      await show.show('invite-client', null, 'page');
      show.next();
      show.missing();
      show.goTo(5);
      show.quit(); // already over: nothing more
      const events = sent();
      expect(events.map((e: { event: string }) => e.event)).toEqual(['START', 'STEP', 'MISSING', 'DONE']);
      const run = events[0].run;
      expect(run).toMatch(/^[A-Za-z0-9-]{8,64}$/);
      expect(events.every((e: { run: string; guide: string; source: string }) => e.run === run && e.guide === 'invite-client' && e.source === 'page')).toBeTrue();
      expect(events[0]).toEqual(jasmine.objectContaining({ index: 0, steps: 3, step: 'clients.invite' }));
      expect(events[1]).toEqual(jasmine.objectContaining({ index: 1, step: show.guide('invite-client')!.steps[1].target }));
      expect(events[2]).toEqual(jasmine.objectContaining({ event: 'MISSING', index: 1 }));
      expect(events[3]).toEqual(jasmine.objectContaining({ index: 3, step: null }));
    });

    it('says when the coach closes it before the end, or starts another guide over it', async () => {
      await router.navigateByUrl('/clients');
      put('<a data-guide="menu:/clients">Clients</a>');
      put('<a data-guide="menu:/chat">Messages</a>');
      await show.show('invite-client');
      await show.show('send-message', null, 'fenko');
      show.quit();
      const events = sent();
      expect(events.map((e: { event: string; guide: string }) => `${e.event} ${e.guide}`)).toEqual([
        'START invite-client', 'CLOSE invite-client', 'START send-message', 'CLOSE send-message']);
      expect(events[0].source).toBe('list');
      expect(events[2].source).toBe('fenko');
      expect(events[0].run).not.toBe(events[2].run);
    });

    it('a guide this space cannot do sends nothing', async () => {
      teamSpace.isTeamSpace.set(true);
      await show.show('invite-client');
      expect(sent()).toEqual([]);
    });
  });

  describe('« Montre-moi comment » on an empty page (2026-12-29)', () => {
    const link = (el: HTMLElement) => el.querySelector<HTMLButtonElement>('.sm-hint');

    async function hint(guide: string): Promise<ComponentFixture<ShowMeHintComponent>> {
      const fixture = TestBed.createComponent(ShowMeHintComponent);
      fixture.componentInstance.guide = guide;
      fixture.detectChanges();
      await fixture.whenStable();
      await frames(20);
      fixture.detectChanges();
      return fixture;
    }

    it('starts the guide of the page from there, and hides while the guide is on screen', async () => {
      await router.navigateByUrl('/clients');
      put('<a data-guide="menu:/clients">Clients</a>');
      const fixture = await hint('invite-client');
      const button = link(fixture.nativeElement)!;
      expect(button).not.toBeNull();
      expect(button.title).toBe('Inviter un client');
      button.click();
      await fixture.whenStable();
      await frames(20);
      expect(show.tour()?.guide.id).toBe('invite-client');
      expect(show.tour()?.source).toBe('page');
      fixture.detectChanges();
      expect(link(fixture.nativeElement)).toBeNull();
      show.quit();
      fixture.detectChanges();
      expect(link(fixture.nativeElement)).not.toBeNull();
    });

    it('is not there when the guide cannot be done here (its page not in the menu, a team space)', async () => {
      expect(link((await hint('invite-client')).nativeElement)).toBeNull(); // no « Clients » in the menu
      put('<a data-guide="menu:/team">Équipe</a>');
      teamSpace.isTeamSpace.set(true);
      expect(link((await hint('add-team-member')).nativeElement)).toBeNull();
      expect(link((await hint('no-such-guide')).nativeElement)).toBeNull();
    });

    it('comes under the button of the shared empty block when it names a guide', async () => {
      put('<a data-guide="menu:/clients">Clients</a>');
      const fixture = TestBed.createComponent(EmptyStateComponent);
      fixture.componentInstance.title = 'EMPTY_CLIENTS_TITLE';
      fixture.componentInstance.actionLabel = 'ADD_CLIENT';
      fixture.componentInstance.guide = 'invite-client';
      fixture.detectChanges();
      await fixture.whenStable();
      await frames(20);
      fixture.detectChanges();
      expect(link(fixture.nativeElement)).not.toBeNull();
    });
  });
});
