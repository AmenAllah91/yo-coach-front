import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { environment } from '@env/environment';
import { CoachActivityComponent } from './coach-activity.component';
import { CoachActivity } from '../../../service/admin-activity.service';

/** Activité des coachs (2026-12-28): the visits, first steps and assistants on a coach's page. */
describe('Coach activity (admin)', () => {
  let http: HttpTestingController;
  const url = `${environment.baseApiUrl}/api/admin/coaches/coach-1/activity`;
  const days = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(Date.UTC(2026, 10, 29 + i));
    return { day: d.toISOString().slice(0, 10), visits: 0, webVisits: 0, appVisits: 0, minutes: 0 };
  });
  days[29] = { ...days[29], visits: 3, webVisits: 1, appVisits: 2, minutes: 40 };
  days[25] = { ...days[25], visits: 1, webVisits: 1, appVisits: 0, minutes: 5 };
  const activity: CoachActivity = {
    lastSeenAt: new Date(Date.now() - 10 * 60000).toISOString(), lastSeenChannel: 'APP', visitStartedAt: null,
    days, totals: { visits7Days: 4, visits30Days: 4, minutes7Days: 45, minutes30Days: 85, activeDays30: 2 },
    assistants: [{ id: 'a1', name: 'Sami', status: 'SUSPENDED', lastSeenAt: null, lastSeenChannel: null, visits30Days: 0, minutes30Days: 0 }],
    firstStepsAvailable: true, firstStepsCompleted: false,
    firstSteps: [{ key: 'PROFILE', done: true, optional: false, waiting: false },
      { key: 'ASSIGN', done: false, optional: false, waiting: true }],
    updatedAt: '2026-12-28T12:00:00Z',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [CoachActivityComponent, HttpClientTestingModule, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  function render() {
    const fixture = TestBed.createComponent(CoachActivityComponent);
    fixture.componentRef.setInput('coachId', 'coach-1');
    fixture.detectChanges();
    return fixture;
  }

  it('shows the last visit, 30 day squares with their visits, the first steps and the assistants', () => {
    const fixture = render();
    http.expectOne(url).flush(activity);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;

    expect(root.querySelector('.last-visit-line')?.textContent).toContain('ADMIN_ACTIVITY.MINUTES');
    const squares = Array.from(root.querySelectorAll('.days li'));
    expect(squares.length).toBe(30);
    expect(squares[29].getAttribute('data-level')).toBe('2');
    expect(squares[29].querySelector('.square')?.textContent?.trim()).toBe('3');
    expect(squares[29].classList).toContain('today');
    expect(squares[0].querySelector('.square')?.textContent?.trim()).toBe('');
    expect(root.querySelector('.totals')?.textContent).toContain('4');
    const steps = Array.from(root.querySelectorAll('.steps li'));
    expect(steps.length).toBe(2);
    expect(steps[0].classList).toContain('done');
    expect(steps[1].textContent).toContain('ADMIN_ACTIVITY.STEP_WAITING');
    expect(root.querySelector('.assistants')?.textContent).toContain('Sami');
    expect(root.querySelector('.assistants')?.textContent).toContain('ADMIN_ACTIVITY.ASSISTANT_SUSPENDED');
  });

  it('says so when the activity cannot be read, and tries again', () => {
    const fixture = render();
    http.expectOne(url).flush({}, { status: 500, statusText: 'Error' });
    fixture.detectChanges();
    const alert: HTMLElement = fixture.nativeElement.querySelector('[role="alert"]');
    expect(alert.textContent).toContain('ADMIN_ACTIVITY.LOAD_ERROR');
    (alert.querySelector('button') as HTMLButtonElement).click();
    http.expectOne(url).flush({ ...activity, assistants: [], firstStepsAvailable: false });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('ADMIN_ACTIVITY.NO_ASSISTANTS');
    expect(fixture.nativeElement.textContent).toContain('ADMIN_ACTIVITY.FIRST_STEPS_UNAVAILABLE');
  });
});
