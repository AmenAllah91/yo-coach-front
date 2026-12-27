import { Injectable, Injector, NgZone } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import { environment } from '@env/environment';
import { ToastService } from './toast.service';

/** What keeps the page from reaching YoCoach: no Internet, or YoCoach not answering (an update, an outage). */
export type ConnectionProblem = 'offline' | 'unreachable';

/** True for a request to the coach API (environment.baseApiUrl), the server every page depends on. */
export function isMainApi(url: string, here: string = window.location.href): boolean {
  const base = environment.baseApiUrl;
  if (!base) return false;
  try {
    return new URL(url, here).href.startsWith(new URL(base, here).href);
  } catch {
    return false;
  }
}

/**
 * No Internet or YoCoach out of reach (2026-12-27): one banner that says so, instead of a red
 * « Failed to retrieve data. » per request. It goes by itself when the connection is back (Internet back, or the
 * coach API answers again, at the latest with the 30 s account check), with « Reload the page » when a request
 * failed meanwhile. Only once the coach is signed in: the public pages keep their usual messages.
 */
@Injectable({ providedIn: 'root' })
export class ConnectionStatusService {
  private readonly problemSubject = new BehaviorSubject<ConnectionProblem | null>(null);
  readonly problem$ = this.problemSubject.asObservable();
  private watching = false;
  /** A request failed during the outage: once it is over, the coach may reload the page to see what did not load. */
  private missed = false;

  constructor(
    private readonly toasts: ToastService,
    private readonly zone: NgZone,
    // TranslateService is read when needed: it loads its files through HttpClient, which needs the interceptor.
    private readonly injector: Injector,
  ) {}

  get problem(): ConnectionProblem | null {
    return this.problemSubject.value;
  }

  /** Called once Keycloak says the coach is signed in (initializeKeycloakAndSync). */
  start(): void {
    if (this.watching) return;
    this.watching = true;
    window.addEventListener('offline', () => this.zone.run(() => this.show('offline')));
    window.addEventListener('online', () => this.zone.run(() => { if (this.problem === 'offline') this.over(); }));
    if (!navigator.onLine) this.show('offline');
  }

  /** A failed request: true when the banner explains it (then no red message for this request). */
  explains(error: any, url: string): boolean {
    if (!this.watching) return false;
    const status = error?.status;
    if (status === 0 && !navigator.onLine) {
      this.show('offline');
      this.missed = true;
      return true;
    }
    // No answer at all (0: the proxy's 502 page has no CORS header) or the proxy saying the API is away.
    if (isMainApi(url) && (status === 0 || status === 502 || status === 503 || status === 504)) {
      if (this.problem !== 'offline') this.show('unreachable');
      this.missed = true;
      return true;
    }
    // Another YoCoach server out of reach during the same outage: the banner already says it.
    if (status === 0 && this.problem) {
      this.missed = true;
      return true;
    }
    return false;
  }

  /** The coach API answered: it is reachable again. */
  answered(url: string): void {
    if (this.problem === 'unreachable' && isMainApi(url)) this.over();
  }

  private show(problem: ConnectionProblem): void {
    if (!this.watching || this.problem === problem) return;
    // The red messages already shown said nothing useful: the banner replaces them.
    this.toasts.removeErrors();
    this.problemSubject.next(problem);
  }

  private over(): void {
    const missed = this.missed;
    this.missed = false;
    this.problemSubject.next(null);
    if (!missed) return;
    this.toasts.show({
      type: 'success',
      icon: 'fa-wifi',
      title: this.text('CONNECTION_BACK', 'Your connection is back.'),
      message: this.text('CONNECTION_BACK_HINT', 'Reload the page to show what could not load.'),
      duration: 12000,
      actions: [{ label: this.text('CONNECTION_RELOAD', 'Reload the page'), icon: 'fa-redo', run: () => window.location.reload() }],
    });
  }

  private text(key: string, fallback: string): string {
    const value = this.injector.get(TranslateService, null)?.instant(key);
    return value && value !== key ? value : fallback;
  }
}
