import { TestBed } from '@angular/core/testing';
import { SimpleChange } from '@angular/core';
import { of, Subject } from 'rxjs';
import { CoachDashboardService } from 'app/service/coach-dashboard.service';
import { CoachSettingsService } from 'app/service/coach-settings.service';
import { YoMateService } from 'app/service/yomate.service';
import { FeatureSwitchService } from 'app/service/feature-switch.service';
import { TeamSpaceService } from 'app/service/team-space.service';
import { ClientTrends, ClientWins } from 'app/template/client-insights';
import { ClientTrendsComponent } from './client-trends.component';
import { ClientWinsComponent } from './client-wins.component';
import { ClientFenkoReviewComponent } from './client-fenko-review.component';

/** Fiche client D1, D3, D4 (2026-12-29): « Faire le point », the 8-week curves and the client's wins. */
describe('fiche client: Fenko review, curves and wins', () => {
  const settings = {
    getWeightUnit: () => 'kg',
    convertWeightFromKg: (value: number | null) => value,
  };

  function setup(answers: { trends?: Subject<ClientTrends>; wins?: Subject<ClientWins> } = {}) {
    const dashboard = {
      getClientTrends: jasmine.createSpy('getClientTrends').and.callFake(() => answers.trends ?? of(null)),
      getClientWins: jasmine.createSpy('getClientWins').and.callFake(() => answers.wins ?? of(null)),
    };
    const yomate = { openChat: jasmine.createSpy('openChat'), available: () => true };
    const switches = { isOn: (code: string) => code === 'ai.yomate' };
    const team = { isTeamSpace: () => false };
    TestBed.configureTestingModule({
      imports: [ClientTrendsComponent, ClientWinsComponent, ClientFenkoReviewComponent],
      providers: [
        { provide: CoachDashboardService, useValue: dashboard },
        { provide: CoachSettingsService, useValue: settings },
        { provide: YoMateService, useValue: yomate },
        { provide: FeatureSwitchService, useValue: switches },
        { provide: TeamSpaceService, useValue: team },
      ],
    });
    return { dashboard, yomate, team };
  }

  const week = (from: string, extra: object = {}) => ({ from, to: from, ...extra });

  it('the curves open on the first tab with something to show, and hide the tabs of a module not seen', () => {
    const trends = new Subject<ClientTrends>();
    setup({ trends });
    const fixture = TestBed.createComponent(ClientTrendsComponent);
    fixture.componentInstance.clientId = 'c1';
    fixture.componentInstance.fr = true;
    fixture.componentInstance.ngOnChanges({ clientId: new SimpleChange(null, 'c1', true) });
    trends.next({
      clientId: 'c1', training: true, nutrition: false, tracking: true, targetWeightKg: null,
      weeks: [week('2026-11-02', { planned: 0, done: 0 }), week('2026-11-09', { planned: 0, weightKg: 80 }),
        week('2026-11-16', { planned: 0, weightKg: 79 })],
    });
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('[data-test="trend-tab-eaten"]')).withContext('no nutrition for this reader').toBeNull();
    expect(el.querySelector('[data-test="trend-weight"]')).withContext('nothing planned: the weight first').not.toBeNull();
    expect(el.textContent).toContain('Évolution sur la période');

    (el.querySelector('[data-test="trend-tab-attendance"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('[data-test="trend-attendance"]')).not.toBeNull();
  });

  it('an answer for the previous client is dropped', () => {
    const trends = new Subject<ClientTrends>();
    setup({ trends });
    const fixture = TestBed.createComponent(ClientTrendsComponent);
    const c = fixture.componentInstance;
    c.clientId = 'c1';
    c.ngOnChanges({ clientId: new SimpleChange(null, 'c1', true) });
    c.clientId = 'c2';
    trends.next({ clientId: 'c1', training: true, nutrition: true, tracking: true, weeks: [week('2026-11-02', { planned: 2, done: 2 })] });
    expect(c.trends).toBeNull();
  });

  it('the wins: the run, the records in the coach unit, the habits; a sentence when there is none', () => {
    const wins = new Subject<ClientWins>();
    setup({ wins });
    const fixture = TestBed.createComponent(ClientWinsComponent);
    fixture.componentInstance.clientId = 'c1';
    fixture.componentInstance.fr = true;
    fixture.componentInstance.ngOnChanges({ clientId: new SimpleChange(null, 'c1', true) });
    wins.next({
      streak: 4, bestStreak: 6,
      records: [{ name: 'Squat', metric: 'WEIGHT', value: 95, previous: 90, date: '2026-12-26' }],
      habits: [{ name: 'Boire 2 L', days: 5 }],
    });
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[data-test="win-streak"]')?.textContent).toContain('4 séances d’affilée');
    expect(el.querySelector('[data-test="win-record"]')?.textContent).toContain('Squat · 95 kg');
    expect(el.querySelector('[data-test="win-record"]')?.textContent).toContain('avant 90 kg');
    expect(el.querySelector('[data-test="win-habit"]')?.textContent).toContain('5 jours d’affilée');

    fixture.componentInstance.apply({ streak: 1, bestStreak: 3, records: [], habits: [] });
    fixture.detectChanges();
    expect(el.textContent).toContain('Pas encore de victoire');
  });

  it('a timed record reads as minutes and seconds', () => {
    setup();
    const c = TestBed.createComponent(ClientWinsComponent).componentInstance;
    expect(c.amount({ name: 'Gainage', metric: 'SEC', value: 95, date: '2026-12-26' }, 95)).toBe('1:35');
    expect(c.amount({ name: 'Gainage', metric: 'SEC', value: 45, date: '2026-12-26' }, 45)).toBe('45 s');
  });

  it('« Faire le point »: Fenko opens with the request ready, never for an archived client nor a team space', () => {
    const { yomate, team } = setup();
    const fixture = TestBed.createComponent(ClientFenkoReviewComponent);
    const c = fixture.componentInstance;
    c.clientId = 'c1';
    c.fullName = 'Sami Ben Ali';
    c.firstName = 'Sami';
    c.fr = true;
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    (el.querySelector('[data-test="fenko-review"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    (el.querySelector('[data-test="fenko-review-4"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(yomate.openChat).toHaveBeenCalledTimes(1);
    const text = yomate.openChat.calls.mostRecent().args[0] as string;
    expect(text).toContain('identifiant c1');
    expect(text).toContain('4 dernières semaines');
    expect(c.open).toBeFalse();

    c.current = false;
    fixture.detectChanges();
    expect(el.querySelector('[data-test="fenko-review"]')).toBeNull();
    c.current = true;
    team.isTeamSpace = () => true;
    fixture.detectChanges();
    expect(el.querySelector('[data-test="fenko-review"]')).toBeNull();
  });
});
