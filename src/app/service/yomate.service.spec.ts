import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { environment } from '@env/environment';
import { YoMateService, YoMateStatus } from './yomate.service';

/** 2026-12-29 (« Fenko est long à s'ouvrir », « Accepter est long »). */
describe('YoMateService', () => {
  let service: YoMateService;
  let http: HttpTestingController;
  const base = `${environment.baseApiUrl}/api/yomate`;

  const status = (over: Partial<YoMateStatus> = {}): YoMateStatus => ({
    enabled: true, reason: null, monthlyLimit: null, monthlyLeft: 0, bought: 40, total: 40, resetAt: null,
    prices: { MESSAGE: 2 }, agreed: true, ...over,
  });

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(YoMateService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads the status without the « Chargement… » over the whole site, and remembers it', () => {
    service.status().subscribe();
    const request = http.expectOne(`${base}/status`);
    expect(request.request.headers.has('X-Skip-Loader')).toBeTrue();
    expect(request.request.headers.has('X-Skip-Toast')).toBeTrue();
    request.flush(status({ total: 12 }));
    expect(service.lastStatus()?.total).toBe(12);
  });

  it('asks the status once for everyone asking at the same time', () => {
    const seen: number[] = [];
    service.status().subscribe((s) => seen.push(s.total ?? -1));
    service.status().subscribe((s) => seen.push(s.total ?? -1));
    http.expectOne(`${base}/status`).flush(status({ total: 7 }));
    expect(seen).toEqual([7, 7]);
    service.status().subscribe();
    http.expectOne(`${base}/status`).flush(status()); // a later opening reads it again
  });

  it('keeps the « oui » quietly; a status read before it never brings the agreement back', () => {
    service.status().subscribe();
    const before = http.expectOne(`${base}/status`);
    service.agree().subscribe();
    const agree = http.expectOne(`${base}/agreement`);
    expect(agree.request.headers.has('X-Skip-Loader')).toBeTrue();
    agree.flush(status({ agreed: true }));
    before.flush(status({ agreed: false }));
    expect(service.lastStatus()?.agreed).toBeTrue();
  });

  it('asks before the click: the status once the page is calm, the list when the mouse comes over the round', () => {
    service.warmUp();
    http.expectOne(`${base}/status`).flush(status());
    http.expectNone(`${base}/conversations`);
    service.warmUp(true);
    http.expectNone(`${base}/status`); // read less than a minute ago
    http.expectOne(`${base}/conversations`).flush([{ id: 'c1', title: 'Mon site', updatedAt: '2026-12-29T10:00:00Z' }]);
    service.warmUp(true);
    http.expectNone(`${base}/conversations`);
    let ids: string[] = [];
    service.takeWarmList()!.subscribe((list) => (ids = list.map((c) => c.id)));
    expect(ids).toEqual(['c1']);
    expect(service.takeWarmList()).toBeNull(); // given once
  });

  it('asks nothing while Fenko is open, nor the list while a conversation stays on screen', () => {
    service.open.set(true);
    service.warmUp(true);
    http.expectNone(`${base}/status`);
    service.open.set(false);
    service.listWanted = false;
    service.warmUp(true);
    http.expectOne(`${base}/status`).flush(status());
    http.expectNone(`${base}/conversations`);
  });
});
