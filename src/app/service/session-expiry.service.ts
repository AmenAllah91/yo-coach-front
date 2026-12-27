import { Injectable, NgZone } from '@angular/core';
import { KeycloakEventType, KeycloakService } from 'keycloak-angular';
import { BehaviorSubject } from 'rxjs';
import { AuthService } from '../config/auth.service';
import { ToastService } from './toast.service';

/** What a refused sign-in (401) turned out to be. */
export type RefusalOutcome = 'renewed' | 'expired' | 'unknown';

/**
 * The end of the coach's session, shown once and clearly (2026-12-27).
 *
 * Before, a page left open (a pause, a computer asleep) kept asking the servers with a sign-in that Keycloak had ended:
 * every request was refused (401) and each refusal showed « Failed to retrieve data. », with nothing saying to sign in
 * again. Now a refusal first asks Keycloak for a new sign-in without a word to the coach; when Keycloak says the
 * session is over, one window says so, with a button that signs in again and comes back to the same page.
 */
@Injectable({ providedIn: 'root' })
export class SessionExpiryService {
  private readonly expiredSubject = new BehaviorSubject<boolean>(false);
  readonly expired$ = this.expiredSubject.asObservable();

  /** Watching only once the coach was signed in at the start: public pages (invitation, coach site) never are. */
  private watching = false;
  private renewing?: Promise<RefusalOutcome>;
  private reconnecting = false;

  constructor(
    private readonly keycloak: KeycloakService,
    private readonly auth: AuthService,
    private readonly toasts: ToastService,
    private readonly zone: NgZone,
  ) {}

  get expired(): boolean {
    return this.expiredSubject.value;
  }

  /** Called once Keycloak says the coach is signed in (initializeKeycloakAndSync). */
  start(): void {
    if (this.watching) return;
    this.watching = true;
    // keycloak-js empties the sign-in when Keycloak refuses to renew it (session over): whatever asked for the renewal
    // (a request, the messages connection), the window shows at once.
    this.keycloak.keycloakEvents$.subscribe(event => {
      if (event.type === KeycloakEventType.OnAuthLogout) this.markExpired();
    });
    // Back on the tab or online again (a computer that wakes up): checked before the page asks the servers anything.
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void this.check(); });
    window.addEventListener('online', () => void this.check());
  }

  /**
   * A YoCoach server refused the sign-in (401). « renewed »: a new sign-in was given, the request can be sent again;
   * « expired »: the session is over and the window shows (no error message); « unknown »: not signed in from the
   * start, or Keycloak could not be reached (network): the usual error message.
   */
  renewAfterRefusal(): Promise<RefusalOutcome> {
    if (!this.watching) return Promise.resolve('unknown');
    if (this.expired) return Promise.resolve('expired');
    // Many requests refused at the same moment: one renewal for all of them.
    this.renewing ??= this.forceRenewal().finally(() => { this.renewing = undefined; });
    return this.renewing;
  }

  /** The button of the window: Keycloak's sign-in page, then back to this very page (keycloak-js keeps the # route). */
  async reconnect(): Promise<void> {
    if (this.reconnecting) return;
    this.reconnecting = true;
    try {
      await this.auth.login(window.location.href); // leaves the page: only a failure comes back here
    } finally {
      this.reconnecting = false;
    }
  }

  private async forceRenewal(): Promise<RefusalOutcome> {
    const instance = this.keycloak.getKeycloakInstance();
    if (!instance) return 'unknown';
    if (!instance.refreshToken) {
      this.markExpired();
      return 'expired';
    }
    try {
      await instance.updateToken(-1); // -1: always a new one, the server refused the current one
      return 'renewed';
    } catch {
      // keycloak-js empties the refresh token only when Keycloak answers that the session is over (400);
      // a network error keeps it: that is not an end of session.
      if (!instance.refreshToken) {
        this.markExpired();
        return 'expired';
      }
      return 'unknown';
    }
  }

  private async check(): Promise<void> {
    if (!this.watching || this.expired) return;
    const instance = this.keycloak.getKeycloakInstance();
    if (!instance) return;
    if (!instance.refreshToken) {
      this.markExpired();
      return;
    }
    let stale = true;
    try { stale = instance.isTokenExpired(30); } catch { /* no token: renewed below */ }
    if (!stale) return;
    try {
      await instance.updateToken(30);
    } catch {
      if (!instance.refreshToken) this.markExpired();
    }
  }

  private markExpired(): void {
    if (!this.watching || this.expired) return;
    this.zone.run(() => {
      // The red messages already shown (« Failed to retrieve data. ») said nothing useful: the window replaces them.
      this.toasts.removeErrors();
      this.expiredSubject.next(true);
    });
  }
}
