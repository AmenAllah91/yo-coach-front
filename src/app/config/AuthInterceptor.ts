import { CoachingAccessService } from '../service/coaching-access.service';
import { AccountAccessService } from '../service/account-access.service';
import { Injectable, Injector } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import {
  HttpEvent,
  HttpHandler,
  HttpInterceptor,
  HttpRequest,
  HttpResponse
} from '@angular/common/http';
import { LoaderService } from '../service/loader.service';
import { ToastService } from '../service/toast.service';
import { SubscriptionNoticeService } from '../service/subscription-notice.service';
import { Observable, from, switchMap, catchError, finalize, throwError, tap } from 'rxjs';
import { AuthService } from './auth.service';
import { TeamSpaceService } from '../service/team-space.service';
import { TeamRightsWatchService } from '../service/team-rights-watch.service';
import { SessionExpiryService } from '../service/session-expiry.service';
import { ConnectionStatusService } from '../service/connection-status.service';
import { environment } from '@env/environment';
import { BACKGROUND_HEADER, isBackgroundMoment } from '../service/presence-activity';

/** Team of coaches (TEAM-10): the refusals of the team filter, in the language of the app (English if not loaded). */
const TEAM_REFUSALS: Record<string, [string, string]> = {
  TEAM_CLIENT_OUT_OF_SCOPE: ['COACH_TEAM_REFUSED_SCOPE', 'This client is not in your scope.'],
  TEAM_ACCESS_UNAVAILABLE: ['COACH_TEAM_REFUSED_UNAVAILABLE', 'You no longer have access to this team.'],
  TEAM_SPACE_REQUIRED: ['COACH_TEAM_REFUSED_SPACE', 'Choose the team you work in.'],
  TEAM_MODULE_READ_ONLY: ['COACH_TEAM_REFUSED_READ_ONLY', 'You have read-only access to this module.'],
  TEAM_LIBRARY_READ_ONLY: ['TEAM_LIBRARY.REFUSED', 'This template belongs to the team: duplicate it to change your copy.'],
  TEAM_LIBRARY_DELETE_DENIED: ['TEAM_LIBRARY.DELETE_REFUSED', 'Only the head coach or the person who created it can delete it.'],
  TEAM_ACCESS_DENIED: ['COACH_TEAM_REFUSED', 'Access not granted by the head coach.'],
};

/**
 * 2026-12-30: the refusals of the file service (directly, or passed on by the YoCoach server), each with its own message
 * (group UPLOAD_REFUSED) instead of « Failed to submit data. ».
 */
const UPLOAD_REFUSALS: Record<string, string> = {
  FILE_TOO_LARGE: 'This file is too large.',
  VIDEO_TOO_LARGE: 'This video is too large (100 MB at most).',
  FILE_TYPE_NOT_ALLOWED: 'This kind of file cannot be sent here.',
  DAILY_UPLOAD_LIMIT: 'You sent many files today. Try again tomorrow.',
  SERVICE_DAILY_LIMIT: 'Sending files is paused for today. Try again tomorrow.',
  STORAGE_LIMIT: 'Your storage space is full. Delete files you no longer need.',
};

/** 2026-12-30: the other limits of the server (invitations, calls), each with its own message (group LIMIT_REFUSED). */
const LIMIT_REFUSALS: Record<string, string> = {
  INVITATION_DAILY_LIMIT: 'You sent many invitations today. Try again tomorrow.',
  INVITATION_RESEND_LIMIT: 'This invitation was sent again many times today. Try again tomorrow.',
  INVITATION_PLATFORM_LIMIT: 'Invitations are paused for today. Try again tomorrow.',
  CALL_FULL: 'This call is full.',
  CALL_TOO_LONG: 'This call reached its longest length. Start a new call.',
};

/** The code of a refused invitation or call (429, 409), null otherwise. */
export function limitRefusal(error: any): string | null {
  if (![409, 429].includes(error?.status)) return null;
  const code = String(error?.error?.code ?? '');
  return code in LIMIT_REFUSALS ? code : null;
}

/** The code of a refused upload (413, 415, 429), the body read as JSON even when it came as text; null otherwise. */
export function uploadRefusal(error: any): string | null {
  if (![413, 415, 429].includes(error?.status)) return null;
  let body = error?.error;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = null; }
  }
  const code = String(body?.code ?? '');
  if (code in UPLOAD_REFUSALS) return code;
  return error.status === 413 ? 'FILE_TOO_LARGE' : null; // refused before the server (no code): too big all the same
}

/** The translated error message of each method (src/assets/i18n, group HTTP_ERROR). */
const HTTP_ERROR_KEYS: Record<string, string> = {
  GET: 'HTTP_ERROR.LOAD',
  POST: 'HTTP_ERROR.SEND',
  PUT: 'HTTP_ERROR.UPDATE',
  DELETE: 'HTTP_ERROR.DELETE',
};

