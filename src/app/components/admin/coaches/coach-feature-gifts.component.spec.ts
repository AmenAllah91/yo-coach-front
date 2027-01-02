import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { Gift } from 'angular-feather/icons';
import { environment } from '@env/environment';
import { CoachFeatureGifts } from '../../../service/admin-coaches.service';
import { CoachFeatureGiftsComponent, giftLastDay } from './coach-feature-gifts.component';

/** Admin, a coach's page (2027-01-02): « Fonctions offertes en plus ». */
describe('CoachFeatureGiftsComponent', () => {
  const url = `${environment.baseApiUrl}/api/admin/coaches/coach-1/feature-gifts`;
  let http: HttpTestingController;

  const view: CoachFeatureGifts = {
    gifts: [
      { id: 2, code: 'feature.branding', labelFr: 'Couleurs', startsAt: '2026-12-01T10:00:00Z', endsAt: '2026-12-20T23:00:00Z',
        revokedAt: '2026-12-10T10:00:00Z', reason: 'COLLABORATION', note: null, actor: 'admin', revokedBy: 'admin', status: 'REVOKED' },
      { id: 1, code: 'feature.website', labelFr: 'Site du coach', labelEn: 'Coach website', startsAt: '2027-01-02T10:00:00Z',
        endsAt: '2027-03-31T23:00:00Z', revokedAt: null, reason: 'COMMERCIAL_GESTURE', note: null, actor: 'admin', revokedBy: null, status: 'ACTIVE' },
    ],
    features: [
      { code: 'feature.website', labelFr: 'Site du coach', allowedNow: true, byGift: true },
      { code: 'feature.branding', labelFr: 'Couleurs', allowedNow: false, byGift: false },
      { code: 'feature.contact_form', labelFr: 'Formulaire de contact', allowedNow: true, byGift: false },
    ],
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [CoachFeatureGiftsComponent, TranslateModule.forRoot(), FeatherModule.pick({ Gift })],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function create(canManage = true) {
    const fixture = TestBed.createComponent(CoachFeatureGiftsComponent);
    fixture.componentInstance.coachId = 'coach-1';
    fixture.componentInstance.canManage = canManage;
    fixture.detectChanges();
    http.expectOne(url).flush(view);
    fixture.detectChanges();
    return fixture;
  }

  it('lists the running gift apart from the old ones, and offers only what is not given yet', () => {
    const c = create().componentInstance;

    expect(c.running.map((g) => g.code)).toEqual(['feature.website']);
    expect(c.past.map((g) => g.code)).toEqual(['feature.branding']);
    expect(c.offerable.map((f) => f.code)).toEqual(['feature.branding', 'feature.contact_form']);
  });

  it('offers the chosen feature until its last day, then reads the gifts again', () => {
    const fixture = create();
    const c = fixture.componentInstance;
    const changed = jasmine.createSpy('changed');
    c.changed.subscribe(changed);

    c.open();
    // The first feature the plan does not give is chosen for the admin.
    expect(c.code).toBe('feature.branding');
    c.duration = 'DATE';
    c.endDate = '2027-03-31';
    c.note = '  Partenaire  ';
    c.offer();
    const post = http.expectOne(url);
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toEqual({ code: 'feature.branding', duration: 'DATE', amount: null, endDate: '2027-03-31',
      reason: 'COMMERCIAL_GESTURE', note: 'Partenaire' });
    post.flush({});
    http.expectOne(url).flush(view);

    expect(changed).toHaveBeenCalled();
    expect(c.busy).toBeFalse();
  });

  it('says when the feature is already offered', () => {
    const c = create().componentInstance;
    c.open();
    c.offer();
    http.expectOne(url).flush({}, { status: 409, statusText: 'Conflict' });

    expect(c.actionError).toBe('FEATURE_GIFT.ALREADY_OFFERED');
  });

  it('removes a gift after a confirmation', () => {
    const fixture = create();
    const c = fixture.componentInstance;
    const remove = fixture.nativeElement.querySelector('.gift-actions .gift-btn') as HTMLButtonElement;
    remove.click();
    fixture.detectChanges();
    expect(c.confirmingId).toBe(1);

    c.remove(c.running[0]);
    const post = http.expectOne(`${url}/1/revoke`);
    expect(post.request.method).toBe('POST');
    post.flush({});
    http.expectOne(url).flush({ ...view, gifts: [] });

    expect(c.confirmingId).toBeNull();
    expect(c.running).toEqual([]);
  });

  it('hides « Offrir une fonction » when everything left is already in the plan', () => {
    const fixture = TestBed.createComponent(CoachFeatureGiftsComponent);
    fixture.componentInstance.coachId = 'coach-1';
    fixture.componentInstance.canManage = true;
    fixture.detectChanges();
    http.expectOne(url).flush({ ...view, features: view.features.filter((f) => f.code !== 'feature.branding') });
    fixture.detectChanges();

    expect(fixture.componentInstance.canOffer).toBeFalse();
    expect(fixture.nativeElement.querySelector('.gifts-head .gift-btn')).toBeNull();
  });

  it('shows no action to the support and finance roles', () => {
    const fixture = create(false);
    expect(fixture.nativeElement.querySelector('.gift-actions')).toBeNull();
    expect(fixture.nativeElement.querySelector('.gifts-head .gift-btn')).toBeNull();
  });

  it('refuses a duration without amount or date, and « Autre » without a note', () => {
    const c = create().componentInstance;
    c.open();
    c.duration = 'DAYS';
    c.amount = 0;
    expect(c.valid).toBeFalse();
    c.duration = 'DATE';
    c.endDate = '';
    expect(c.valid).toBeFalse();
    c.duration = 'INDEFINITE';
    c.reason = 'OTHER';
    expect(c.valid).toBeFalse();
    c.note = 'Partenariat salle';
    expect(c.valid).toBeTrue();
  });

  it('gives the last day of a gift, not the day after', () => {
    // Midnight in Tunis after the 31st of March.
    const day = giftLastDay('2027-03-31T23:00:00Z')!;
    expect(day.toISOString()).toBe('2027-03-31T11:00:00.000Z');
    expect(giftLastDay(null)).toBeNull();
  });
});
