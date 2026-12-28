import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { environment } from '@env/environment';
import { AdminDashboardComponent } from './admin-dashboard.component';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';

describe('Admin dashboard flow', () => {
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [AdminDashboardComponent, HttpClientTestingModule, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [provideRouter([])]
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  const activity = {
    activity: { coaches: 12, activeToday: 3, active7Days: 7, active30Days: 10, webVisits30Days: 40, appVisits30Days: 60 },
    funnelCoaches: 12,
    funnel: [{ key: 'PROFILE', count: 9 }, { key: 'INVITE', count: 6 }, { key: 'JOINED', count: 3 }],
    funnelUpdatedAt: '2026-12-28T12:00:00Z',
    trials: { available: true, running: 5, endingSoon: [
      { id: 'c1', name: 'Coach Soon', trialEndsAt: '2026-12-30T10:00:00Z', daysLeft: 2, lastSeenAt: null, lastSeenChannel: null,
        visits7Days: 0, stepsDone: 1, stepsTotal: 6, activeClients: 0 }] },
    updatedAt: '2026-12-28T12:00:00Z',
  };

  it('shows the coaches seen, the trials ending this week and the first steps (2026-12-28)', () => {
    const fixture = TestBed.createComponent(AdminDashboardComponent);
    fixture.detectChanges();
    http.expectOne(`${environment.baseApiUrl}/api/admin/dashboard/activity`).flush(activity);
    http.expectOne(`${environment.baseApiUrl}/api/admin/dashboard/users`).flush({ totalCoaches: 12, newCoaches: 3, totalClients: 30 });
    http.expectOne(`${environment.baseApiUrl}/api/admin/dashboard/billing`).flush({ trialCoaches: 5, activeSubscriptions: 4, expiredSubscriptions: 1, blockedCoaches: 0, revenues: [] });
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('.metrics--activity')?.textContent).toContain('3');
    expect(root.querySelector('.metrics--activity')?.textContent).toContain('60 %');
    expect(root.querySelector('.trials')?.textContent).toContain('Coach Soon');
    expect(root.querySelector('.trials')?.textContent).toContain('1 / 6');
    expect(root.querySelector('.trials a.coach-link')?.getAttribute('href')).toContain('/admin/coaches/c1');
    const bars = Array.from(root.querySelectorAll('.funnel-steps li'));
    expect(bars.length).toBe(3);
    expect((bars[0].querySelector('.bar span') as HTMLElement).style.width).toBe('75%');
    expect(bars[2].textContent).toContain('ADMIN_ACTIVITY.STEP.JOINED');
  });

  it('says when the activity cannot be read without hiding the other numbers', () => {
    const fixture = TestBed.createComponent(AdminDashboardComponent);
    fixture.detectChanges();
    http.expectOne(`${environment.baseApiUrl}/api/admin/dashboard/activity`).flush({}, { status: 500, statusText: 'Error' });
    http.expectOne(`${environment.baseApiUrl}/api/admin/dashboard/users`).flush({ totalCoaches: 12, newCoaches: 3, totalClients: 30 });
    http.expectOne(`${environment.baseApiUrl}/api/admin/dashboard/billing`).flush({ trialCoaches: 5, activeSubscriptions: 4, expiredSubscriptions: 1, blockedCoaches: 0, revenues: [] });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('ADMIN_ACTIVITY.DASHBOARD_ERROR');
    expect(fixture.nativeElement.querySelector('.trials')).toBeNull();
    expect(fixture.componentInstance.users?.totalCoaches).toBe(12);
  });

  it('keeps real user totals on a billing outage and reloads both sources on retry', () => {
    const fixture = TestBed.createComponent(AdminDashboardComponent);
    fixture.detectChanges();
    http.expectOne(`${environment.baseApiUrl}/api/admin/dashboard/activity`).flush(activity);
    http.expectOne(`${environment.baseApiUrl}/api/admin/dashboard/users`).flush({ totalCoaches: 42, newCoaches: 3, totalClients: 150, blockedCoaches: 2 });
    http.expectOne(`${environment.baseApiUrl}/api/admin/dashboard/billing`).flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(fixture.componentInstance.users?.totalCoaches).toBe(42);
    expect(fixture.componentInstance.billing).toBeNull();
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeTruthy();
    expect(fixture.nativeElement.textContent).toContain('42');
    fixture.nativeElement.querySelector('.refresh-btn').click();
    http.expectOne(`${environment.baseApiUrl}/api/admin/dashboard/activity`).flush(activity);
    http.expectOne(`${environment.baseApiUrl}/api/admin/dashboard/users`).flush({ totalCoaches: 43, newCoaches: 4, totalClients: 151 });
    http.expectOne(`${environment.baseApiUrl}/api/admin/dashboard/billing`).flush({ trialCoaches: 5, activeSubscriptions: 12, expiredSubscriptions: 2, blockedCoaches: 3, revenues: [], updatedAt: '2026-10-05T12:00:00Z' });
    fixture.detectChanges();
    expect(fixture.componentInstance.billingError).toBeFalse();
    expect(fixture.componentInstance.billing?.activeSubscriptions).toBe(12);
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('ADMIN_NO_PAYMENTS');
  });
});
