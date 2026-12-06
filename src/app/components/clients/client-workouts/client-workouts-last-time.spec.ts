import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { of } from 'rxjs';

import { ClientWorkoutsComponent } from './client-workouts.component';

/** « Dernière fois » on the client's workout page: what the client did last time, above the sets and under each set. */
describe('ClientWorkoutsComponent last time', () => {
  let fixture: ComponentFixture<ClientWorkoutsComponent>;
  let component: any;
  let http: HttpTestingController;
  const isLastTime = (request: { url: string }) => request.url.endsWith('/api/me/exercise-history/last');

  /** The squat last time: 60 kg × 8, 8, 6, felt hard, a note, and 65 kg before that. */
  const lastTimes = [{
    key: 'squat', name: 'Squat', metric: 'WEIGHT', best: 65,
    last: {
      date: '2026-11-10', planId: 'p0', dayId: 'd0', difficulty: 'HARD', note: 'genou', value: 60,
      sets: [8, 8, 6].map((reps, index) => ({
        setNumber: index + 1, status: 'COMPLETED', reps, weight: 60, duration: null, durationSec: null,
        plannedReps: 8, plannedWeight: 60, plannedDuration: null, plannedDurationSec: null, occurrence: 1,
      })),
    },
  }];

  const open = () => {
    const now = new Date();
    component.openDay({
      plan: { id: 'p1', name: 'Plan', workoutDays: [] },
      day: {
        id: 'd1', dayNumber: 1, status: 'PENDING',
        workoutSessions: [{
          name: 'Legs',
          exercises: [
            {
              id: 'e1', name: 'Squat',
              sets: [
                { setNumber: 1, reps: 10, weight: 40, type: 'WARM_UP' },
                { setNumber: 2, reps: 8, weight: 62.5 }, { setNumber: 3, reps: 8, weight: 62.5 }, { setNumber: 4, reps: 8, weight: 62.5 },
              ],
            },
            { id: 'e2', name: 'Plank', measure: 'TIME', sets: [{ setNumber: 1, durationSec: 45 }] },
          ],
        }],
      },
      date: new Date(now.getFullYear(), now.getMonth(), now.getDate()),
    });
  };
  const answer = () => {
    const request = http.expectOne(isLastTime);
    expect(request.request.params.get('dayId')).toBe('d1');
    expect(request.request.params.get('planId')).toBe('p1');
    request.flush(lastTimes);
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ClientWorkoutsComponent, HttpClientTestingModule, RouterTestingModule, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [{
        provide: ActivatedRoute,
        useValue: { paramMap: of(convertToParamMap({})), queryParamMap: of(convertToParamMap({})), queryParams: of({}), snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}), queryParams: {} } },
      }],
    }).compileComponents();
    fixture = TestBed.createComponent(ClientWorkoutsComponent);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    // The list of programs is not what is tested here.
    spyOn(component, 'load');
  });

  afterEach(() => {
    component.stopTimer();
    document.body.classList.remove('client-workout-detail-open');
  });

  it('asks the server when a day opens and writes « last time » for the exercises done before', () => {
    open();
    answer();
    const view = component.lastTimeOf(component.runExercises[0]);
    expect(view.done).toBe('60 kg × 8, 8, 6');
    expect(view.feel).toBe('Hard');
    expect(view.feelTone).toBe('hard');
    expect(view.record).toBe('65 kg');
    expect(view.note).toBe('“genou”');
    // Never done before: nothing.
    expect(component.lastTimeOf(component.runExercises[1])).toBeNull();
  });

  it('puts each set next to the same set last time; the warm-up has none', () => {
    open();
    answer();
    const run = component.runExercises[0];
    expect([0, 1, 2, 3].map(index => component.lastSetText(run, index))).toEqual([null, '60 kg × 8', '60 kg × 8', '60 kg × 6']);
  });

  it('turns green only once the set done today beats last time', () => {
    open();
    answer();
    const run = component.runExercises[0];
    expect(component.beatsLast(run, 1)).toBeFalse();
    run.sets[1].status = 'COMPLETED';
    expect(component.beatsLast(run, 1)).toBeTrue();
    // Heavier but fewer repetitions: not « better ».
    run.sets[2].status = 'COMPLETED';
    run.sets[2].reps = 6;
    expect(component.beatsLast(run, 2)).toBeFalse();
  });

  it('shows the box above the sets and a line under each set', () => {
    fixture.detectChanges();
    open();
    answer();
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    expect(page.querySelector('.last-time')?.textContent).toContain('Last time · ');
    expect(page.querySelector('.last-time__done')?.textContent?.trim()).toBe('60 kg × 8, 8, 6');
    expect(page.querySelectorAll('.set-last').length).toBe(3);
  });

  it('a failed read shows nothing, the workout works the same', () => {
    open();
    http.expectOne(isLastTime).flush('', { status: 500, statusText: 'Server Error' });
    expect(component.lastTimeOf(component.runExercises[0])).toBeNull();
    expect(component.runExercises[0].sets.length).toBe(4);
  });

  it('the coach’s preview of the client app asks nothing', () => {
    component.previewMode = true;
    open();
    http.expectNone(isLastTime);
  });
});
