import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { of } from 'rxjs';

import { ClientWorkoutsComponent } from './client-workouts.component';
import { ClientNutritionComponent } from '../client-nutrition/client-nutrition.component';
import { ProgramPauseState } from 'app/service/program-pause.state';

/** 2026-12-19: the coach's subscription is blocked: the client's programs are paused, those days are never late. */
describe('programs paused while the coach is blocked', () => {
  const route = {
    provide: ActivatedRoute,
    useValue: { paramMap: of(convertToParamMap({})), queryParamMap: of(convertToParamMap({})), queryParams: of({}), snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}), queryParams: {} } },
  };
  const daysAgo = (n: number) => {
    const date = new Date();
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() - n);
  };
  const key = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  let pause: ProgramPauseState;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ClientWorkoutsComponent, ClientNutritionComponent, HttpClientTestingModule, RouterTestingModule, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [route],
    }).compileComponents();
    pause = TestBed.inject(ProgramPauseState);
  });

  afterEach(() => document.body.classList.remove('client-workout-detail-open'));

  it('workouts: the card in place of the week, a paused day « Paused » (never late), the program read again at the end', () => {
    const fixture = TestBed.createComponent(ClientWorkoutsComponent);
    const component: any = fixture.componentInstance;
    const load = spyOn(component, 'load');
    pause.set(true, [{ from: key(daysAgo(3)), until: null }]);
    fixture.detectChanges();
    component.plans = [];
    component.loading = false;
    component.error = '';
    fixture.detectChanges();

    const page: HTMLElement = fixture.nativeElement;
    expect(page.querySelector('[data-test="program-paused"]')?.textContent).toContain('Your program is paused for now. Your coach has been told.');
    expect(page.querySelector('.list-empty')).toBeNull();

    const exercise = { id: 'squat', name: 'Squat', sets: [{ setNumber: 1, reps: 10 }] };
    const day = (n: number) => ({ id: 'd' + n, status: 'PENDING', workoutSessions: [{ name: 'Force', exercises: [exercise] }] });
    const paused = { plan: { id: 'p1' }, day: day(2), date: daysAgo(2) };
    const before = { plan: { id: 'p1' }, day: day(5), date: daysAgo(5) };
    expect(component.dayStatus(paused)).toBe('COACH_PAUSE');
    expect(component.statusChip(paused)).toEqual(jasmine.objectContaining({ label: 'Paused', icon: 'pause' }));
    expect(component.dayStatus(before)).toBe('OVERDUE');

    // The coach is unblocked: the card goes, the programs are read again; the paused days stay « Paused ».
    const calls = load.calls.count();
    pause.set(false, [{ from: key(daysAgo(3)), until: key(daysAgo(1)) }]);
    fixture.detectChanges();
    expect(load.calls.count()).toBe(calls + 1);
    expect(page.querySelector('[data-test="program-paused"]')).toBeNull();
    expect(component.dayStatus(paused)).toBe('COACH_PAUSE');
    fixture.destroy();
  });

  it('the coach’s preview of the client pages never shows the pause', () => {
    const fixture = TestBed.createComponent(ClientWorkoutsComponent);
    const component: any = fixture.componentInstance;
    component.previewMode = true;
    pause.set(true, [{ from: key(daysAgo(3)), until: null }]);
    expect(component.programsPaused).toBeFalse();
    expect(component.pausedDay(daysAgo(2))).toBeFalse();
    fixture.destroy();
  });

  it('nutrition: a past paused day is « Paused », never « Not logged »', () => {
    const fixture = TestBed.createComponent(ClientNutritionComponent);
    const component: any = fixture.componentInstance;
    pause.set(true, [{ from: key(daysAgo(3)), until: null }]);
    const paused = { plan: { id: 'n1' }, day: { id: 'n2', status: 'PENDING', meals: [] }, date: daysAgo(2) };
    const before = { plan: { id: 'n1' }, day: { id: 'n5', status: 'PENDING', meals: [] }, date: daysAgo(5) };
    expect(component.programsPaused).toBeTrue();
    expect(component.listStatus(paused)).toEqual(jasmine.objectContaining({ label: 'Paused', icon: 'pause' }));
    expect(component.listStatus(before).label).toBe('Not logged');
    fixture.destroy();
  });
});
