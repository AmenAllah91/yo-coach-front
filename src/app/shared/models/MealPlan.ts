/* ================================
   MacroTargets
=================================*/
export interface MacroTargets {
  calories: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
}

/* ================================
   FoodRef
=================================*/
export interface FoodServing {
  id?: string;
  size: number;
  unit: string;
  /** 2026-11-13: English label of a base catalog serving; unitFr = the French one while the app is in English. */
  unitEn?: string | null;
  unitFr?: string;
  energy?: number | null;
  protein?: number | null;
  carbohydrates?: number | null;
  fat?: number | null;
  saturatedFat?: number | null;
  polyunsaturatedFat?: number | null;
  monounsaturatedFat?: number | null;
  tranFat?: number | null;
  cholesterol?: number | null;
  sodium?: number | null;
  potassium?: number | null;
  fiber?: number | null;
  sugar?: number | null;
  polyols?: number | null;
  vitaminA?: number | null;
  vitaminC?: number | null;
  calcium?: number | null;
  iron?: number | null;
  omega3?: number | null;
  zinc?: number | null;
}

export interface FoodRef {
  imageUrl?: string;
  general?: boolean | number;
  id?: string;
  name: string;
  energy: number;
  fat: number;
  saturatedFat: number;
  polyunsaturatedFat: number;
  monounsaturatedFat: number;
  tranFat: number;
  cholesterol: number;
  sodium: number;
  potassium: number;
  carbohydrates: number;
  fiber: number;
  sugar: number;
  protein: number;
  vitaminA: number;
  vitaminC: number;
  calcium: number;
  iron: number;
  omega3: number;
  zinc: number;
  servingSize?: number;
  servingDescription?: string;
  servingUnit?: string;
  servings?: FoodServing[] | null;
  defaultServingId?: string | null;
  calories?: number;
  image?: string;
}

/* ================================
   Food
=================================*/
export interface Food {
  id?: string;
  name: string;
  quantity: number;
  unit: string;
  foodRef?: FoodRef | null;
  servingId?: string | null;
  serving?: FoodServing | null;
  manual?: boolean;
  calories?: number | null;
  protein?: number | null;
  carbohydrates?: number | null;
  carbs?: number | null;
  fat?: number | null;
}

/* ================================
   MealOption
=================================*/
/**
 * « Options de repas » (2026-12-13): another version of a meal (« Pâtes + poulet » instead of « Riz + escalope »).
 * The meal's own foods are option 1; these are options 2, 3… The server gives the ids, recomputes mealTargets and
 * drops an option without food. The client can switch a meal to another option for one day only.
 */
export interface MealOption {
  id?: string | null;
  name?: string | null;
  foods: Food[];
  mealTargets?: MacroTargets | null;
}

/* ================================
   Meal
=================================*/
export interface Meal {
  id?: string;
  name: string;
  mealType?: string;
  mealTime?: string;
  servings?: number;
  totalTimeMinutes?: number | null;
  coverImage?: string | null;
  directions?: string[];
  template?: boolean;
  draft?: boolean;
  mealTargets?: MacroTargets | null;
  foods: Food[];
  /** Name of the version in `foods` (empty: « Option 1 »). */
  optionName?: string | null;
  /** Id of the version in `foods`, given by the server when the meal has options: kept as it is. */
  optionId?: string | null;
  /** The other versions of the meal (options 2, 3…). */
  options?: MealOption[] | null;
  /** The client switched this meal to another option: what the coach had planned (read only). */
  plannedOptionId?: string | null;
  plannedOptionName?: string | null;
}

/* ================================
   MealDay
=================================*/
export interface MealDay {
  id?: string;
  date: string;
  dayOfWeek: string;
  cheatMeal: boolean;
  refeedDay: boolean;
  title?: string;
  dayTargets?: MacroTargets | null;
  meals: Meal[];
  description?: string;
  showDescription?: boolean;
  name?: boolean;
}

/* ================================
   MealPlan
=================================*/
export type MacroTrackingMode = 'TOTAL_FOR_DAY' | 'EACH_MEAL';

export interface MealPlan {
  /** Who made it in a team (2026-12-24); null or absent: the head coach. */
  authorId?: string | null;
  publishedWeeks?: number[];
  /**
   * Two devices: +1 at each coach save (like WorkoutPlan.revision). Sent back with a save; the server refuses it
   * (409 PLAN_CHANGED) when another save came in between.
   */
  revision?: number | null;
  durationWeeks?: number;
  publicationWorkflow?: boolean;
  id?: string;
  name: string;
  details?: string;
  startDate: string;
  endDate: string;
  trackingMode: MacroTrackingMode | null;
  /**
   * « Objectif du jour » (2026-12-23, plan complet) : calories > 0, macros facultatives (≥ 0). Jamais recalculé par
   * le serveur. Absent d'une mise à jour : l'objectif enregistré reste ; null : il est retiré.
   */
  dayGoal?: { calories: number; proteinG?: number | null; carbsG?: number | null; fatG?: number | null } | null;
  mealDays: MealDay[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  coach: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client: any;
  date?: string | null;
  title?: string;
  nutritionPlanMode?: 'APP' | 'FILE' | string;
  resourceType?: 'PDF' | 'EXCEL' | string;
  fileName?: string;
  originalFileName?: string;
  fileUrl?: string;
  fileContentType?: string;
  fileSizeBytes?: number;
  fileUploadedAt?: string;
}
