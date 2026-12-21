import { of } from 'rxjs';
import { WorkoutPlanFacade } from './workout-plan.facade';

/**
 * Panneau « Ajouter un exercice » de l'éditeur (2026-12-19) : toute la liste lue une fois, puis la recherche,
 * « Mes exercices » et la rangée « Corps / Muscles / Matériel » se font ici, 10 par page.
 */
describe('WorkoutPlanFacade: the exercise panel filters its whole list', () => {
  const exercise = (i: number, extra: Record<string, unknown> = {}) => ({
    id: 'e' + i, name: 'Exercice ' + i, type: 'MUSCULATION', muscle: 'BACK', equipment: 'MACHINE', isTemplate: true, ...extra,
  });
  const list = [
    exercise(1, { name: 'Développé couché', muscle: 'CHEST', equipment: 'BARBELL' }),
    exercise(2, { name: 'Pompes', muscle: 'CHEST', equipment: 'BODYWEIGHT', createdBy: 'coach-1', isTemplate: false }),
    exercise(3, { name: 'Course', type: 'CARDIO', muscle: null, equipment: 'MACHINE' }),
    ...Array.from({ length: 12 }, (_, i) => exercise(10 + i)),
  ];

  let service: any;
  let facade: WorkoutPlanFacade;

  beforeEach(() => {
    service = {
      getExercises: jasmine.createSpy('getExercises').and.callFake((page: number) =>
        of({ content: page === 0 ? list : [], totalPages: 1, totalElements: list.length, size: 500, number: page })),
    };
    const settings = {
      shouldShowExerciseWeight: () => true, shouldAutoFillWorkoutDefaults: () => false, getWorkoutSets: () => 3,
      getCardioSets: () => 1, getRestSeconds: () => 60, getCardioMinutes: () => 20, getWorkoutReps: () => 10,
      convertWeightToKg: (n: number) => n, convertWeightFromKg: (n: number) => n, getWeightUnit: () => 'kg',
    };
    facade = new WorkoutPlanFacade(service, {} as any, settings as any);
    facade.loadExercisesFromAPI();
  });

  it('reads the whole list once (big pages, no filter sent), shows the first 10', () => {
    expect(service.getExercises).toHaveBeenCalledWith(0, 500, {}, true);
    expect(facade.totalExercises).toBe(15);
    expect(facade.totalPages).toBe(2);
    expect(facade.exerciseDatabase.length).toBe(10);
    facade.nextPage();
    expect(facade.exerciseDatabase.length).toBe(5);
    expect(service.getExercises).toHaveBeenCalledTimes(1);
  });

  it('muscles and equipment ticked together, then back to the first page', () => {
    facade.nextPage();
    facade.setBodyFilter({ type: '', muscles: ['CHEST'], equipment: ['BARBELL', 'BODYWEIGHT'] });
    expect(facade.page).toBe(0);
    expect(facade.exerciseDatabase.map((e) => e.name)).toEqual(['Développé couché', 'Pompes']);
    facade.setBodyFilter({ type: 'CARDIO', muscles: [], equipment: [] });
    expect(facade.exerciseDatabase.map((e) => e.name)).toEqual(['Course']);
  });

  it('« Mes exercices »: only the coach own ones, counted on the button', () => {
    expect(facade.myExerciseCount).toBe(1);
    facade.setMineOnly(true);
    expect(facade.exerciseDatabase.map((e) => e.name)).toEqual(['Pompes']);
  });

  it('the search works on the list in memory, with the numbers of the row', () => {
    facade.searchQuery = 'pomp';
    facade.onFilterChange();
    expect(facade.exerciseDatabase.map((e) => e.name)).toEqual(['Pompes']);
    expect(facade.drawerBase.length).toBe(1);
  });

  it('an exercise created from the panel joins the list', () => {
    const created = facade.addCreatedExercise({ id: 'new', name: 'Squat bulgare', type: 'MUSCULATION', muscle: 'QUADRICEPS', createdBy: 'coach-1' } as any);
    expect(created.name).toBe('Squat bulgare');
    expect(facade.totalExercises).toBe(16);
    expect(facade.exerciseDatabase[0].name).toBe('Squat bulgare');
    expect(facade.myExerciseCount).toBe(2);
  });
});
