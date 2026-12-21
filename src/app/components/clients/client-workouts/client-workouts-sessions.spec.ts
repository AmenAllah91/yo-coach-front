import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { of } from 'rxjs';

import { ClientWorkoutsComponent } from './client-workouts.component';
import { workoutDayKey } from './workout-local-draft';
import {
  applyWorkoutSessionUpdate, hasSeveralSessions, sessionStatus, sessionTitle, sessionView,
} from '../shared/workout-session-log';

/** Two workouts in a day (« Cardio » then « Musculation »): each started and finished on its own (2026-12-15). */
describe('several workouts in a day, one at a time', () => {
  const twoWorkouts = (extra: any = {}) => ({
    id: 'd1',
    dayNumber: 1,
    status: 'PENDING',
    clientExerciseLogs: [],
    workoutSessions: [
      { name: 'Cardio', exercises: [{ id: 'run', name: 'Course', type: 'CARDIO', duration: 20, sets: [{ setNumber: 1 }] }] },
      { name: 'Musculation', exercises: [
        { id: 'squat', name: 'Squat', sets: [{ setNumber: 1, reps: 10 }] },
        { id: 'bench', name: 'Bench', sets: [{ setNumber: 1, reps: 8 }] },
      ] },
    ],
    ...extra,
  });

  describe('the rules (same as the server and the app)', () => {
    it('gives each workout its status; a day logged as a whole gives its status to each', () => {
      expect(hasSeveralSessions(twoWorkouts())).toBeTrue();
      expect(sessionStatus(twoWorkouts(), 0)).toBe('PENDING');
      expect(sessionStatus(twoWorkouts({ status: 'COMPLETED' }), 1)).toBe('COMPLETED');
      const cardioDone = twoWorkouts({ status: 'IN_PROGRESS', sessionProgress: [{ index: 0, status: 'COMPLETED' }] });
      expect(sessionStatus(cardioDone, 0)).toBe('COMPLETED');
      expect(sessionStatus(cardioDone, 1)).toBe('PENDING');
    });

    it('shows one workout alone, with its own sets and a key of its own', () => {
      const day = twoWorkouts({
        clientExerciseLogs: [{ exerciseId: 'run', sessionIndex: 0 }, { exerciseId: 'squat', sessionIndex: 1 }],
        sessionProgress: [{ index: 1, status: 'IN_PROGRESS', workoutElapsedSeconds: 300 }],
      });
      const view = sessionView(day, 1);
      expect(hasSeveralSessions(view)).toBeFalse();
      expect(view.workoutSessions.length).toBe(1);
      expect(view.clientExerciseLogs.map((l: any) => l.exerciseId)).toEqual(['squat']);
      expect(view.workoutElapsedSeconds).toBe(300);
      expect(workoutDayKey(view)).toBe('d1#1');
      expect(workoutDayKey(day)).toBe('d1');
    });

    it('names a workout without a name « Séance 2 »', () => {
      const day = twoWorkouts();
      day.workoutSessions[1].name = 'Main Session';
      expect(sessionTitle(day, 1, true)).toBe('Séance 2');
    });

    it('works the day out from its workouts', () => {
      const day = twoWorkouts();
      applyWorkoutSessionUpdate(day, { sessionIndex: 0, status: 'COMPLETED', workoutElapsedSeconds: 600, clientExerciseLogs: [{ exerciseId: 'run' }] });
      expect(day.status).toBe('IN_PROGRESS');
      applyWorkoutSessionUpdate(day, {
        sessionIndex: 1, status: 'MISSED', overallWorkoutNote: 'Pas le temps',
      });
      expect(day.status).toBe('COMPLETED');
      expect((day as any).workoutElapsedSeconds).toBe(600);
      expect((day as any).overallWorkoutNote).toBe('Musculation : Pas le temps');
      expect(day.clientExerciseLogs.map((l: any) => l.exerciseId)).toEqual(['run']);
    });
  });

  describe('the client page', () => {
    let component: any;
    let fixture: any;
    const today = () => {
      const date = new Date();
      return new Date(date.getFullYear(), date.getMonth(), date.getDate());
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
    });

    afterEach(() => {
      component.stopTimer?.();
      document.body.classList.remove('client-workout-detail-open');
    });

    it('opens the day on its workouts, each with its title, status and own start', () => {
      const day = twoWorkouts({ status: 'IN_PROGRESS', sessionProgress: [{ index: 0, status: 'COMPLETED' }] });
      component.openDay({ plan: { id: 'p1', name: 'Force', workoutDays: [day] }, day, date: today() });
      expect(component.view).toBe('sessions');
      expect(component.item).toBeNull();
      const cards = component.sessionCards;
      expect(cards.map((c: any) => c.title)).toEqual(['Cardio', 'Musculation']);
      expect(cards[0].finished).toBeTrue();
      expect(cards[1].finished).toBeFalse();
      expect(cards[1].exercises).toBe(2);
      fixture.detectChanges();
      const titles = Array.from(fixture.nativeElement.querySelectorAll('.session-card h3')).map((h: any) => h.textContent.trim());
      expect(titles).toEqual(['Cardio', 'Musculation']);
      expect(fixture.nativeElement.querySelectorAll('.session-card__action').length).toBe(2);
    });

    it('starts only the workout picked: its exercises, and every save carries its place', () => {
      const day = twoWorkouts();
      const plan = { id: 'p1', name: 'Force', workoutDays: [day] };
      component.openDay({ plan, day, date: today() });
      component.openSession(1);
      expect(component.view).toBe('day');
      expect(component.runExercises.map((r: any) => r.exercise.id)).toEqual(['squat', 'bench']);
      component.startWorkout();
      const payload = component.payload('IN_PROGRESS', false);
      expect(payload.sessionIndex).toBe(1);
      expect(payload.clientExerciseLogs.map((l: any) => l.exerciseId)).toEqual(['squat', 'bench']);
      // The whole day on the workouts page follows at once.
      component.applyToDay(payload);
      expect(day.status).toBe('IN_PROGRESS');
      expect(sessionStatus(day, 1)).toBe('IN_PROGRESS');
      expect(sessionStatus(day, 0)).toBe('PENDING');
      // « Retour »: back to the day's workouts, not the week.
      spyOn(component, 'load');
      component.backToList();
      expect(component.view).toBe('sessions');
    });

    it('a day of one workout opens as before', () => {
      const day = twoWorkouts();
      day.workoutSessions.pop();
      component.openDay({ plan: { id: 'p1', name: 'Force', workoutDays: [day] }, day, date: today() });
      expect(component.view).toBe('day');
      expect(component.payload('IN_PROGRESS', false).sessionIndex).toBeUndefined();
    });
  });
});
