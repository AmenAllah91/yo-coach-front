import type { Exercise, ExerciseSet } from './exercice.models';

/** The first set a new exercise gets in this place (alone or in a superset / circuit), and how it is measured. */
export interface SwapStart {
  set: ExerciseSet;
  measure: string | null;
}

/**
 * « Remplacer » (2026-12-07): the exercise chosen in the library takes the old one's place and keeps what the
 * coach typed: the sets, reps or time, weight, rest, the coach's note, its superset / circuit.
 * Cardio counts in minutes (seconds in a group), the other exercises in reps. When only one of the two is cardio,
 * the number of sets, their kind (warm-up…) and the rests stay, and the value comes from `start`.
 */
export function swapExercise(old: Exercise, fresh: Exercise, start: SwapStart): Exercise {
  const sameKind = (old.type === 'CARDIO') === (fresh.type === 'CARDIO');
  const oldSets = old.sets ?? [];
  const sets: ExerciseSet[] = !oldSets.length
    ? (fresh.sets ?? []).map((s) => ({ ...s }))
    : oldSets.map((s, i) =>
        sameKind
          ? { ...s }
          : {
              ...start.set,
              setNumber: i + 1,
              type: s.type ?? start.set.type,
              restMin: s.restMin ?? start.set.restMin,
              restSec: s.restSec ?? start.set.restSec,
            },
      );

  return {
    ...fresh,
    supersetGroupId: old.supersetGroupId ?? null,
    groupType: old.groupType ?? null,
    groupRestSec: old.groupRestSec ?? null,
    measure: sameKind ? (old.measure ?? null) : start.measure,
    coachNote: old.coachNote ?? fresh.coachNote,
    notes: old.notes ?? fresh.notes,
    sets,
  };
}
