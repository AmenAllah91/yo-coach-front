/**
 * Exercise library (2026-12-09): the list filters with « Tous / Mes exercices », the line that tells « Musculation »
 * from « Force », and the « Créer « squat bulgare » » of the editor's exercise panel. Pure functions: no Angular
 * import, tested by tests/exercise-library-rules.test.cjs.
 */
import { exerciseErrors } from './exercise-validation';

export type ExerciseOwnerFilter = 'ALL' | 'MINE';

export interface ExerciseListFilters {
  search: string;
  equipment: string;
  muscle: string;
  type: string;
  owner: ExerciseOwnerFilter;
}

interface ListedExercise {
  name?: string;
  equipment?: string;
  muscle?: string;
  type?: string;
}

/** Every piece of equipment of an exercise: the main one, then the others (2026-12-17). */
export function exerciseEquipment(exercise: { equipment?: string | null; secondaryEquipment?: string[] | null } | null | undefined): string[] {
  if (!exercise) return [];
  const all = [exercise.equipment, ...(exercise.secondaryEquipment ?? [])].filter((e): e is string => !!e);
  return [...new Set(all)];
}

/** What the list shows: the search (name, equipment, muscle, type), the three menus, and « Mes exercices ». */
export function filterExercises<T extends ListedExercise & { secondaryEquipment?: string[] }>(list: T[], filters: ExerciseListFilters, isMine: (exercise: T) => boolean): T[] {
  const q = (filters.search || '').trim().toLowerCase();
  return (list || []).filter((exercise) => {
    const matchesSearch = !q
      || (exercise.name || '').toLowerCase().includes(q)
      || exerciseEquipment(exercise).some((e) => e.toLowerCase().includes(q))
      || !!exercise.muscle?.toLowerCase().includes(q)
      || !!exercise.type?.toLowerCase().includes(q);
    return matchesSearch
      && (!filters.equipment || exerciseEquipment(exercise).includes(filters.equipment))
      && (!filters.muscle || exercise.muscle === filters.muscle)
      && (!filters.type || exercise.type === filters.type)
      && (filters.owner !== 'MINE' || isMine(exercise));
  });
}

/**
 * An exercise of the editor's panel that the coach made (2026-12-19, « Mes exercices »). The panel's list holds the
 * coach's exercises, the system ones (no author) and YoCoach's public ones (isTemplate): the coach's have an author and
 * are not public.
 */
export function isOwnExercise(exercise: { isTemplate?: boolean | null; createdBy?: string | null } | null | undefined): boolean {
  return !!exercise && exercise.isTemplate !== true && !!String(exercise.createdBy ?? '').trim();
}

const HINTED_TYPES = ['MUSCULATION', 'STRENGTH', 'CARDIO'];

/** The line under « Type d'exercice »: what the chosen type is for, or how « Musculation » and « Force » differ. */
export function exerciseTypeHintKey(type: string | null | undefined): string {
  const value = String(type || '').toUpperCase();
  return HINTED_TYPES.includes(value) ? `EXERCISE_TYPE_HINT_${value}` : 'EXERCISE_TYPE_HINT_NONE';
}

/**
 * « Créer « squat bulgare » » under the results of the editor's exercise panel: the name typed (2 to 100 characters),
 * unless an exercise of the list already has exactly this name. '' when there is nothing to offer.
 */
export function quickExerciseName(search: string | null | undefined, results: { name?: string }[] | null | undefined): string {
  const name = String(search ?? '').trim();
  if (Array.from(name).length < 2 || Array.from(name).length > 100) return '';
  const same = name.toLowerCase();
  return (results || []).some((exercise) => (exercise?.name || '').trim().toLowerCase() === same) ? '' : name;
}

export interface QuickExerciseDraft {
  name: string;
  type: string;
  muscle: string;
  equipment: string;
}

/** The same rules as the library's window (name, type, equipment, muscle), without the video and the description. */
export function quickExerciseErrors(draft: QuickExerciseDraft): Record<string, string> {
  return exerciseErrors({
    name: draft.name || '', type: draft.type || '', equipment: draft.equipment || '', muscle: draft.muscle || '',
    description: '', youtube: '', hasVideo: false, existingNames: [],
  });
}

/** The exercise sent to POST /api/exercise-ref, as the library builds a coach exercise without video nor image. */
export function quickExercisePayload(draft: QuickExerciseDraft): Record<string, unknown> {
  return {
    name: draft.name.trim(), type: draft.type, equipment: draft.equipment, muscle: draft.muscle,
    isTemplate: false, videoLink: '', description: '', createdBy: null, imageUrl: '', thumbnailUrl: '',
  };
}
