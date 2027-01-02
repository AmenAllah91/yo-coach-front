import { NgZone } from '@angular/core';
import { fakeAsync, flushMicrotasks } from '@angular/core/testing';
import { KeycloakEventType } from 'keycloak-angular';
import { Subject } from 'rxjs';
import { SessionExpiryService } from './session-expiry.service';

/** 2026-12-27: the end of the coach's session shows one clear window, not an error per request. */
describe('SessionExpiryService', () => {
  let events: Subject<any>;
  let instance: any;
  let auth: jasmine.SpyObj<any>;
  let toasts: jasmine.SpyObj<any>;
  let service: SessionExpiryService;

  const zone = { run: (fn: () => any) => fn() } as unknown as NgZone;

  beforeEach(() => {
    events = new Subject();
    instance = {
      refreshToken: 'refresh',
      updateToken: jasmine.createSpy('updateToken').and.resolveTo(true),
      isTokenExpired: jasmine.createSpy('isTokenExpired').and.returnValue(false),
    };
    const keycloak = { keycloakEvents$: events, getKeycloakInstance: () => instance } as any;
    auth = jasmine.createSpyObj('AuthService', ['login']);
    auth.login.and.returnValue(new Promise(() => {})); // the browser leaves for the sign-in page
    toasts = jasmine.createSpyObj('ToastService', ['removeErrors']);
    service = new SessionExpiryService(keycloak, auth, toasts, zone);
  });

  it('does nothing before the coach was signed in (public pages): the usual error message stays', async () => {
    expect(await service.renewAfterRefusal()).toBe('unknown');
    expect(instance.updateToken).not.toHaveBeenCalled();
  });

  it('a refused sign-in is renewed without a word when Keycloak still knows the session', async () => {
    service.start();
    expect(await service.renewAfterRefusal()).toBe('renewed');
    expect(instance.updateToken).toHaveBeenCalledWith(-1);
    expect(service.expired).toBeFalse();
  });

  it('the session is over (Keycloak empties the sign-in): the window shows and the red messages go', async () => {
    service.start();
    instance.updateToken.and.callFake(() => { instance.refreshToken = undefined; return Promise.reject(true); });
    let shown = false;
    service.expired$.subscribe(value => shown = value);

    expect(await service.renewAfterRefusal()).toBe('expired');
    expect(shown).toBeTrue();
    expect(toasts.removeErrors).toHaveBeenCalledTimes(1);
    // The next refusals are silent, without asking Keycloak again.
    expect(await service.renewAfterRefusal()).toBe('expired');
    expect(instance.updateToken).toHaveBeenCalledTimes(1);
  });

  it('no network to reach Keycloak is not an end of session', async () => {
    service.start();
    instance.updateToken.and.rejectWith(true); // the refresh token is kept
    expect(await service.renewAfterRefusal()).toBe('unknown');
    expect(service.expired).toBeFalse();
  });

  it('many requests refused at once: one renewal for all', fakeAsync(() => {
    service.start();
    const outcomes: string[] = [];
    for (let i = 0; i < 5; i++) void service.renewAfterRefusal().then(outcome => outcomes.push(outcome));
    flushMicrotasks();
    expect(instance.updateToken).toHaveBeenCalledTimes(1);
    expect(outcomes).toEqual(['renewed', 'renewed', 'renewed', 'renewed', 'renewed']);
  }));

  it('Keycloak ending the session on any renewal (a request, the messages) shows the window at once', () => {
    service.start();
    events.next({ type: KeycloakEventType.OnAuthLogout });
    expect(service.expired).toBeTrue();
  });

  it('back on the tab after a long pause: checked before the page asks anything', fakeAsync(() => {
    service.start();
    instance.isTokenExpired.and.returnValue(true);
    instance.updateToken.and.callFake(() => { instance.refreshToken = undefined; return Promise.reject(true); });
    document.dispatchEvent(new Event('visibilitychange'));
    flushMicrotasks();
    expect(instance.updateToken).toHaveBeenCalledWith(30);
    expect(service.expired).toBeTrue();
  }));

  it('back on the tab with a valid sign-in: nothing asked', fakeAsync(() => {
    service.start();
    document.dispatchEvent(new Event('visibilitychange'));
    flushMicrotasks();
    expect(instance.updateToken).not.toHaveBeenCalled();
    expect(service.expired).toBeFalse();
  }));

  it('« Sign in again » opens the sign-in page and comes back to this very page, once', () => {
    void service.reconnect();
    void service.reconnect();
    expect(auth.login).toHaveBeenCalledOnceWith(window.location.href);
  });
});