/**
 * The servers that receive the sign-in token (2026-12-25): this site and the YoCoach servers named in the environment
 * (API, notifications, files, sign-in). Before, the token was added to every request: a program file whose address a
 * coach had set to another site (fileUrl) sent the client's token there.
 */
function trustedOrigins(): Set<string> {
  const origins = new Set<string>();
  for (const value of Object.values(environment as Record<string, unknown>)) {
    if (typeof value !== 'string' || !/^https?:\/\//i.test(value)) continue;
    try { origins.add(new URL(value).origin); } catch { /* not an address */ }
  }
  return origins;
}

/** True for a relative address, this site, or a YoCoach server; never another site. */
export function sendsTokenTo(url: string, here: string = window.location.href): boolean {
  let target: URL;
  try { target = new URL(url, here); } catch { return false; }
  if (target.origin === new URL(here).origin) return true;
  return trustedOrigins().has(target.origin);
}

@Injectable()
export class AuthInterceptor implements HttpInterceptor {

  private errorMessageMapping = {
    GET: 'Failed to retrieve data.',
    POST: 'Failed to submit data.',
    PUT: 'Failed to update data.',
    DELETE: 'Failed to delete data.'
  };

  constructor(
    private loaderService: LoaderService,
    private toastService: ToastService,
    private coachingAccess: CoachingAccessService,
    private authService: AuthService,
    private subscriptionNotices: SubscriptionNoticeService,
    private accountAccess: AccountAccessService,
    // Optional: tests build the interceptor by hand (no translation, English message).
    private injector?: Injector,
    // Optional for the same reason: without it a 401 keeps its usual error message.
    private sessionExpiry?: SessionExpiryService,
    // Optional too: without it, no Internet or a server away keeps the usual error message.
    private connection?: ConnectionStatusService,
  ) {}

  intercept(req: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    const skipToast = req.headers.has('X-Skip-Toast');
    const skipLoader = req.headers.has('X-Skip-Loader');

    let cleanReq = req;

    // Team of coaches (TEAM-10): in a head coach's space every call to the coach API names it.
    const teamOwner = TeamSpaceService.storedOwnerId();
    if (teamOwner && environment.baseApiUrl && req.url.startsWith(environment.baseApiUrl) && !req.headers.has('X-Team-Owner')) {
      cleanReq = cleanReq.clone({ setHeaders: { 'X-Team-Owner': teamOwner } });
    }
    // Activité des coachs (2026-12-28): a request sent while nobody uses the page is not counted as a visit.
    if (environment.baseApiUrl && req.url.startsWith(environment.baseApiUrl) && isBackgroundMoment()) {
      cleanReq = cleanReq.clone({ setHeaders: { [BACKGROUND_HEADER]: '1' } });
    }

    if (skipToast || skipLoader) {
      cleanReq = cleanReq.clone({
        headers: cleanReq.headers
          .delete('X-Skip-Toast')
          .delete('X-Skip-Loader')
      });
    }

    if (!skipLoader) {
      this.loaderService.show();
    }

    const report = (error: any, request: HttpRequest<any>): Observable<never> => {
      if(this.accountAccess.publishIfRefusal(error.error)) return throwError(()=>error);
      // Team of coaches (TEAM-10): a refusal of the head coach's settings is explained, not a technical error.
      const teamCode = error.status === 403 ? String(error.error?.code ?? '') : '';
      // Équipe 2026-12-29: a refusal of the team filter may mean new rights: they are read again at once.
      if (teamCode.startsWith('TEAM_') && teamOwner) this.injector?.get(TeamRightsWatchService, null)?.afterRefusal();
      if (teamCode.startsWith('TEAM_') && !skipToast) {
        this.toastService.error(this.teamRefusal(teamCode));
        return throwError(() => error);
      }
      if (error.error?.code === 'CLIENT_ARCHIVED') {
        void this.coachingAccess.markClientArchived();
      }
      const refusedUpload = uploadRefusal(error);
      if (refusedUpload) {
        if (!skipToast) this.toastService.error(this.uploadRefusalText(refusedUpload));
        return throwError(() => error);
      }
      const refusedLimit = limitRefusal(error);
      if (refusedLimit) {
        if (!skipToast) this.toastService.error(this.limitRefusalText(refusedLimit));
        return throwError(() => error);
      }
      // SUB-29: subscription refusals get a clear message with the right button, not a technical error.
      if (this.subscriptionNotices.publishIfSubscriptionRefusal(error.error)
          || error.error?.code === 'COACH_CLIENT_LIMIT_REACHED') { // shown by the invitation page
        return throwError(() => error);
      }
      if (error.status === 403 && (error.error?.code === 'CLIENT_ARCHIVED' || String(typeof error.error === 'string' ? error.error : error.error?.detail || error.error?.message || '').includes('This client is archived'))) {
        // In the coach's language (it was always in English), 2026-12-23.
        const notice = this.injector?.get(TranslateService, null)?.instant('ARCHIVED_CLIENT_NOTICE');
        this.toastService.error(notice && notice !== 'ARCHIVED_CLIENT_NOTICE' ? notice : 'This client is archived. Reactivate the client to continue coaching.');
      } else if (!this.isToastExcluded(request.url) && !skipToast && !this.isMissingRoute(error)) {
        this.showErrorToast(request.method);
      }

      return throwError(() => error);
    };

    // The coach's session (2026-12-27): a sign-in refused by a YoCoach server (401) is renewed without a word and the
    // request sent again, once. When Keycloak says the session is over, the « session expired » window shows
    // (SessionExpiryService) instead of a « Failed to retrieve data. » for every request of the page.
    const send = (request: HttpRequest<any>, retried: boolean): Observable<HttpEvent<any>> => next.handle(request).pipe(
      // An answer of the coach API ends the « YoCoach is not responding » banner (ConnectionStatusService).
      tap(event => { if (event instanceof HttpResponse) this.connection?.answered(request.url); }),
      catchError(error => {
        if (error?.status === 401 && this.sessionExpiry && sendsTokenTo(request.url)) {
          if (this.sessionExpiry.expired) return throwError(() => error);
          if (!retried) {
            return from(this.sessionExpiry.renewAfterRefusal()).pipe(switchMap(outcome => {
              if (outcome === 'renewed') {
                return from(this.authService.getToken()).pipe(switchMap(token =>
                  send(token ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : request, true)));
              }
              return outcome === 'expired' ? throwError(() => error) : report(error, request);
            }));
          }
        }
        // No Internet or YoCoach out of reach (2026-12-27): one banner says it, not a red message per request.
        if (this.connection?.explains(error, request.url)) return throwError(() => error);
        return report(error, request);
      }),
    );

    const handle = (request: HttpRequest<any>) => send(request, false).pipe(
      finalize(() => {
        if (!skipLoader) {
          this.loaderService.hide();
        }
      })
    );

    if (this.authService.isLoggedIn() && sendsTokenTo(cleanReq.url)) {
      return from(this.authService.getToken()).pipe(
        switchMap(token => {
          const authReq = token
            ? cleanReq.clone({
              setHeaders: {
                Authorization: `Bearer ${token}`
              }
            })
            : cleanReq;

          return handle(authReq);
        })
      );
    }

    return handle(cleanReq);
  }

  private limitRefusalText(code: string): string {
    const key = 'LIMIT_REFUSED.' + code;
    const text = this.injector?.get(TranslateService, null)?.instant(key);
    return text && text !== key ? text : LIMIT_REFUSALS[code];
  }

  private uploadRefusalText(code: string): string {
    const key = 'UPLOAD_REFUSED.' + code;
    const text = this.injector?.get(TranslateService, null)?.instant(key);
    return text && text !== key ? text : UPLOAD_REFUSALS[code];
  }

  private teamRefusal(code: string): string {
    const [key, fallback] = TEAM_REFUSALS[code] ?? TEAM_REFUSALS['TEAM_ACCESS_DENIED'];
    // Read at the time of the toast: TranslateService loads its files through HttpClient, which needs this interceptor.
    const text = this.injector?.get(TranslateService, null)?.instant(key);
    return text && text !== key ? text : fallback;
  }

  private showErrorToast(method: string): void {
    const message =
      this.errorMessageMapping[
        method as keyof typeof this.errorMessageMapping
        ];

    if (!message) {
      return;
    }

    // In the coach's language (2026-12-27; it was always in English); English when the translations are not loaded.
    const key = HTTP_ERROR_KEYS[method];
    const text = key ? this.injector?.get(TranslateService, null)?.instant(key) : undefined;
    this.toastService.error(text && text !== key ? text : message);
  }

  /**
   * The server does not know this address (a feature not deployed there yet): Spring's default 404
   * ({timestamp, status, error: 'Not Found', path}) or a proxy page/empty body. Silent: the user can do nothing.
   * A 404 the application sends itself ("client not found"...) carries its own message and keeps its toast.
   */
  private isMissingRoute(error: any): boolean {
    if (error?.status !== 404) return false;
    const body = error.error;
    if (body == null || body === '') return true;
    if (typeof body === 'string') return /^\s*</.test(body);
    return body.error === 'Not Found' && !!body.path && !!body.timestamp && !body.code;
  }

  private isToastExcluded(url: string): boolean {
    return (
      url.includes('/chat') ||
      url.includes('/api/notifications') ||
      url.includes('/ws') ||
      url.includes('/sync') ||
      url.includes('/token') ||
      url.includes('UNSAVED')
    );
  }
}
