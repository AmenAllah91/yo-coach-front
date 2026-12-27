import { NgZone } from '@angular/core';
import { environment } from '@env/environment';
import { ConnectionStatusService, isMainApi } from './connection-status.service';

/** 2026-12-27: no Internet or YoCoach away is said in one banner, not a red message per request. */
describe('ConnectionStatusService', () => {
  const api = `${environment.baseApiUrl}/api/clients`;
  const zone = { run: (fn: () => any) => fn() } as unknown as NgZone;
  const injector = { get: () => null } as any;
  let online: boolean;
  let toasts: jasmine.SpyObj<any>;
  let service: ConnectionStatusService;

  beforeEach(() => {
    online = true;
    spyOnProperty(Navigator.prototype, 'onLine', 'get').and.callFake(() => online);
    toasts = jasmine.createSpyObj('ToastService', ['removeErrors', 'show']);
    service = new ConnectionStatusService(toasts, zone, injector);
  });

  it('before the coach is signed in (public pages): the usual messages', () => {
    expect(service.explains({ status: 0 }, api)).toBeFalse();
    expect(service.problem).toBeNull();
  });

  it('no Internet: « You\'re offline », the red messages go, and it ends when Internet is back', () => {
    service.start();
    online = false;
    expect(service.explains({ status: 0 }, api)).toBeTrue();
    expect(service.problem).toBe('offline');
    expect(toasts.removeErrors).toHaveBeenCalled();

    online = true;
    window.dispatchEvent(new Event('online'));
    expect(service.problem).toBeNull();
    // A request failed meanwhile: « Reload the page » is offered.
    expect(toasts.show).toHaveBeenCalledTimes(1);
    expect(toasts.show.calls.mostRecent().args[0].actions.length).toBe(1);
  });

  it('the browser says it is offline: the banner shows before any request fails, and nothing to reload after', () => {
    service.start();
    window.dispatchEvent(new Event('offline'));
    expect(service.problem).toBe('offline');
    window.dispatchEvent(new Event('online'));
    expect(service.problem).toBeNull();
    expect(toasts.show).not.toHaveBeenCalled();
  });

  it('YoCoach not answering (no answer or the proxy\'s 502/503/504): « YoCoach isn\'t responding », until it answers', () => {
    service.start();
    for (const status of [0, 502, 503, 504]) {
      expect(service.explains({ status }, api)).withContext(String(status)).toBeTrue();
      expect(service.problem).toBe('unreachable');
    }
    service.answered('https://elsewhere.example/x'); // another site: not a sign that YoCoach is back
    expect(service.problem).toBe('unreachable');
    service.answered(`${environment.baseApiUrl}/api/account/access`); // the 30 s account check
    expect(service.problem).toBeNull();
    expect(toasts.show).toHaveBeenCalledTimes(1);
  });

  it('a real answer of the server (an error 500, a refusal) keeps its own message', () => {
    service.start();
    expect(service.explains({ status: 500 }, api)).toBeFalse();
    expect(service.explains({ status: 403 }, api)).toBeFalse();
    expect(service.explains({ status: 0 }, 'https://www.youtube.com/oembed')).toBeFalse();
    expect(service.problem).toBeNull();
  });

  it('another YoCoach server out of reach during an outage is already explained', () => {
    service.start();
    service.explains({ status: 0 }, api);
    expect(service.explains({ status: 0 }, `${environment.notificationApiUrl}/api/notifications`)).toBeTrue();
  });

  it('knows the coach API by its address', () => {
    expect(isMainApi(api)).toBeTrue();
    expect(isMainApi('https://pirate.example/api/clients')).toBeFalse();
    expect(isMainApi('assets/i18n/fr.json')).toBe(new URL('assets/i18n/fr.json', window.location.href).href.startsWith(new URL(environment.baseApiUrl, window.location.href).href));
  });
});
