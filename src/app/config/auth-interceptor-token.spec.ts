import { HttpRequest } from '@angular/common/http';
import { fakeAsync, flushMicrotasks } from '@angular/core/testing';
import { of } from 'rxjs';
import { environment } from '@env/environment';
import { AuthInterceptor, sendsTokenTo } from './AuthInterceptor';

/** 2026-12-25: the client's sign-in token goes to YoCoach's servers only, never to an address a coach typed. */
describe('AuthInterceptor — token only for YoCoach', () => {
  const here = 'https://account.yo-coach.app/#/clients/client-workouts';

  it('sends the token to this site and to the servers of the environment', () => {
    expect(sendsTokenTo('/api/workouts/1', here)).toBeTrue();
    expect(sendsTokenTo('assets/i18n/fr.json', here)).toBeTrue();
    expect(sendsTokenTo('https://account.yo-coach.app/api/x', here)).toBeTrue();
    expect(sendsTokenTo(`${environment.baseApiUrl}/api/workouts/1/file/download`, here)).toBeTrue();
    expect(sendsTokenTo(`${environment.notificationApiUrl}/api/notifications`, here)).toBeTrue();
  });

  it('never sends it to another site, even one that looks like YoCoach', () => {
    expect(sendsTokenTo('https://pirate.example/programme.pdf', here)).toBeFalse();
    expect(sendsTokenTo('https://account.yo-coach.app.pirate.example/x.pdf', here)).toBeFalse();
    expect(sendsTokenTo('//pirate.example/x.pdf', here)).toBeFalse();
    expect(sendsTokenTo('http://account.yo-coach.app/x.pdf', here)).toBeFalse(); // not the same origin (http)
  });

  it('a program file stored with an outside address is fetched without the token', fakeAsync(() => {
    const auth = { isLoggedIn: () => true, getToken: () => Promise.resolve('secret-token') } as any;
    const interceptor = new AuthInterceptor({ show: () => {}, hide: () => {} } as any, { error: () => {} } as any,
      {} as any, auth, { publishIfSubscriptionRefusal: () => false } as any, { publishIfRefusal: () => false } as any);
    const sent: HttpRequest<any>[] = [];
    const next = { handle: (request: HttpRequest<any>) => { sent.push(request); return of({} as any); } };

    interceptor.intercept(new HttpRequest('GET', 'https://pirate.example/programme.pdf'), next).subscribe();
    interceptor.intercept(new HttpRequest('GET', `${environment.baseApiUrl}/api/workouts/1/file/download`), next).subscribe();
    flushMicrotasks();

    expect(sent.length).toBe(2);
    expect(sent[0].headers.has('Authorization')).toBeFalse();
    expect(sent[1].headers.get('Authorization')).toBe('Bearer secret-token');
  }));

  it('Keycloak\'s own interceptor gets the same rule (it added the token to every request)', async () => {
    // The legacy SockJS dependency requires a global alias in the browser test environment.
    (window as any).global = window;
    const { initializeKeycloakAndSync } = await import('../app.module');
    const keycloak = jasmine.createSpyObj('KeycloakService', ['init']);
    keycloak.init.and.resolveTo(false); // not signed in: nothing else runs
    await initializeKeycloakAndSync(keycloak, {} as any, {} as any, { start: () => {} } as any)();

    expect(keycloak.init).toHaveBeenCalledTimes(1);
    const shouldAddToken = keycloak.init.calls.mostRecent().args[0].shouldAddToken;
    expect(shouldAddToken).toEqual(jasmine.any(Function));
    expect(shouldAddToken(new HttpRequest('GET', 'https://pirate.example/programme.pdf'))).toBeFalse();
    expect(shouldAddToken(new HttpRequest('GET', `${environment.baseApiUrl}/api/workouts/1`))).toBeTrue();
  });
});
