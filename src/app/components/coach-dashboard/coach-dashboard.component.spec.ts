import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CommonModule } from '@angular/common';
import { Router, RouterLink, provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { CoachDashboardComponent } from './coach-dashboard.component';
import { CoachDashboardService } from '../../service/coach-dashboard.service';
import { CoachSettingsService } from '../../service/coach-settings.service';
import { ChatUnreadService } from '../../service/chat-unread.service';
import { CheckinInboxService } from '../../service/checkin-inbox.service';
import { WidgetStateComponent } from './shared/widget-state.component';
import { DashboardSummary, DashboardTrends } from '../../models/coach-dashboard.model';
import { ClientPaymentsService } from '../../service/client-payments.service';
import { TeamSpaceService } from '../../service/team-space.service';
import { CoachSubscriptionStateService } from '../../service/coach-subscription-state.service';
import { CoachSubscriptionState } from '../../models/coach-subscription-state.model';

function summary(partial: Partial<DashboardSummary> = {}): DashboardSummary {
  return {
    coachFirstName: 'Sami',
    today: '2026-10-20',
    activeClients: { count: 12, limit: 20, newLast30Days: 3 },
    clientsToWatch: { count: 4, noProgram: 1, expiredPrograms: 2, inactive: 1, overdueCheckIns: 1 },
    checkIns: { toReview: 2, overdue: 1 },
    todoClients: 9,
    alerts: {
      EXPIRED_PROGRAMS: 2, NO_PROGRAM: 1, CHECK_INS_TO_REVIEW: 2, ENDING_SOON: 0, INACTIVE: 1, NO_NUTRITION: 5,
      JOIN_REQUESTS: 3, NEW_LEADS: 0, CHECK_INS_OVERDUE: 1,
    },
    preferences: { hiddenWidgets: [] },
    adherence: { done: 62, planned: 80, rate: 78, previousRate: 73 },
    ...partial,
  };
}

describe('CoachDashboardComponent', () => {
  let fixture: ComponentFixture<CoachDashboardComponent>;
  let component: CoachDashboardComponent;
  let dashboard: jasmine.SpyObj<CoachDashboardService>;
  let payments: jasmine.SpyObj<ClientPaymentsService>;
  const unreadCounts = new BehaviorSubject(new Map<string, number>([['conv1', 2], ['conv2', 1], ['conv3', 0]]));
  const synced = new BehaviorSubject<boolean | null>(true);
  const subscriptionStates = new BehaviorSubject<CoachSubscriptionState | null>(null);

  function create(result: DashboardSummary | 'error'): void {
    dashboard.getSummary.and.returnValue(result === 'error' ? throwError(() => new Error('down')) : of(result));
    fixture = TestBed.createComponent(CoachDashboardComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function text(): string {
    return fixture.nativeElement.textContent;
  }

  beforeEach(() => {
    dashboard = jasmine.createSpyObj<CoachDashboardService>('CoachDashboardService', ['getSummary', 'savePreferences', 'getTrends']);
    // No curve unless a test gives one (the figures never wait for them).
    dashboard.getTrends.and.returnValue(throwError(() => new Error('none')));
    payments = jasmine.createSpyObj<ClientPaymentsService>('ClientPaymentsService', ['account']);
    payments.account.and.returnValue(throwError(() => new Error('none')));
    TestBed.configureTestingModule({
      imports: [CoachDashboardComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [
        // The Founding Coach badge (2026-12-18) reads the server: no request leaves the test.
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: CoachDashboardService, useValue: dashboard },
        {
          provide: CoachSettingsService,
          useValue: {
            loadConfig: () => of({}),
            getConfig: () => ({ quickActions: { assignAfterNutrition: true, assignAfterWorkout: true, assignAfterCheckIn: true } }),
            getInactiveDays: () => 3,
          },
        },
        { provide: ChatUnreadService, useValue: { unreadCounts$: unreadCounts, synced$: synced, refresh: jasmine.createSpy('refresh') } },
        { provide: CheckinInboxService, useValue: { submitted$: new Subject<void>() } },
        { provide: CoachSubscriptionStateService, useValue: { states$: subscriptionStates } },
        { provide: ClientPaymentsService, useValue: payments },
      ],
    });
    // Shallow: the self-loading widgets and the modals have their own tests.
    TestBed.overrideComponent(CoachDashboardComponent, {
      set: { imports: [CommonModule, RouterLink, TranslateModule, FeatherModule, WidgetStateComponent], schemas: [NO_ERRORS_SCHEMA] },
    });
  });

  it('shows the KPIs and the "To do" counters of the summary, the tiles with someone first', () => {
    create(summary());
    expect(text()).toContain('CDASH.WELCOME');
    // 2026-12-28: clients actifs, assiduité, questionnaires à relire (no « à surveiller », no « non lues »).
    expect(fixture.nativeElement.querySelectorAll('.kpi').length).toBe(3);
    expect(text()).not.toContain('CDASH.KPI.TO_WATCH');
    expect(text()).not.toContain('CDASH.KPI.UNREAD_MESSAGES');
    expect(text()).toContain('CDASH.KPI.TO_REVIEW');
    const counts = Array.from(fixture.nativeElement.querySelectorAll('.todo-count')).map((el: any) => el.textContent.trim());
    // 2026-12-09: « Nouveaux prospects » (0) is not shown. 2026-12-28: the zeros last. 2027-01-01: the 3 requests are
    // in their own card (no tile).
    expect(counts).toEqual(['2', '1', '2', '1', '5', '0', '0']);
    expect(component.visibleAlertTypes.slice(-2)).toEqual(['ENDING_SOON', 'LOW_ADHERENCE']);
    expect(component.checkInsPending).toBe(3);
    expect(component.toReviewDetail).toEqual({ key: 'CDASH.KPI.LATE', count: 1 });
  });

  it('keeps the other widgets when the summary fails, and retries', () => {
    create('error');
    expect(component.summaryStatus).toBe('error');
    expect(text()).toContain('CDASH.UNAVAILABLE');
    expect(fixture.nativeElement.querySelector('app-checkins-widget')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('app-messages-widget')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('app-recent-activities')).not.toBeNull();

    dashboard.getSummary.and.returnValue(of(summary()));
    component.loadSummary();
    fixture.detectChanges();
    expect(component.summaryStatus).toBe('ready');
  });

  it('puts the join requests first in their own card, never hidden, instead of a tile (2027-01-01)', () => {
    create(summary({ preferences: { hiddenWidgets: ['ALERT_JOIN_REQUESTS'] } }));
    expect(component.joinRequestsWaiting).toBe(3);
    expect(fixture.nativeElement.querySelector('app-join-requests-card')).not.toBeNull();
    expect(component.alertTypes).not.toContain('JOIN_REQUESTS');
    expect(component.visibleAlertTypes).not.toContain('JOIN_REQUESTS');

    create(summary({ alerts: { ...summary().alerts, JOIN_REQUESTS: 0 } }));
    expect(fixture.nativeElement.querySelector('app-join-requests-card')).toBeNull();
  });

  it('is not « all clear » while somebody waits for an answer', () => {
    const zero = { EXPIRED_PROGRAMS: 0, NO_PROGRAM: 0, CHECK_INS_TO_REVIEW: 0, ENDING_SOON: 0, INACTIVE: 0, NO_NUTRITION: 0,
      NEW_LEADS: 0, CHECK_INS_OVERDUE: 0 };
    create(summary({ alerts: { ...zero, JOIN_REQUESTS: 1 } as DashboardSummary['alerts'] }));
    expect(component.allClear).toBeFalse();
    create(summary({ alerts: { ...zero, JOIN_REQUESTS: 0 } as DashboardSummary['alerts'] }));
    expect(component.allClear).toBeTrue();
  });

  it('an assistant keeps the requests tile, as before', () => {
    spyOn(TestBed.inject(TeamSpaceService), 'isTeamSpace').and.returnValue(true);
    create(summary());
    expect(component.joinRequestsWaiting).toBe(0);
    expect(component.alertTypes).toContain('JOIN_REQUESTS');
  });

  it('shows the requests and prospects tiles only when someone is waiting, with the padlock of the plan', () => {
    create(summary({ alerts: { ...summary().alerts, JOIN_REQUESTS: 0, NEW_LEADS: 2 } }));
    expect(component.visibleAlertTypes).not.toContain('JOIN_REQUESTS');
    expect(component.visibleAlertTypes).toContain('NEW_LEADS');
    expect(fixture.nativeElement.querySelector('.todo-lock')).toBeNull();

    subscriptionStates.next({ features: [{ code: 'feature.checkins', allowed: false }] } as unknown as CoachSubscriptionState);
    fixture.detectChanges();
    expect(component.alertLocked('CHECK_INS_TO_REVIEW')).toBeTrue();
    expect(component.checkInsLocked).toBeTrue();
    expect(fixture.nativeElement.querySelectorAll('.todo-lock').length).toBe(1);
    subscriptionStates.next(null);
  });

  it('hides the widgets and alert categories chosen by the coach', () => {
    create(summary({ preferences: { hiddenWidgets: ['MESSAGES', 'ALERT_NO_NUTRITION'] } }));
    expect(fixture.nativeElement.querySelector('app-messages-widget')).toBeNull();
    expect(component.visibleAlertTypes).not.toContain('NO_NUTRITION');
    // NEW_LEADS (0) is not shown either; LOW_ADHERENCE (2026-12-28) is; JOIN_REQUESTS has its own card (2027-01-01).
    expect(fixture.nativeElement.querySelectorAll('.todo-item').length).toBe(6);
  });

  it('saves a preference and restores the previous one when the save fails', () => {
    create(summary());
    dashboard.savePreferences.and.returnValue(of({ hiddenWidgets: ['ACTIVITIES'] }));
    component.toggleWidget('ACTIVITIES');
    expect(dashboard.savePreferences).toHaveBeenCalledWith({ hiddenWidgets: ['ACTIVITIES'] });
    expect(component.isVisible('ACTIVITIES')).toBeFalse();

    dashboard.savePreferences.and.returnValue(throwError(() => new Error('down')));
    component.toggleWidget('ACTIVITIES');
    expect(component.isVisible('ACTIVITIES')).toBeFalse();
    expect(component.preferencesError).toBeTrue();
  });

  it('opens the drawer of a category, and the late check-ins when none is waiting for review', () => {
    create(summary());
    fixture.nativeElement.querySelector('.todo-item').click();
    expect(component.drawerType).toBe('EXPIRED_PROGRAMS');
    component.closeDrawer();

    component.summary = summary({ checkIns: { toReview: 0, overdue: 3 } });
    component.openCheckIns();
    expect(component.drawerType).toBe('CHECK_INS_OVERDUE');
  });

  it('shows the workout adherence of the last 7 days with its trend', () => {
    create(summary());
    expect(component.adherenceRate).toBe(78);
    expect(component.adherenceLevel).toBe('good');
    expect(component.adherenceTrend).toEqual({ key: 'CDASH.KPI.TREND_UP', points: 5 });
    expect(text()).toContain('78 %');
    expect(text()).not.toContain('CDASH.KPI.CHECK_INS');

    create(summary({ adherence: { done: 0, planned: 0, rate: null, previousRate: null } }));
    expect(component.adherenceTrend).toBeNull();
    expect(text()).toContain('CDASH.KPI.ADHERENCE_NONE');

    create(summary({ adherence: undefined }));
    expect(text()).toContain('CDASH.KPI.ADHERENCE_NONE');
  });

  // Équipe 2026-12-29: an assistant without « Entraînement » sees no adherence (the server sends empty numbers then).
  it('hides the adherence in a team space without « Entraînement », and never shows « 0 % » for nothing planned', () => {
    const space = TestBed.inject(TeamSpaceService);
    spyOn(space, 'isTeamSpace').and.returnValue(true);
    spyOn(space, 'canRead').and.callFake((module) => module !== 'TRAINING');
    create(summary({ adherence: { done: 0, planned: 0, rate: null, previousRate: null } }));
    expect(component.showAdherence).toBeFalse();
    expect(text()).not.toContain('CDASH.KPI.ADHERENCE');
    expect(text()).not.toContain('%');
    expect(component.alertTypes).not.toContain('LOW_ADHERENCE');

    create(summary({ adherence: { done: 0, planned: 0, rate: 0, previousRate: 0 } }));
    expect(component.adherenceRate).toBeNull();
  });

  it('opens the requests tab and the prospects page instead of a drawer', () => {
    create(summary());
    const router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    component.openDrawer('JOIN_REQUESTS');
    expect(router.navigate).toHaveBeenCalledWith(['/clients'], { queryParams: { tab: 'requests' } });
    component.openDrawer('NEW_LEADS');
    expect(router.navigate).toHaveBeenCalledWith(['/websites/leads'], { queryParams: undefined });
    expect(component.drawerType).toBeNull();
    expect(component.countKey('JOIN_REQUESTS')).toBe('CDASH.N_REQUESTS');
  });

  // ---- Accueil lot A (2026-12-28)

  const trends = (partial: Partial<DashboardTrends> = {}): DashboardTrends => ({
    adherence: [
      { from: '2026-10-07', to: '2026-10-13', done: 6, planned: 10, rate: 60 },
      { from: '2026-10-14', to: '2026-10-20', done: 62, planned: 80, rate: 78 },
    ],
    activeClients: [{ weekStart: '2026-10-12', count: 10 }, { weekStart: '2026-10-19', count: 12 }],
    received: [
      { month: '2026-09', currency: 'TND', amountMinor: 38000, amount: '380.00' },
      { month: '2026-10', currency: 'TND', amountMinor: 45000, amount: '450.00' },
    ],
    ...partial,
  });

  it('shows « Encaissé ce mois » instead of the check-ins when the payments are set up, with the curves', () => {
    dashboard.getTrends.and.returnValue(of(trends()));
    payments.account.and.returnValue(of({ stripeConnected: true, paypalConnected: false } as any));
    create(summary());

    expect(component.showReceived).toBeTrue();
    expect(component.showToReview).toBeFalse();
    expect(fixture.nativeElement.querySelectorAll('.kpi').length).toBe(3);
    expect(text()).toContain('CDASH.KPI.RECEIVED');
    expect(component.receivedThisMonth).toContain('450');
    expect(component.receivedLastMonth).toContain('380');
    expect(component.receivedPoints.map((p) => p.value)).toEqual([0, 0, 0, 0, 38000, 45000]);
    expect(component.adherencePoints.map((p) => p.value)).toEqual([60, 78]);
    expect(component.clientPoints.map((p) => p.value)).toEqual([10, 12]);
    expect(fixture.nativeElement.querySelectorAll('app-sparkline').length).toBe(3);
  });

  it('keeps « Questionnaires à relire » when nothing is linked nor received, and reads no curve in a team space', () => {
    dashboard.getTrends.and.returnValue(of(trends({ received: [] })));
    payments.account.and.returnValue(of({ stripeConnected: false, paypalConnected: false } as any));
    create(summary());
    expect(component.showReceived).toBeFalse();
    expect(component.showToReview).toBeTrue();

    dashboard.getTrends.calls.reset();
    payments.account.calls.reset();
    spyOn(TestBed.inject(TeamSpaceService), 'isTeamSpace').and.returnValue(true);
    create(summary());
    expect(dashboard.getTrends).not.toHaveBeenCalled();
    expect(payments.account).not.toHaveBeenCalled();
    expect(component.showReceived).toBeFalse();
  });

  it('reads the counts again when a client is marked « Fait » in the drawer', () => {
    create(summary());
    dashboard.getSummary.calls.reset();
    dashboard.getSummary.and.returnValue(of(summary({ todoClients: 8 })));
    component.loadSummary();
    expect(dashboard.getSummary).toHaveBeenCalledTimes(1);
    expect(component.summary?.todoClients).toBe(8);
  });
});
