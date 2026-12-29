import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { YoMateService } from 'app/service/yomate.service';
import { TeamSpaceService } from 'app/service/team-space.service';
import { FeatureSwitchService } from 'app/service/feature-switch.service';
import { ShowMeService } from './show-me.service';
import { ShowMePanelComponent } from './show-me-panel.component';
import { ShowMeTourComponent } from './show-me-tour.component';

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
    teamSpace = { isTeamSpace: signal(false) };
    fenko = { open: signal(false), available: signal(true), openChat: jasmine.createSpy('openChat') };
    await TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        provideRouter([
          { path: 'coach-dashboard', component: BlankComponent },
          { path: 'clients', component: BlankComponent },
          { path: 'chat', component: BlankComponent },
          { path: 'configuration', component: BlankComponent },
        ]),
        { provide: YoMateService, useValue: fenko },
        { provide: TeamSpaceService, useValue: { isTeamSpace: () => teamSpace.isTeamSpace() } },
        { provide: FeatureSwitchService, useValue: { isOn: () => true } },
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
});
