import { KeycloakConfig } from 'keycloak-js';

/** The Keycloak of YoCoach: one place for the start of the app and for a late start (AuthService.login). */
export const KEYCLOAK_CONFIG: KeycloakConfig = {
  url: 'https://login.yo-coach.app',
  realm: 'yo-coach',
  clientId: 'front-app',
};

/**
 * Pages opened without the « are you signed in? » check (2026-12-15). That check leaves the page for login.yo-coach.app
 * and comes back: the page loaded twice (two loaders, the logo twice). The invitation door is public: Keycloak only
 * starts when « Sign in » is clicked or on the sign-up page (AuthService.login).
 */
export function skipsSignInCheck(path: string): boolean {
  const clean = path.replace(/\/+$/, '');
  // 2026-12-24: also the pages of a coach's visitors (public site, contact form): they loaded twice too.
  return clean === '/invitation' || clean === '/site' || clean.startsWith('/contact/');
}
