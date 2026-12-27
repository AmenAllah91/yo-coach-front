import { HttpErrorResponse, HttpRequest, HttpResponse } from '@angular/common/http';
import { fakeAsync, flushMicrotasks } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { Observable, of, throwError } from 'rxjs';
import { environment } from '@env/environment';
import { AuthInterceptor } from './AuthInterceptor';

/** 2026-12-27: no Internet / YoCoach away = one banner; the remaining error messages in the coach's language. */
describe('AuthInterceptor — connection and translated messages', () => {
  const url = `${environment.baseApiUrl}/api/clients`;
  let toast: jasmine.SpyObj<any>;
  let connection: jasmine.SpyObj<any>;

  function build(injector?: any): AuthInterceptor {
    const auth = { isLoggedIn: () => false, getToken: () => Promise.resolve(null) } as any;
    return new AuthInterceptor({ show: () => {}, hide: () => {} } as any, toast, { markClientArchived: () => {} } as any, auth,
      { publishIfSubscriptionRefusal: () => false } as any, { publishIfRefusal: () => false } as any,
      injector, undefined, connection);
  }

  function run(interceptor: AuthInterceptor, answer: () => Observable<any>, method: 'GET' | 'POST' = 'GET') {
    const request = method === 'GET' ? new HttpRequest('GET', url) : new HttpRequest('POST', url, {});
    interceptor.intercept(request, { handle: () => answer() }).subscribe({ error: () => {} });
    flushMicrotasks();
  }

  beforeEach(() => {
    toast = jasmine.createSpyObj('ToastService', ['error']);
    connection = jasmine.createSpyObj('ConnectionStatusService', ['explains', 'answered']);
  });

  it('a failure the banner explains shows no red message', fakeAsync(() => {
    connection.explains.and.returnValue(true);
    run(build(), () => throwError(() => new HttpErrorResponse({ status: 0, url })));
    expect(connection.explains).toHaveBeenCalledWith(jasmine.objectContaining({ status: 0 }), url);
    expect(toast.error).not.toHaveBeenCalled();
  }));

  it('other failures keep their message', fakeAsync(() => {
    connection.explains.and.returnValue(false);
    run(build(), () => throwError(() => new HttpErrorResponse({ status: 500, url })));
    expect(toast.error).toHaveBeenCalledOnceWith('Failed to retrieve data.');
  }));

  it('every answer is reported (it ends « YoCoach isn\'t responding »)', fakeAsync(() => {
    run(build(), () => of(new HttpResponse({ body: [] })));
    expect(connection.answered).toHaveBeenCalledOnceWith(url);
  }));

  it('the message is in the coach\'s language', fakeAsync(() => {
    connection.explains.and.returnValue(false);
    const translations: Record<string, string> = {
      'HTTP_ERROR.LOAD': 'Impossible de charger les données. Réessayez.',
      'HTTP_ERROR.SEND': "L'envoi n'a pas abouti. Réessayez.",
    };
    const translate = { instant: (key: string) => translations[key] ?? key };
    const injector = { get: (token: any) => token === TranslateService ? translate : null };
    run(build(injector), () => throwError(() => new HttpErrorResponse({ status: 500, url })));
    run(build(injector), () => throwError(() => new HttpErrorResponse({ status: 500, url })), 'POST');
    expect(toast.error.calls.allArgs()).toEqual([
      ['Impossible de charger les données. Réessayez.'],
      ["L'envoi n'a pas abouti. Réessayez."],
    ]);
  }));
});
