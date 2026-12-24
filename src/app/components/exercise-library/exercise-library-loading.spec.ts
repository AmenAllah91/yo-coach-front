import { Subject, of } from 'rxjs';

import { Exercise } from '@shared/models/exercice.models';
import { ExerciseLibraryComponent } from './exercise-library.component';

/**
 * The library kept for the visit (2026-12-19): opened again, it shows at once and reads the server quietly;
 * a save or a delete changes one exercise, the library is not read again.
 */
describe('ExerciseLibraryComponent: the list kept for the visit', () => {
  const mine = (): Exercise[] => [{ id: 'm1', name: 'Curl maison', type: 'MUSCULATION', muscle: 'BICEPS', equipment: 'DUMBBELL' } as Exercise];
  const templates = (): Exercise[] => [
    { id: 't1', name: 'Squat barre', type: 'MUSCULATION', muscle: 'QUADRICEPS', equipment: 'BARBELL' } as Exercise,
    { id: 't2', name: 'Course', type: 'CARDIO', muscle: 'CORE', equipment: 'BODYWEIGHT' } as Exercise,
  ];

  let mine$: Subject<Exercise[]>;
  let templates$: Subject<Exercise[]>;
  let service: any;

  const library = (): ExerciseLibraryComponent => {
    const component = new ExerciseLibraryComponent(service, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any);
    component.currentUserId = 'coach-1';
    return component;
  };

  const answer = () => {
    mine$.next(mine());
    mine$.complete();
    templates$.next(templates());
    templates$.complete();
  };

  beforeEach(() => {
    mine$ = new Subject();
    templates$ = new Subject();
    service = {
      libraryCache: null,
      getAllMyExercises: jasmine.createSpy('getAllMyExercises').and.callFake(() => mine$),
      getAllTemplateExercises: jasmine.createSpy('getAllTemplateExercises').and.callFake(() => templates$),
    };
  });

  it('first visit: waits for both lists (with the loader), then keeps them', () => {
    const component = library();
    component.loadAllExercises();
    expect(component.isLoading).toBeTrue();
    expect(service.getAllMyExercises).toHaveBeenCalledWith(false);

    answer();
    expect(component.isLoading).toBeFalse();
    expect(component.allExercises.map((e) => e.id)).toEqual(['t1', 't2', 'm1']);
    expect(service.libraryCache.key).toBe('coach-1|');
    expect(service.libraryCache.mine.length).toBe(1);
  });

  it('opened again: the kept list shows at once, the server is read without the loader', () => {
    service.libraryCache = { key: 'coach-1|', mine: mine(), templates: templates() };
    const component = library();
    component.loadAllExercises();
    expect(component.isLoading).toBeFalse();
    expect(component.allExercises.map((e) => e.id)).toEqual(['t1', 't2', 'm1']);
    expect(service.getAllMyExercises).toHaveBeenCalledWith(true);
    expect(service.getAllTemplateExercises).toHaveBeenCalledWith(true);
  });

  it('a list kept for another coach (or team space) is not shown', () => {
    service.libraryCache = { key: 'coach-2|', mine: mine(), templates: templates() };
    const component = library();
    component.loadAllExercises();
    expect(component.isLoading).toBeTrue();
    expect(component.allExercises).toEqual([]);
  });

  it('an exercise opened before the list was read again is still the coach\'s (edit, delete)', () => {
    service.libraryCache = { key: 'coach-1|', mine: mine(), templates: templates() };
    const component = library();
    component.loadAllExercises();
    const opened = component.allExercises.find((e) => e.id === 'm1')!;
    answer(); // new objects
    expect(component.isCustomExercise(opened)).toBeTrue();
    expect(component.isCustomExercise(component.allExercises.find((e) => e.id === 't1')!)).toBeFalse();
  });

  it('a save changes one exercise in place, a delete takes one out: nothing is read again', () => {
    const component = library();
    component.loadAllExercises();
    answer();
    service.getAllMyExercises.calls.reset();

    (component as any).keepSaved({ id: 'm1', name: 'Curl marteau', type: 'MUSCULATION', muscle: 'BICEPS', equipment: 'DUMBBELL' });
    (component as any).keepSaved({ id: 'm2', name: 'Pompes', type: 'MUSCULATION', muscle: 'CHEST', equipment: 'BODYWEIGHT' });
    expect(component.allExercises.map((e) => e.name)).toEqual(['Squat barre', 'Course', 'Curl marteau', 'Pompes']);
    expect(service.libraryCache.mine.map((e: Exercise) => e.id)).toEqual(['m1', 'm2']);

    (component as any).dropDeleted('m1');
    expect(component.allExercises.map((e) => e.id)).toEqual(['t1', 't2', 'm2']);
    expect(service.libraryCache.mine.map((e: Exercise) => e.id)).toEqual(['m2']);
    expect(service.getAllMyExercises).not.toHaveBeenCalled();
  });

  it('an answer asked before a change made meanwhile does not undo it', () => {
    service.libraryCache = { key: 'coach-1|', mine: mine(), templates: templates() };
    const component = library();
    component.loadAllExercises(); // reads quietly…
    (component as any).keepSaved({ id: 'm2', name: 'Pompes', type: 'MUSCULATION', muscle: 'CHEST', equipment: 'BODYWEIGHT' });
    answer(); // …the server's answer, from before the save
    expect(component.allExercises.map((e) => e.id)).toContain('m2');
  });

  it('one list failing on the first visit leaves the other one, and nothing is kept', () => {
    const failing = new Subject<Exercise[]>();
    service.getAllMyExercises.and.returnValue(failing);
    service.getAllTemplateExercises.and.returnValue(of(templates()));
    const component = library();
    component.loadAllExercises();
    failing.error(new Error('down'));
    expect(component.allExercises.map((e) => e.id)).toEqual(['t1', 't2']);
    expect(service.libraryCache).toBeNull();
  });

  it('a team: an assistant changes only his own exercises, and finds them with « Les miens »', () => {
    const team = { locked: (e: Exercise) => e.authorId !== 'sami', isMine: (e: Exercise) => e.authorId === 'sami' };
    const component = new ExerciseLibraryComponent(service, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any, team as any);
    component.currentUserId = 'coach-1';
    component.loadAllExercises();
    mine$.next([...mine(), { id: 'm2', name: 'Rowing de Sami', type: 'MUSCULATION', authorId: 'sami' } as Exercise]);
    mine$.complete();
    templates$.next(templates());
    templates$.complete();
    const byId = (id: string) => component.allExercises.find((e) => e.id === id)!;
    expect(component.canManageExercise(byId('m1'))).toBeFalse();
    expect(component.canShowExerciseActions(byId('m1'))).toBeFalse();
    expect(component.canManageExercise(byId('m2'))).toBeTrue();
    component.setMadeByMe(true);
    expect(component.filteredExercises.map((e) => e.id)).toEqual(['m2']);
    component.setMadeByMe(false);
    expect(component.filteredExercises.length).toBe(4);
  });
});
