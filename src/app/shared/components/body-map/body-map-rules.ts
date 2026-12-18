/**
 * Carte du corps (2026-12-18, comme l'app mobile, lib/widgets/workout/body_map.dart) : quels muscles de la carte
 * touche un exercice, combien d'exercices par muscle, par matériel et par type. Fonctions pures, sans Angular,
 * testées par tests/body-map-rules.test.cjs.
 */

/** Les muscles de la carte, avec les codes des exercices (exercise.muscle). */
export const BODY_MAP_MUSCLES = [
  'SHOULDERS', 'CHEST', 'BICEPS', 'FOREARMS', 'CORE', 'QUADRICEPS',
  'BACK', 'TRICEPS', 'GLUTES', 'HAMSTRINGS', 'CALVES',
];

export const BODY_MAP_EQUIPMENT = [
  'DUMBBELL', 'BARBELL', 'KETTLEBELL', 'CABLE', 'MACHINE', 'BAND', 'PULL_UP_BAR', 'BODYWEIGHT', 'OTHER',
];

/** '' = tous les types. « Force » compte avec « Musculation » : la même chose pour le coach. */
export type BodyTypeGroup = '' | 'MUSCULATION' | 'CARDIO';

/** Anciens groupes larges : un exercice « Bras » compte pour biceps, triceps et avant-bras. */
const BROAD_GROUPS: Record<string, string[]> = {
  ARMS: ['BICEPS', 'TRICEPS', 'FOREARMS'],
  LEGS: ['QUADRICEPS', 'HAMSTRINGS', 'CALVES'],
};

const ALIASES: Record<string, string> = {
  ABS: 'CORE', ABDOMINALS: 'CORE', QUADS: 'QUADRICEPS', DELTS: 'SHOULDERS', LATS: 'BACK', PECS: 'CHEST',
};

export interface BodyMapExercise {
  muscle?: string | null;
  secondaryMuscles?: string[] | null;
  equipment?: string | null;
  secondaryEquipment?: string[] | null;
  type?: string | null;
}

function musclesOfOne(muscle: string | null | undefined): string[] {
  const code = String(muscle ?? '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (!code) return [];
  const normalized = ALIASES[code] ?? code;
  if (BROAD_GROUPS[normalized]) return BROAD_GROUPS[normalized];
  return BODY_MAP_MUSCLES.includes(normalized) ? [normalized] : [];
}

/** Les muscles de la carte que touche un exercice : son muscle principal et ses muscles secondaires. */
export function bodyMusclesOf(exercise: BodyMapExercise | null | undefined): string[] {
  if (!exercise) return [];
  const all = [exercise.muscle, ...(exercise.secondaryMuscles ?? [])].flatMap(musclesOfOne);
  return [...new Set(all)];
}

export function bodyEquipmentOf(exercise: BodyMapExercise | null | undefined): string[] {
  if (!exercise) return [];
  return [...new Set([exercise.equipment, ...(exercise.secondaryEquipment ?? [])].filter((e): e is string => !!e))];
}

export function bodyTypeGroup(type: string | null | undefined): BodyTypeGroup | string {
  const t = String(type ?? '').toUpperCase();
  return t === 'STRENGTH' ? 'MUSCULATION' : t;
}

export interface BodyFilter {
  type: BodyTypeGroup;
  muscles: string[];
  equipment: string[];
}

export const EMPTY_BODY_FILTER: BodyFilter = { type: '', muscles: [], equipment: [] };

export function hasBodyFilter(filter: BodyFilter | null | undefined): boolean {
  return !!filter && (!!filter.type || filter.muscles.length > 0 || filter.equipment.length > 0);
}

/**
 * Vrai si l'exercice passe le filtre : son type, au moins un des muscles choisis (principal ou secondaire), au moins un
 * des matériels choisis. `skip` laisse une partie de côté (pour compter ce que donnerait chaque choix).
 */
export function matchesBodyFilter(exercise: BodyMapExercise, filter: BodyFilter, skip?: 'type' | 'muscles' | 'equipment'): boolean {
  if (skip !== 'type' && filter.type && bodyTypeGroup(exercise.type) !== filter.type) return false;
  if (skip !== 'muscles' && filter.muscles.length && !bodyMusclesOf(exercise).some((m) => filter.muscles.includes(m))) return false;
  if (skip !== 'equipment' && filter.equipment.length && !bodyEquipmentOf(exercise).some((e) => filter.equipment.includes(e))) return false;
  return true;
}

/** Combien d'exercices pour chaque choix d'une étape, les autres étapes gardées. */
export function countBy(list: BodyMapExercise[], filter: BodyFilter, step: 'type' | 'muscles' | 'equipment'): Record<string, number> {
  const counts: Record<string, number> = {};
  const add = (key: string) => (counts[key] = (counts[key] ?? 0) + 1);
  for (const exercise of list) {
    if (!matchesBodyFilter(exercise, filter, step)) continue;
    add('');
    if (step === 'type') {
      const group = bodyTypeGroup(exercise.type);
      if (group === 'MUSCULATION' || group === 'CARDIO') add(group);
    } else if (step === 'muscles') {
      bodyMusclesOf(exercise).forEach(add);
    } else {
      bodyEquipmentOf(exercise).forEach(add);
    }
  }
  return counts;
}

/** Bleu plus ou moins fort selon le nombre d'exercices (0 : gris ; le muscle choisi : bleu plein). */
export function muscleShade(count: number, max: number): number {
  if (!count || !max) return 0;
  return 0.25 + 0.35 * Math.min(1, count / max);
}
