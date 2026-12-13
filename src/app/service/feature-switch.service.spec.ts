import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { FeatureSwitchService } from './feature-switch.service';

describe('FeatureSwitchService (2026-12-11)', () => {
  let service: FeatureSwitchService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(FeatureSwitchService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    service.ngOnDestroy();
    http.verify();
  });

  it('shows everything before the first answer', () => {
    expect(service.isOff('ai')).toBeFalse();
    expect(service.isOn('feature.referral')).toBeTrue();
  });

  it('hides what the server says is off, and keeps it when the server does not answer', async () => {
    const loaded = service.whenLoaded();
    http.expectOne((r) => r.url.endsWith('/api/feature-switches')).flush({ off: ['ai', 'ai.workout', 'feature.referral'] });
    await loaded;
    expect(service.isOff('ai.workout')).toBeTrue();
    expect(service.isOff('feature.referral')).toBeTrue();
    expect(service.isOff('feature.video_call')).toBeFalse();

    const again = service.refresh();
    http.expectOne((r) => r.url.endsWith('/api/feature-switches')).flush('down', { status: 502, statusText: 'Bad Gateway' });
    await again;
    expect(service.isOff('ai.workout')).toBeTrue();
  });

  it('waits for the first answer only once', async () => {
    const first = service.whenLoaded();
    const second = service.whenLoaded();
    http.expectOne((r) => r.url.endsWith('/api/feature-switches')).flush({ off: [] });
    await Promise.all([first, second]);
    expect(service.isOff('ai')).toBeFalse();
  });

  it('sends the admin change with the code and off', () => {
    service.adminSet('feature.referral', true).subscribe();
    const req = http.expectOne((r) => r.url.endsWith('/api/admin/feature-switches'));
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ code: 'feature.referral', off: true });
    req.flush([]);
  });
});
