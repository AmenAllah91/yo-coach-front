import { Subject } from 'rxjs';
import { KeycloakEventType } from 'keycloak-angular';
import {
  SIGNUP_SESSION_KEY, clearSignupSession, keepSignupSession, passwordSignIn, readSignupSession, saveSignupSession,
} from './signup-session';
import { clearSignedInData } from './signed-in-storage';

/** 2027-01-01: after the sign-up the account is signed in at once, without Keycloak's sign-in page. */
describe('signed in straight after the sign-up', () => {
  const config = { url: 'https://login.example/', realm: 'yo-coach', clientId: 'front-app' };

  afterEach(() => sessionStorage.removeItem(SIGNUP_SESSION_KEY));

  it('asks Keycloak for the sign-in with the name and password chosen', async () => {
    const fetchFn = jasmine.createSpy('fetch').and.resolveTo({
      ok: true,
      json: () => Promise.resolve({ access_token: 'A', refresh_token: 'R', id_token: 'I', token_type: 'Bearer' }),
    });

    const session = await passwordSignIn(config, 'julie', 'a long pass & more', fetchFn);

    expect(session).toEqual({ token: 'A', refreshToken: 'R', idToken: 'I' });
    const [url, init] = fetchFn.calls.mostRecent().args;
    expect(url).toBe('https://login.example/realms/yo-coach/protocol/openid-connect/token');
    expect(init.method).toBe('POST');
    const sent = new URLSearchParams(init.body);
    expect(sent.get('grant_type')).toBe('password');
    expect(sent.get('client_id')).toBe('front-app');
    expect(sent.get('username')).toBe('julie');
    expect(sent.get('password')).toBe('a long pass & more');
    expect(sent.get('scope')).toBe('openid');
  });

  it('a refusal or no network gives nothing (the sign-in page is used)', async () => {
    const refused = jasmine.createSpy('fetch').and.resolveTo({ ok: false, json: () => Promise.resolve({ error: 'invalid_grant' }) });
    expect(await passwordSignIn(config, 'julie', 'x', refused)).toBeNull();

    const offline = jasmine.createSpy('fetch').and.rejectWith(new TypeError('Failed to fetch'));
    expect(await passwordSignIn(config, 'julie', 'x', offline)).toBeNull();

    const odd = jasmine.createSpy('fetch').and.resolveTo({ ok: true, json: () => Promise.resolve({}) });
    expect(await passwordSignIn(config, 'julie', 'x', odd)).toBeNull();
  });

  it('is kept for the tab, and goes at sign-out', () => {
    expect(readSignupSession()).toBeNull();
    expect(saveSignupSession({ token: 'A', refreshToken: 'R', idToken: 'I' })).toBeTrue();
    expect(readSignupSession()).toEqual({ token: 'A', refreshToken: 'R', idToken: 'I' });

    clearSignedInData();
    expect(readSignupSession()).toBeNull();

    sessionStorage.setItem(SIGNUP_SESSION_KEY, '{not json');
    expect(readSignupSession()).toBeNull();
    clearSignupSession();
    expect(sessionStorage.getItem(SIGNUP_SESSION_KEY)).toBeNull();
  });

  it('follows each renewal, and is forgotten when the session is over', () => {
    const events = new Subject<any>();
    const instance: any = { token: 'A2', refreshToken: 'R2', idToken: 'I2' };
    const keycloak: any = { keycloakEvents$: events, getKeycloakInstance: () => instance };
    saveSignupSession({ token: 'A', refreshToken: 'R' });

    keepSignupSession(keycloak, true);
    expect(readSignupSession()).toEqual({ token: 'A2', refreshToken: 'R2', idToken: 'I2' });

    instance.token = 'A3';
    instance.refreshToken = 'R3';
    events.next({ type: KeycloakEventType.OnAuthRefreshSuccess });
    expect(readSignupSession()).toEqual({ token: 'A3', refreshToken: 'R3', idToken: 'I2' });

    events.next({ type: KeycloakEventType.OnAuthLogout });
    expect(readSignupSession()).toBeNull();

    saveSignupSession({ token: 'A', refreshToken: 'R' });
    keepSignupSession({ keycloakEvents$: new Subject(), getKeycloakInstance: () => ({}) } as any, false);
    expect(readSignupSession()).toBeNull();
  });

  it('the start of the app gives the kept sign-in to Keycloak', async () => {
    // The legacy SockJS dependency requires a global alias in the browser test environment.
    (window as any).global = window;
    const { initializeKeycloakAndSync } = await import('../app.module');
    const keycloak = jasmine.createSpyObj('KeycloakService', ['init', 'getKeycloakInstance']);
    keycloak.init.and.resolveTo(false); // session over: nothing else runs
    keycloak.keycloakEvents$ = new Subject();

    await initializeKeycloakAndSync(keycloak, {} as any, {} as any, { start: () => {} } as any)();
    expect(keycloak.init.calls.mostRecent().args[0].initOptions.token).toBeUndefined();

    saveSignupSession({ token: 'A', refreshToken: 'R', idToken: 'I' });
    await initializeKeycloakAndSync(keycloak, {} as any, {} as any, { start: () => {} } as any)();
    const options = keycloak.init.calls.mostRecent().args[0].initOptions;
    expect(options).toEqual(jasmine.objectContaining({
      onLoad: 'check-sso', checkLoginIframe: false, token: 'A', refreshToken: 'R', idToken: 'I',
    }));
    expect(readSignupSession()).withContext('Keycloak said the session is over').toBeNull();
  });
});
