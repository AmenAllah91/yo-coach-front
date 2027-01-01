import {inject, Injectable} from '@angular/core';
import {KeycloakService} from 'keycloak-angular';
import {from, Observable} from 'rxjs';
import {jwtDecode} from "jwt-decode";
import {environment} from "@env/environment";
import { isPublicCoachHostname } from './public-coach-host';
import { TeamSpaceService } from '../service/team-space.service';
import { KEYCLOAK_CONFIG } from './keycloak-config';
import { clearSignedInData } from './signed-in-storage';
import { passwordSignIn, saveSignupSession } from './signup-session';

export interface AuthConfig {
  redirectUrlLogin: string;
  redirectUrlLogout: string;
}
@Injectable({
  providedIn: 'root'
})
export class AuthService {

  keycloak:KeycloakService = inject(KeycloakService);
  private loginInProgress?: Promise<void>;

  constructor() {
    const host = window.location.hostname;

    if (!isPublicCoachHostname(host)) {
      this.initUserInfo();
    } else {
      console.log('Public site detected → skip auth');
    }
  }

  private async initUserInfo() {
    const loggedIn = await this.keycloak.isLoggedIn();
    if (loggedIn) {
      await this.storeUserInfo();
    }
  }

  async storeUserInfo() {
    if (!this.isAuthEnabled()) return;

    try {
      // The Keycloak profile only completes names missing from the token (getCurrentUserDetails): it loads in
      // the background instead of delaying the start of the app.
      void this.keycloak.loadUserProfile().catch(() => undefined);
      const token = await this.keycloak.getToken();
      const decoded: any = jwtDecode(token);

      const username = decoded.preferred_username;
      // Team of coaches (TEAM-10): in a head coach's space the screens work as that coach (his id, coach roles),
      // as the server does; the person who acts stays in « actorId ».
      const userId = TeamSpaceService.storedOwnerId() ?? decoded.sub;
      const roles = TeamSpaceService.effectiveRoles(decoded.realm_access?.roles || []);

      sessionStorage.setItem('authToken', token);
      sessionStorage.setItem('username', username);
      sessionStorage.setItem('userId', userId);
      sessionStorage.setItem('actorId', decoded.sub);
      sessionStorage.setItem('roles', JSON.stringify(roles));

    } catch (err) {
      console.error('Failed to store user info', err);
    }
  }  public logout(): void {
    // 2026-12-25: the account's data is removed before leaving (shared computer: « Réglages » showed the previous
    // name and e-mail); kept again if Keycloak could not sign out.
    clearSignedInData();
    this.keycloak.logout(environment.apiUrl).catch(() => this.storeUserInfo());
  }

  login(redirectUri: string = window.location.origin, loginHint?: string): Promise<void> {
    if (this.loginInProgress) {
      return this.loginInProgress;
    }

    this.loginInProgress = this.ensureStarted().then(() => this.keycloak.login({ redirectUri, loginHint })).finally(() => {
      this.loginInProgress = undefined;
    });
    return this.loginInProgress;
  }

  /**
   * 2027-01-01: the account just created is signed in with the name and password just chosen, without Keycloak's
   * sign-in page (signup-session.ts); the next page loaded starts signed in. False: Keycloak refused it (an action
   * still asked of the account…) or could not be reached: the sign-in page is used, as before.
   */
  async signInAfterSignup(username: string, password: string): Promise<boolean> {
    const session = await passwordSignIn(KEYCLOAK_CONFIG, username, password);
    return !!session && saveSignupSession(session);
  }

  /**
   * Keycloak not started yet: a page opened without the sign-in check (the invitation door, keycloak-config.ts).
   * Started here, without any check, only to open the sign-in page.
   */
  private async ensureStarted(): Promise<void> {
    if (this.keycloak.getKeycloakInstance()) return;
    await this.keycloak.init({ config: KEYCLOAK_CONFIG, initOptions: { checkLoginIframe: false } });
  }

  async getToken(): Promise<string | null> {
    if (!this.isAuthEnabled()) return null;

    return await this.keycloak.getToken();
  }

  isLoggedIn():  boolean {
    return this.keycloak.isLoggedIn();
  }

  getUsername(): string {
    return this.keycloak.getKeycloakInstance()?.profile?.username as string;
  }

  async getCurrentUserDetails(): Promise<{
    id: string;
    username: string;
    firstName: string;
    lastName: string;
    email: string;
  } | null> {
    try {
      const token = await this.getToken();
      if (!token) return null;

      const decoded: any = jwtDecode(token);
      const profile: any = this.keycloak.getKeycloakInstance()?.profile || {};

      return {
        id: decoded.sub || '',
        username: decoded.preferred_username || profile.username || '',
        firstName: decoded.given_name || profile.firstName || '',
        lastName: decoded.family_name || profile.lastName || '',
        email: decoded.email || profile.email || '',
      };
    } catch (err) {
      console.error('Failed to load current user details', err);
      return null;
    }
  }

  public async getId(): Promise<string | null> {
    try {
      const token = await this.keycloak.getToken();
      if (!token) return null;

      const decoded: any = jwtDecode(token);
      return TeamSpaceService.storedOwnerId() ?? decoded.sub ?? null;
    } catch (err) {
      console.error('Failed to decode token for user ID', err);
      return null;
    }
  }
  getTokenExpirationDate(): number {
    return (this.keycloak.getKeycloakInstance().refreshTokenParsed as { exp: number })['exp'] as number;
  }

  refresh(): Observable<any> {
    return from(this.keycloak.getKeycloakInstance().updateToken(1800));
  }

  isExpired(): boolean {
    return this.keycloak.getKeycloakInstance().isTokenExpired();
  }

  public async extractUserName(): Promise<any> {
    try {
      const token = await this.getToken();
      const decodedToken = jwtDecode(token);
      const userName = decodedToken['preferred_username'];
      return userName;
    } catch (error) {
      console.error('Erreur lors de l’extraction des rôles:', error);
      return null;
    }
  }
  public async extractUserId(): Promise<any> {
    try {
      const token = await this.getToken();
      const decodedToken = jwtDecode(token);
      return TeamSpaceService.storedOwnerId() ?? decodedToken['sub'];
    } catch (error) {
      console.error('Erreur lors de l’extraction des rôles:', error);
      return null;
    }
  }
  /** Team of coaches (TEAM-10): the signed-in person, whatever the space (extractUserId gives the head coach). */
  public async actorId(): Promise<string | null> {
    try {
      const token = await this.getToken();
      return token ? (jwtDecode(token) as any).sub ?? null : null;
    } catch {
      return null;
    }
  }

  /** Team of coaches (TEAM-10): the roles of the token itself, never those of a team space. */
  public async realRoles(): Promise<string[]> {
    try {
      const token = await this.getToken();
      return token ? ((jwtDecode(token) as any).realm_access?.roles ?? []) : [];
    } catch {
      return [];
    }
  }

  public async extractRoles(): Promise<string[]> {
    try {
      const token = await this.getToken();
      const decodedToken = jwtDecode(token);
      const realmAccess = decodedToken['realm_access'];
      return TeamSpaceService.effectiveRoles(realmAccess && realmAccess['roles'] ? realmAccess['roles'] : []);
    } catch (error) {
      console.error('Erreur lors de l’extraction des rôles:', error);
      return [];
    }
  }
  public async updateToken(): Promise<boolean> {
    try {
      return await this.keycloak.updateToken(20);
    } catch (error) {
      console.error('Failed to refresh token', error);
      return false;
    }
  }


  private isAuthEnabled(): boolean {
    const host = window.location.hostname;
    return !isPublicCoachHostname(host);
  }
}
