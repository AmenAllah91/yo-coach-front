import { NavigationEnd, NavigationExtras, NavigationStart, Event as RouterEvent } from '@angular/router';
import { Subject } from 'rxjs';
import { BackNavigationService, canGoBackInApp, goBackInApp } from './back-navigation.service';

/** Équipe 2026-12-29: « Retour » goes back only to a page of this visit, otherwise to the page the caller gives. */
describe('BackNavigationService', () => {
  let events: Subject<RouterEvent>;
  let extras: NavigationExtras;
  let router: any;
  let location: jasmine.SpyObj<{ back: () => void }>;
  let service: BackNavigationService;
  let id = 0;

  /** A navigation of the router, from its start to its end. */
  const go = (url: string, options: { extras?: NavigationExtras; popstateTo?: number } = {}): number => {
    id += 1;
    extras = options.extras ?? {};
    const popstate = options.popstateTo !== undefined;
    events.next(new NavigationStart(id, url, popstate ? 'popstate' : 'imperative',
      popstate ? { navigationId: options.popstateTo! } : null));
    events.next(new NavigationEnd(id, url, url));
    return id;
  };

  beforeEach(() => {
    id = 0;
    events = new Subject<RouterEvent>();
    extras = {};
    router = {
      events,
      getCurrentNavigation: () => ({ extras }),
      lastSuccessfulNavigation: null,
      navigateByUrl: jasmine.createSpy('navigateByUrl').and.resolveTo(true),
    };
    location = jasmine.createSpyObj('Location', ['back']);
    service = new BackNavigationService(router, location as any);
  });

  afterEach(() => service.ngOnDestroy());

  it('opens the fallback on the first page of the visit (link of an e-mail, notification, reload)', () => {
    go('/clients/profil-client/1');
    service.back('/clients');
    expect(location.back).not.toHaveBeenCalled();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/clients');
    expect(canGoBackInApp()).toBeFalse();
  });

  it('goes back once a page of the visit is behind', () => {
    go('/coach-dashboard');
    go('/clients');
    expect(canGoBackInApp()).toBeTrue();
    goBackInApp('/coach-dashboard');
    expect(location.back).toHaveBeenCalledTimes(1);
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('counts no page for a replaced address or the same address', () => {
    go('/clients/profil-client/1');
    go('/clients/profil-client/1?tab=nutrition', { extras: { replaceUrl: true } });
    go('/clients/profil-client/1?tab=nutrition');
    expect(service.canGoBack).toBeFalse();
    service.back();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/');
  });

  it('knows where the browser back / forward buttons landed', () => {
    const first = go('/coach-dashboard');
    const second = go('/clients');
    go('/clients/profil-client/1');
    // Back to /clients (one page of the visit behind it), then to the first page.
    go('/clients', { popstateTo: second });
    expect(service.canGoBack).toBeTrue();
    go('/coach-dashboard', { popstateTo: first });
    expect(service.canGoBack).toBeFalse();
    // A page of before a reload: unknown, so the fallback.
    go('/forms', { popstateTo: 999 });
    expect(service.canGoBack).toBeFalse();
  });

  it('goes back as before when the app has not started it (page built by hand)', () => {
    service.ngOnDestroy();
    expect(canGoBackInApp()).toBeFalse();
    const back = spyOn(window.history, 'back');
    goBackInApp('/clients');
    expect(back).toHaveBeenCalled();
  });
});
