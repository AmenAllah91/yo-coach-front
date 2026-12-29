import { TestBed } from '@angular/core/testing';
import { KeycloakService } from 'keycloak-angular';
import { environment } from '@env/environment';
import { TeamSpaceService } from '../service/team-space.service';
import { AuthService } from './auth.service';
import { SIGNED_IN_LOCAL_KEYS, clearSignedInData } from './signed-in-storage';

/**
 * Audit client 2026-12-25: on a shared computer, « Réglages » showed the name and the e-mail of the account signed out
 * before. The test keeps what the browser held before it and puts it back.
 */
describe('Sign-out removes the account kept in the browser', () => {
  const device = { lang: 'ar', 'yc-theme-mode': 'dark', sidebarPinned: 'true' };
  let savedLocal: [string, string][];
  let savedSession: [string, string][];

  const entries = (storage: Storage): [string, string][] =>
    Array.from({ length: storage.length }, (_, i) => storage.key(i)!).map((key) => [key, storage.getItem(key)!]);
  const restore = (storage: Storage, saved: [string, string][]) => {
    storage.clear();
    saved.forEach(([key, value]) => storage.setItem(key, value));
  };

  const signedIn = () => {
    Object.entries(device).forEach(([key, value]) => localStorage.setItem(key, value));
    localStorage.setItem('firstName', 'Amira');
    localStorage.setItem('lastName', 'Ben Salah');
    localStorage.setItem('email', 'amira@example.com');
    localStorage.setItem('coach-settings-config-cache', '{"publicProfile":{"displayName":"Amira"}}');
    // Équipe 2026-12-29: the settings kept for a head coach's space go too.
    localStorage.setItem('coach-settings-config-cache:head-coach', '{"publicProfile":{"displayName":"Karim"}}');
    localStorage.setItem('yc.teamOwnerId', 'head-coach');
    sessionStorage.setItem('userId', 'user-1');
    sessionStorage.setItem('username', 'amira');
    sessionStorage.setItem('roles', '["ROLE_CLIENT"]');
  };

  const expectSignedOut = () => {
    for (const key of [...SIGNED_IN_LOCAL_KEYS, 'coach-settings-config-cache:head-coach', 'yc.teamOwnerId']) {
      expect(localStorage.getItem(key)).withContext(key).toBeNull();
    }
    for (const key of ['userId', 'username', 'roles']) {
      expect(sessionStorage.getItem(key)).withContext(key).toBeNull();
    }
    Object.entries(device).forEach(([key, value]) => expect(localStorage.getItem(key)).withContext(key).toBe(value));
  };

  beforeEach(() => {
    savedLocal = entries(localStorage);
    savedSession = entries(sessionStorage);
  });

  afterEach(() => {
    restore(localStorage, savedLocal);
    restore(sessionStorage, savedSession);
    TeamSpaceService.resetTabForTests();
  });

  it('removes the names, the e-mail, the cached settings and the session, keeps language and light / dark mode', () => {
    signedIn();
    clearSignedInData();
    expectSignedOut();
  });

  it('is done by « Se déconnecter » before Keycloak signs out', async () => {
    const keycloak = jasmine.createSpyObj<KeycloakService>('KeycloakService', ['isLoggedIn', 'logout']);
    keycloak.isLoggedIn.and.returnValue(false);
    let seenAtLogout: string | null = 'not called';
    keycloak.logout.and.callFake(() => {
      seenAtLogout = localStorage.getItem('email');
      return Promise.resolve();
    });
    TestBed.configureTestingModule({ providers: [{ provide: KeycloakService, useValue: keycloak }] });
    const auth = TestBed.inject(AuthService);

    signedIn();
    auth.logout();
    await Promise.resolve();

    expect(keycloak.logout).toHaveBeenCalledWith(environment.apiUrl);
    expect(seenAtLogout).toBeNull();
    expectSignedOut();
  });
});
