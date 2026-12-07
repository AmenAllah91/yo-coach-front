// -------------------------
// 📌 ENUMS
// -------------------------

export enum TypeExercise {
  CARDIO = 'CARDIO',
  MUSCULATION = 'MUSCULATION',
  STRENGTH = 'STRENGTH'
}

export enum TypeWorkoutPlan {
  STRENGTH_TRAINING = 'STRENGTH_TRAINING',
  CARDIOVASCULAR_TRAINING = 'CARDIOVASCULAR_TRAINING',
  FLEXIBILITY_MOBILITY = 'FLEXIBILITY_MOBILITY',
  FUNCTIONAL_FITNESS = 'FUNCTIONAL_FITNESS'
}

// Si tu as des enums MuscleGroup / Equipment :
export enum MuscleGroup {
  CHEST = 'CHEST',
  BACK = 'BACK',
  SHOULDERS = 'SHOULDERS',
  BICEPS = 'BICEPS',
  TRICEPS = 'TRICEPS',
  FOREARMS = 'FOREARMS',
  QUADRICEPS = 'QUADRICEPS',
  HAMSTRINGS = 'HAMSTRINGS',
  GLUTES = 'GLUTES',
  CALVES = 'CALVES',
  CORE = 'CORE',
  /** Old broad groups, kept for the exercises already filed there. */
  ARMS = 'ARMS',
  LEGS = 'LEGS'
}

export enum Equipment {
  NONE = 'NONE',
  DUMBBELL = 'DUMBBELL',
  BARBELL = 'BARBELL',
  MACHINE = 'MACHINE',
  KETTLEBELL = 'KETTLEBELL',
  CABLE = 'CABLE',
  BAND = 'BAND',
  PULL_UP_BAR = 'PULL_UP_BAR',
  BODYWEIGHT = 'BODYWEIGHT',
  OTHER = 'OTHER'
}

export type WorkoutSetType = 'REGULAR' | 'WARM_UP' | 'DROP_SET' | 'FAILURE';

// -------------------------
// 📌 EXERCISE SET (si utilisé)
// -------------------------
export interface ExerciseSet {
  setNumber?: number;
  reps?: number;
  weight?: number | null;
  duration?: number;
  rest?: number;
  type?: WorkoutSetType;
}

// -------------------------
// 📌 EXERCISE REF
// -------------------------
export interface ExerciseRef {
  id?: string;
  code?: string;
  name?: string;
  videoLink?: string;
  type?: TypeExercise;
  muscle?: MuscleGroup;
  equipment?: Equipment;
  createdBy?: string;
  isTemplate?: boolean;
}

// -------------------------
// 📌 EXERCISE
// -------------------------
export interface Exercise {
  id?: string;
  name?: string;
  dayOfWeek?: string;
  restDay?: boolean;
  exerciseRef?: ExerciseRef;
  type?: TypeExercise;
  supersetGroupId?: string;
  sets?: ExerciseSet[];
}

// -------------------------
// 📌 WORKOUT SESSION
// -------------------------
export interface WorkoutSession {
  name?: string;
  exercises?: Exercise[];
}

// -------------------------
// 📌 WORKOUT DAY
// -------------------------
export interface WorkoutDay {
  date?: string;             // LocalDate → string
  dayOfWeek?: string;
  restDay?: boolean;
  dayNumber?: number;
  title?: string;
  description?: string;
  workoutSessions?: WorkoutSession[];
  status?: string;
}

// -------------------------
// 📌 WORKOUT PLAN
// -------------------------
export interface WorkoutPlan {
  id?: string;
  name?: string;
  details?: string;
  startDate?: string;
  endDate?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client?: any;
  workoutDays?: WorkoutDay[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  coach?: any;
  isWorkoutPlanTemplate?: boolean;
  typeWorkoutPlan?: TypeWorkoutPlan;
  createdBy?: string;

  workoutPlanMode?: 'NORMAL' | 'FILE' | string;
  resourceType?: string;
  fileName?: string;
  originalFileName?: string;
  fileUrl?: string;
  fileContentType?: string;
  fileSizeBytes?: number;
  fileUploadedAt?: string;
  sourceWorkoutPlanId?: string;
}

interface SaveWorkoutDayRequest {
  title: string;
  date: string; // yyyy-mm-dd
  restDay: boolean;
  exercises: SaveWorkoutExerciseRequest[];
}

interface SaveWorkoutExerciseRequest {
  name: string;
  type: 'CARDIO' | 'STRENGTH';
  duration?: number;
  sets: SaveWorkoutSetRequest[];
}

interface SaveWorkoutSetRequest {
  setNumber: number;
  reps: number | null;
  weight?: number | null;
  duration?: number;
  restMin: number;
  restSec: number;
  type?: 'REGULAR' | 'WARM_UP' | 'DROP_SET' | 'FAILURE';
}

interface UpdateWorkoutDayRequest extends SaveWorkoutDayRequest {}

interface WorkoutPlanRef {
  programId: string;
  programName: string;
}
