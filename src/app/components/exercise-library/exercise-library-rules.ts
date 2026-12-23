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
  secondaryMuscles?: string[];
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

/**
 * 2026-12-23: the search ignores accents, case and dashes (« developpe » finds « Développé couché »), and reads the
 * coach's French words for muscles, equipment and types (« poitrine » finds the chest exercises, « haltères » the
 * dumbbell ones). Every word typed must be found somewhere.
 */
export function searchText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/œ/g, 'oe').replace(/æ/g, 'ae')
    .replace(/[_\-'’.,/()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** French (and common) words → the codes of exercise.muscle / equipment / type. Keys are written as searchText gives them. */
const SEARCH_WORDS: Record<string, string[]> = {
  poitrine: ['CHEST', 'PECS'], pectoraux: ['CHEST', 'PECS'], pectoral: ['CHEST', 'PECS'], pecs: ['CHEST', 'PECS'], torse: ['CHEST'],
  dos: ['BACK', 'LATS'], dorsaux: ['BACK', 'LATS'], dorsal: ['BACK', 'LATS'], trapezes: ['BACK'], lombaires: ['BACK'],
  epaules: ['SHOULDERS', 'DELTS'], epaule: ['SHOULDERS', 'DELTS'], deltoides: ['SHOULDERS', 'DELTS'], deltoide: ['SHOULDERS', 'DELTS'],
  bras: ['ARMS', 'BICEPS', 'TRICEPS', 'FOREARMS'], biceps: ['BICEPS'], triceps: ['TRICEPS'], avant: ['FOREARMS'],
  abdos: ['CORE', 'ABS', 'ABDOMINALS'], abdominaux: ['CORE', 'ABS', 'ABDOMINALS'], ventre: ['CORE', 'ABS'], gainage: ['CORE'],
  sangle: ['CORE'], tronc: ['CORE'], obliques: ['CORE'],
  jambes: ['LEGS', 'QUADRICEPS', 'HAMSTRINGS', 'CALVES', 'GLUTES'], cuisses: ['QUADRICEPS', 'QUADS', 'HAMSTRINGS'],
  quadriceps: ['QUADRICEPS', 'QUADS'], quadri: ['QUADRICEPS', 'QUADS'], quads: ['QUADRICEPS', 'QUADS'],
  ischios: ['HAMSTRINGS'], ischio: ['HAMSTRINGS'], ischiojambiers: ['HAMSTRINGS'],
  fessiers: ['GLUTES'], fesses: ['GLUTES'], fessier: ['GLUTES'], mollets: ['CALVES'], mollet: ['CALVES'],
  halteres: ['DUMBBELL'], haltere: ['DUMBBELL'], barre: ['BARBELL', 'PULL_UP_BAR'], poulie: ['CABLE'], cable: ['CABLE'],
  elastique: ['BAND'], kettlebell: ['KETTLEBELL'], traction: ['PULL_UP_BAR'], tractions: ['PULL_UP_BAR'],
  musculation: ['MUSCULATION', 'STRENGTH'], muscu: ['MUSCULATION', 'STRENGTH'], force: ['STRENGTH'],
};

function wordCodes(word: string): string[] {
  if (SEARCH_WORDS[word]) return SEARCH_WORDS[word];
  // « pect », « epaul », « fess »: the beginning of a word is enough from 4 letters.
  if (word.length < 4) return [];
  return [...new Set(Object.keys(SEARCH_WORDS).filter((key) => key.startsWith(word)).flatMap((key) => SEARCH_WORDS[key]))];
}

/** Whether an exercise answers the search typed (accents, case and French muscle words included). */
export function exerciseMatchesSearch(exercise: ListedExercise & { secondaryEquipment?: string[]; secondaryMuscles?: string[] } | null | undefined, search: string | null | undefined): boolean {
  const query = searchText(search);
  if (!query) return true;
  if (!exercise) return false;
  const codes = [exercise.muscle, ...(exercise.secondaryMuscles ?? []), ...exerciseEquipment(exercise), exercise.type]
    .filter((code): code is string => !!code)
    .map((code) => String(code).trim().toUpperCase().replace(/[\s-]+/g, '_'));
  const haystack = searchText([exercise.name, ...codes].join(' '));
  if (haystack.includes(query)) return true;
  return query.split(' ').every((word) => haystack.includes(word) || wordCodes(word).some((code) => codes.includes(code)));
}

/** What the list shows: the search (name, equipment, muscle, type), the three menus, and « Mes exercices ». */
export function filterExercises<T extends ListedExercise & { secondaryEquipment?: string[]; secondaryMuscles?: string[] }>(list: T[], filters: ExerciseListFilters, isMine: (exercise: T) => boolean): T[] {
  return (list || []).filter((exercise) => {
    return exerciseMatchesSearch(exercise, filters.search)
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

/** Two exercise names that are the same for the coach: accents, case, dashes and spaces ignored (2026-12-23). */
export function sameExerciseName(a: unknown, b: unknown): boolean {
  const left = searchText(a);
  return !!left && left === searchText(b);
}

/** The exercise of the whole library (not only the page shown) that already has this name, if any. */
export function findSameExercise<T extends { name?: string }>(name: string | null | undefined, library: T[] | null | undefined): T | null {
  const value = String(name ?? '').trim();
  if (!value) return null;
  return (library || []).find((exercise) => sameExerciseName(exercise?.name, value)) ?? null;
}

/**
 * « Créer « squat bulgare » » under the results of the editor's exercise panel: the name typed (2 to 100 characters),
 * unless an exercise of the library already has this name (accents and case ignored). '' when there is nothing to offer.
 */
export function quickExerciseName(search: string | null | undefined, results: { name?: string }[] | null | undefined): string {
  const name = String(search ?? '').trim();
  if (Array.from(name).length < 2 || Array.from(name).length > 100) return '';
  return findSameExercise(name, results) ? '' : name;
}

/** The server's 409 EXERCISE_EXISTS: { id, name, yocoach } of the exercise found, or null for another error. */
export function exerciseExistsError(error: any): { id: string; name: string; yocoach: boolean } | null {
  const body = error?.error;
  if (error?.status !== 409 || body?.code !== 'EXERCISE_EXISTS') return null;
  const params = body?.params || {};
  return { id: String(params.id ?? ''), name: String(params.name ?? ''), yocoach: params.yocoach === true };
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
