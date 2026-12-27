import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { Gift } from 'angular-feather/icons';
import { environment } from '@env/environment';
import { ToastService } from 'app/service/toast.service';
import { FenkoGiftAdminComponent } from './fenko-gift-admin.component';

/** Admin, a coach's page (2026-12-27): « Offrir des crédits Fenko ». */
describe('FenkoGiftAdminComponent', () => {
  const url = `${environment.baseApiUrl}/api/admin/yomate-gifts`;
  let http: HttpTestingController;
  let toast: jasmine.SpyObj<ToastService>;

  beforeEach(() => {
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error']);
    TestBed.configureTestingModule({
      imports: [FenkoGiftAdminComponent, TranslateModule.forRoot(), FeatherModule.pick({ Gift })],
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: ToastService, useValue: toast }],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function create() {
    const fixture = TestBed.createComponent(FenkoGiftAdminComponent);
    fixture.componentInstance.coachId = 'coach-1';
    fixture.componentInstance.coachName = 'Sami';
    fixture.detectChanges();
    return fixture;
  }

  it('offers the chosen credits with a note, then says so', () => {
    const fixture = create();
    const c = fixture.componentInstance;
    c.open();
    http.expectOne((r) => r.url === url && r.params.get('coachId') === 'coach-1').flush({ extraCredits: 8, gifts: [] });

    c.credits = 200;
    c.note = '  Bienvenue !  ';
    c.give();
    const post = http.expectOne(url);
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toEqual({ coachId: 'coach-1', credits: 200, note: 'Bienvenue !' });
    post.flush({ extraCredits: 208, gifts: [{ id: 'g1', credits: 200, note: 'Bienvenue !', givenBy: 'admin', givenAt: '2026-12-27T10:00:00Z', seenAt: null }] });

    expect(toast.success).toHaveBeenCalled();
    expect(c.data?.extraCredits).toBe(208);
    expect(c.busy).toBeFalse();
  });

  it('refuses a number of credits out of bounds', () => {
    const c = create().componentInstance;
    c.credits = 0;
    expect(c.valid).toBeFalse();
    c.credits = 10001;
    expect(c.valid).toBeFalse();
    c.credits = 2.5;
    expect(c.valid).toBeFalse();
    c.credits = 100;
    expect(c.valid).toBeTrue();
    c.give();
    http.expectOne(url).flush('nope', { status: 400, statusText: 'Bad Request' });
    expect(c.error).toBe('FENKO_GIFT.ERROR');
    expect(toast.success).not.toHaveBeenCalled();
  });
});
