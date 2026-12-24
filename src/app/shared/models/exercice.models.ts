export type WorkoutSetType = 'REGULAR' | 'WARM_UP' | 'DROP_SET' | 'FAILURE';

export interface ExerciseSet {
  reps?: string;
  weight?: number | null;
  duration?: number;
  /** Secondes, quand l'exercice est mesuré au temps (measure = 'TIME'). */
  durationSec?: number | null;
  restMin?: number;
  restSec?: number;
  setNumber?: number;
  type?: WorkoutSetType;
}

export interface ExerciseRef {
  id?: string;
  name?: string;
  videoLink?: string;
  videoUrl?: string;
  imageUrl?: string;
  image?: string;
  thumbnailUrl?: string;
  photoUrl?: string;
  description?: string;
  type?: string;
  muscle?: string;
  /** Other muscles the exercise also works (never the main one). */
  secondaryMuscles?: string[];
  equipment?: string;
  /** Other equipment the exercise also needs (never the main one). */
  secondaryEquipment?: string[];
  createdBy?: string;
  /** Who made it in a team (2026-12-24); null or absent: the head coach. */
  authorId?: string | null;
  isTemplate?: boolean;
}

export interface Exercise {
  id?: string;
  name?: string;
  dayOfWeek?: string;
  restDay?: boolean;
  exerciseRef?: ExerciseRef;
  type?: string;
  duration?: number;

  supersetGroupId?: string | null;
  /** 'SUPERSET' | 'CIRCUIT' quand supersetGroupId est rempli (null = superset). Voir exercise-groups.ts. */
  groupType?: string | null;
  /** Repos du groupe en secondes : après le superset, ou entre les tours du circuit. */
  groupRestSec?: number | null;
  /** 'REPS' (défaut) ou 'TIME' : la valeur des séries est alors durationSec. */
  measure?: string | null;
  sets?: ExerciseSet[];

  image?: string;
  imageUrl?: string;
  thumbnailUrl?: string;
  photoUrl?: string;
  videoUrl?: string;
  videoLink?: string;
  description?: string;
  coachNote?: string;
  notes?: string;

  equipment?: string;
  /** Other equipment the exercise also needs (never the main one). */
  secondaryEquipment?: string[];
  muscle?: string;
  /** Other muscles the exercise also works (never the main one). */
  secondaryMuscles?: string[];
  isTemplate?: boolean;
  createdBy?: string;
  /** Who made it in a team (2026-12-24); null or absent: the head coach. */
  authorId?: string | null;
}

export interface WorkoutSession {
  name?: string;
  exercises: Exercise[];
  totalSets?: number;
  totalReps?: number;
  totalDurationMin?: number;
}

export interface EnumResponse {
  typeExercise: string[];
  equipment: string[];
  muscleGroup: string[];
}
