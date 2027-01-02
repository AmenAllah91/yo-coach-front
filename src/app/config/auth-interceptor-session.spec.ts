import { HttpErrorResponse, HttpRequest, HttpResponse } from '@angular/common/http';
import { fakeAsync, flushMicrotasks } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import { environment } from '@env/environment';
import { AuthInterceptor } from './AuthInterceptor';

/** 2026-12-27: an ended session gives one « session expired » window, not « Failed to retrieve data. » per request. */
describe('AuthInterceptor — end of the session', () => {
  const url = `${environment.baseApiUrl}/api/clients`;
  let toast: jasmine.SpyObj<any>;
  let loader: { show: jasmine.Spy; hide: jasmine.Spy };
  let token: string;
  let session: any;

  const refused = () => throwError(() => new HttpErrorResponse({ status: 401, url }));

  function build(withSession = true): AuthInterceptor {
    const auth = { isLoggedIn: () => true, getToken: () => Promise.resolve(token) } as any;
    return new AuthInterceptor(loader as any, toast, { markClientArchived: () => {} } as any, auth,
      { publishIfSubscriptionRefusal: () => false } as any, { publishIfRefusal: () => false } as any,
      undefined, withSession ? session : undefined);
  }

  function run(interceptor: AuthInterceptor, answers: Array<() => Observable<any>>) {
    const sent: HttpRequest<any>[] = [];
    const next = { handle: (request: HttpRequest<any>) => { sent.push(request); return answers[sent.length - 1](); } };
    const result: { value?: any; error?: any } = {};
    interceptor.intercept(new HttpRequest('GET', url), next)
      .subscribe({ next: value => result.value = value, error: error => result.error = error });
    flushMicrotasks();
    return { sent, result };
  }

  beforeEach(() => {
    toast = jasmine.createSpyObj('ToastService', ['error']);
    loader = { show: jasmine.createSpy('show'), hide: jasmine.createSpy('hide') };
    token = 'old-token';
    session = { expired: false, renewAfterRefusal: jasmine.createSpy('renewAfterRefusal') };
  });

  it('renewed without a word: the request is sent again with the new sign-in and the page gets its data', fakeAsync(() => {
    session.renewAfterRefusal.and.callFake(() => { token = 'new-token'; return Promise.resolve('renewed'); });
    const { sent, result } = run(build(), [refused, () => of(new HttpResponse({ body: ['Julie'] }))]);

    expect(sent.length).toBe(2);
    expect(sent[0].headers.get('Authorization')).toBe('Bearer old-token');
    expect(sent[1].headers.get('Authorization')).toBe('Bearer new-token');
    expect((result.value as HttpResponse<any>).body).toEqual(['Julie']);
    expect(toast.error).not.toHaveBeenCalled();
    expect(loader.show).toHaveBeenCalledTimes(1);
    expect(loader.hide).toHaveBeenCalledTimes(1);
  }));

  it('session over: no « Failed to retrieve data. », the window says it', fakeAsync(() => {
    session.renewAfterRefusal.and.resolveTo('expired');
    const { sent, result } = run(build(), [refused]);

    expect(sent.length).toBe(1);
    expect(result.error.status).toBe(401);
    expect(toast.error).not.toHaveBeenCalled();
  }));

  it('once the window shows, the next refusals are silent and ask nothing', fakeAsync(() => {
    session.expired = true;
    run(build(), [refused]);
    expect(session.renewAfterRefusal).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  }));

  it('refused again after a renewal (not a session problem): the usual message, no loop', fakeAsync(() => {
    session.renewAfterRefusal.and.resolveTo('renewed');
    const { sent } = run(build(), [refused, refused]);
    expect(sent.length).toBe(2);
    expect(session.renewAfterRefusal).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledOnceWith('Failed to retrieve data.');
  }));

  it('Keycloak out of reach (network) or a page that was never signed in: the usual message', fakeAsync(() => {
    session.renewAfterRefusal.and.resolveTo('unknown');
    run(build(), [refused]);
    expect(toast.error).toHaveBeenCalledOnceWith('Failed to retrieve data.');
  }));

  it('other errors are untouched', fakeAsync(() => {
    run(build(), [() => throwError(() => new HttpErrorResponse({ status: 500, url }))]);
    expect(session.renewAfterRefusal).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledOnceWith('Failed to retrieve data.');
  }));
});
