import { KeycloakConfig } from 'keycloak-js';
import { KeycloakEventType, KeycloakService } from 'keycloak-angular';

/**
 * Signed in straight after the sign-up (2027-01-01).
 *
 * Before, the new account was sent to Keycloak's sign-in page (its name filled in) to type the password a second time.
 * Now the sign-up page asks Keycloak for the sign-in itself, with the name and the password just chosen (the
 * « password » grant of the front-app client, already allowed), then opens the next page signed in.
 *
 * That sign-in comes without Keycloak's cookie: it is kept for this tab (sessionStorage) and given to Keycloak at the
 * start of each page (initializeKeycloakAndSync), so that reloading the page keeps the account signed in. Keycloak's
 * usual limits still apply (30 min without activity, 10 h at most); sign-out empties it (clearSignedInData).
 */
export const SIGNUP_SESSION_KEY = 'yocoach.signupSession';

export interface SignupSession {
  token: string;
  refreshToken: string;
  idToken?: string;
}

type FetchLike = (url: string, init: RequestInit) => Promise<Pick<Response, 'ok' | 'json'>>;

/** Keycloak's sign-in with a name and a password; null when Keycloak refuses it or cannot be reached. */
export async function passwordSignIn(
  config: KeycloakConfig,
  username: string,
  password: string,
  fetchFn: FetchLike = (url, init) => fetch(url, init),
): Promise<SignupSession | null> {
  const base = (config.url ?? '').replace(/\/+$/, '');
  const url = `${base}/realms/${encodeURIComponent(config.realm)}/protocol/openid-connect/token`;
  const body = new URLSearchParams({
    grant_type: 'password',
    client_id: config.clientId,
    username,
    password,
    // The id token lets the sign-out end the session without Keycloak's « Do you want to log out? » page.
    scope: 'openid',
  });
  try {
    const response = await fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (!response.ok) return null;
    const data: any = await response.json();
    if (typeof data?.access_token !== 'string' || typeof data?.refresh_token !== 'string') return null;
    return {
      token: data.access_token,
      refreshToken: data.refresh_token,
      ...(typeof data.id_token === 'string' ? { idToken: data.id_token } : {}),
    };
  } catch {
    return null;
  }
}

/** False when the browser keeps nothing (private mode…): the sign-in page is used instead. */
export function saveSignupSession(session: SignupSession): boolean {
  try {
    sessionStorage.setItem(SIGNUP_SESSION_KEY, JSON.stringify(session));
    return true;
  } catch {
    return false;
  }
}

export function readSignupSession(): SignupSession | null {
  try {
    const raw = sessionStorage.getItem(SIGNUP_SESSION_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw);
    if (typeof value?.token !== 'string' || typeof value?.refreshToken !== 'string') return null;
    return {
      token: value.token,
      refreshToken: value.refreshToken,
      ...(typeof value.idToken === 'string' ? { idToken: value.idToken } : {}),
    };
  } catch {
    return null;
  }
}

export function clearSignupSession(): void {
  try {
    sessionStorage.removeItem(SIGNUP_SESSION_KEY);
  } catch {
    /* storage unavailable */
  }
}

/**
 * Called once Keycloak started with a kept sign-in. Signed in: the current sign-in is kept, and again after each renewal
 * (the old one no longer works once renewed). Not signed in (session over): nothing is kept any more.
 */
export function keepSignupSession(keycloak: KeycloakService, authenticated: boolean): void {
  const save = () => {
    const instance = keycloak.getKeycloakInstance();
    if (instance?.token && instance.refreshToken) {
      saveSignupSession({
        token: instance.token,
        refreshToken: instance.refreshToken,
        ...(instance.idToken ? { idToken: instance.idToken } : {}),
      });
    }
  };
  if (!authenticated) {
    clearSignupSession();
    return;
  }
  save();
  keycloak.keycloakEvents$.subscribe((event) => {
    if (event.type === KeycloakEventType.OnAuthRefreshSuccess || event.type === KeycloakEventType.OnAuthSuccess) save();
    if (event.type === KeycloakEventType.OnAuthLogout) clearSignupSession();
  });
}
