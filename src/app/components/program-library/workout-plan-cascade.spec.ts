import { WorkoutPlanFacade } from './workout-plan.facade';

/** Recopie automatique des séries vers le bas (2026-12-18, comme l'app mobile). */
describe('WorkoutPlanFacade — recopie automatique des séries', () => {
  const settings = { shouldShowExerciseWeight: () => true, convertWeightToKg: (n: number) => n, getWeightUnit: () => 'kg' };
  let facade: WorkoutPlanFacade;
  let exercise: any;
  const sets = (...reps: number[]) => reps.map((r, i) => ({ setNumber: i + 1, reps: String(r), weight: 60, restMin: 1, restSec: 0, type: 'REGULAR' }));
  const reps = () => exercise.sets.map((s: any) => Number(s.reps));

  beforeEach(() => {
    facade = new WorkoutPlanFacade({} as any, {} as any, settings as any);
    exercise = { id: 'squat', name: 'Squat', type: 'MUSCULATION', sets: sets(10, 10, 10, 8) };
    const day: any = { dayNumber: 1, workoutSessions: [{ name: 'Séance', exercises: [exercise] }] };
    facade.days = [day];
    facade.selectedDay = day;
  });

  it('les séries du dessous qui avaient le même chiffre prennent le nouveau, jusqu’à la première différente', () => {
    facade.handleSetChange('squat', 0, 'reps', '12');
    expect(reps()).toEqual([12, 12, 12, 8]);
  });

  it('une série déjà touchée ne bouge plus (pyramide)', () => {
    facade.handleSetChange('squat', 1, 'reps', '9');
    expect(reps()).toEqual([10, 9, 9, 8]);
    facade.handleSetChange('squat', 0, 'reps', '12');
    expect(reps()).toEqual([12, 9, 9, 8]);
  });

  it('se fait touche par touche (6 puis 60) pour le poids', () => {
    facade.handleSetChange('squat', 0, 'weight', '7');
    facade.handleSetChange('squat', 0, 'weight', '70');
    expect(exercise.sets.map((s: any) => s.weight)).toEqual([70, 70, 70, 70]);
  });

  it('le repos aussi', () => {
    facade.setFieldChange(exercise, 1, 'rest', 90);
    expect(exercise.sets.map((s: any) => facade.restSeconds(s))).toEqual([60, 90, 90, 90]);
  });

  it('superset / circuit : même règle', () => {
    facade.groupSetChange(exercise, 0, 'value', 15);
    expect(reps()).toEqual([15, 15, 15, 8]);
  });
});
