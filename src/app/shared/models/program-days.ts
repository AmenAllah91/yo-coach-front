import { Food, MacroTargets, MacroTrackingMode, Meal, MealDay } from './MealPlan';
import { WorkoutDay } from './workout.models';
import { ExerciseSet } from './exercice.models';

/**
 * Programs without weekly publication (backlog-programmes.md, R3/R4), same rules as the server (coach-empire
 * ProgramDays.java) and the mobile app: the client sees the days the coach filled, up to the last one that is not
 * empty, and there may be no empty day before it.
 * - FILLED: something to follow (a valid exercise, a complete meal, day targets);
 * - REST: rest day (workout) or free day (nutrition, the `cheatMeal` flag);
 * - EMPTY: nothing yet. Empty sessions and meals without food are ignored, whatever their name;
 * - INVALID: started but wrong (a set without reps, a food without quantity…): the program cannot be saved.
 */
export type ProgramDayState = 'FILLED' | 'REST' | 'EMPTY' | 'INVALID';

/**
 * The days in the order of the calendar. The editors show the days in the order of the list and number them by their
 * place in it; a day moved on the calendar changes its number, and a program saved before the server sorted its list
 * may still have it in the old order. With one number per day (1, 2, 3…), the numbers decide; else the list does.
 */
export function daysInCalendarOrder<T extends { dayNumber?: number | null }>(days: T[] | null | undefined): T[] {
  const list = days || [];
  const seen = new Set<number>();
  for (const day of list) {
    const number = Number(day?.dayNumber);
    if (!Number.isInteger(number) || number < 1 || seen.has(number)) return list;
    seen.add(number);
  }
  return [...list].sort((a, b) => Number(a.dayNumber) - Number(b.dayNumber));
}

/** Day numbers are 1-based, in the order of the list. */
export interface ProgramSummary {
  totalDays: number;
  /** The client sees days 1 to this one (0: nothing yet). */
  lastNonEmpty: number;
  /** Empty days before the last non-empty one: to fill or to mark as rest / free days. */
  gaps: number[];
  /** Days with an error. */
  invalidDays: number[];
  /** Filled and rest days. */
  readyDays: number;
}

const text = (value: unknown): boolean => typeof value === 'string' && value.trim().length > 0;
const isSet = (value: unknown): boolean => value !== null && value !== undefined && value !== '';

/* ---------------- workout ---------------- */

/**
 * The server's limits (2026-12-23), checked before the save so that the coach sees the box to fix: at most 1 000 reps,
 * 1 000 kg (or lb, as typed), 24 h for a duration (seconds) and 50 sets per exercise; never negative.
 */
export const MAX_REPS = 1000;
export const MAX_WEIGHT = 1000;
export const MAX_DURATION_SEC = 24 * 3600;
export const MAX_SETS = 50;
/** Nutrition: at most 10 000 (g, ml…) on a food line, 100 servings for a meal. */
export const MAX_FOOD_QUANTITY = 10000;
export const MAX_SERVINGS = 100;
const GRAM_UNITS = new Set(['g', 'gr', 'gram', 'grams', 'gramme', 'grammes', 'ml', 'millilitre', 'millilitres', 'milliliter', 'milliliters', 'غ', 'غرام', 'مل']);
/** Same rule as the server (ProgramLimits): 10 000 in g/ml, else 100 portions/pieces. */
export function maxFoodLineQuantity(food: Partial<Food> | null | undefined): number {
  const unit = (food?.unit || food?.foodRef?.servingUnit || '').trim().toLowerCase();
  return !unit || GRAM_UNITS.has(unit) ? MAX_FOOD_QUANTITY : MAX_SERVINGS;
}

/** The count of a set above the server's maximum (reps, or seconds for a cardio or timed set). */
export function setValueTooHigh(set: ExerciseSet | null | undefined, exerciseType?: string | null): boolean {
  if (!set) return false;
  const raw = exerciseType === 'TIME' ? set.durationSec : exerciseType === 'CARDIO' ? set.duration : set.reps;
  const max = exerciseType === 'TIME' || exerciseType === 'CARDIO' ? MAX_DURATION_SEC : MAX_REPS;
  return isSet(raw) && Number(raw) > max;
}

/** What a set counts: 'TIME' (seconds, superset/circuit exercise measured in time), else the exercise type. */
export function setKind(exercise: any): string | null | undefined {
  return String(exercise?.measure || '').toUpperCase() === 'TIME' ? 'TIME' : exercise?.type;
}

/** The fields of a set the editor can frame in red: the count (reps, minutes or seconds), the weight, the rest. */
export type SetField = 'value' | 'weight' | 'rest';

/**
 * Which fields of a set are wrong (D2): a strength set needs at least one rep, a cardio set a duration, a timed set
 * seconds; a weight and a rest are never negative (rest seconds below 60). `workoutSetValid` is « nothing wrong ».
 */
export function workoutSetProblems(set: ExerciseSet | null | undefined, exerciseType?: string | null): Record<SetField, boolean> {
  if (!set) return { value: true, weight: false, rest: false };
  const weight = set.weight;
  const value = exerciseType === 'TIME' ? isSet(set.durationSec) && Number(set.durationSec) > 0
    : exerciseType === 'CARDIO' ? isSet(set.duration) && Number(set.duration) > 0
      : isSet(set.reps) && Number.isFinite(Number(set.reps)) && Number(set.reps) > 0;
  return {
    value: !value || setValueTooHigh(set, exerciseType),
    weight: isSet(weight) && (!Number.isFinite(Number(weight)) || Number(weight) < 0 || Number(weight) > MAX_WEIGHT),
    rest: (isSet(set.restMin) && (!Number.isFinite(Number(set.restMin)) || Number(set.restMin) < 0))
      || (isSet(set.restSec) && (!Number.isFinite(Number(set.restSec)) || Number(set.restSec) < 0 || Number(set.restSec) >= 60)),
  };
}

export function workoutSetValid(set: ExerciseSet | null | undefined, exerciseType?: string | null): boolean {
  const problems = workoutSetProblems(set, exerciseType);
  return !!set && !problems.value && !problems.weight && !problems.rest;
}

/** The sessions the server reads: the list when there is one (even empty), else the older single session. */
function sessionsOf(day: WorkoutDay): any[] {
  return Array.isArray(day.workoutSessions) ? day.workoutSessions : day.session ? [day.session] : [];
}

export function workoutDayStatus(day: WorkoutDay | null | undefined): ProgramDayState {
  if (!day) return 'EMPTY';
  if (day.isRestDay || day.restDay) return 'REST';
  const started = sessionsOf(day).filter((session) => !!session?.exercises?.length);
  if (!started.length) return 'EMPTY';
  // 2026-12-23: a session needs no name (« Séance 2 » is shown); only its exercises count.
  const valid = started.every((session) => session.exercises.every((exercise: any) => exercise && text(exercise.name) && exercise.sets?.length
      && exercise.sets.length <= MAX_SETS && exercise.sets.every((set: ExerciseSet) => workoutSetValid(set, setKind(exercise)))));
  return valid ? 'FILLED' : 'INVALID';
}

export function workoutSummary(days: WorkoutDay[] | null | undefined): ProgramSummary {
  return programSummary((days || []).map(workoutDayStatus));
}

/* ---------------- nutrition ---------------- */

/** A food line: a food (picked, or typed by name) with a quantity above 0 and a unit. */
export function nutritionFoodLineValid(food: Partial<Food> | null | undefined): boolean {
  const name = food?.name?.trim() || food?.foodRef?.name?.trim();
  const unit = food?.unit?.trim() || food?.foodRef?.servingUnit?.trim();
  const quantity = Number(food?.quantity);
  return !!name && Number.isFinite(quantity) && quantity > 0 && quantity <= maxFoodLineQuantity(food) && !!unit;
}

function targetsStatus(targets: MacroTargets | null | undefined): ProgramDayState {
  if (!targets) return 'EMPTY';
  const values = [targets.proteinG, targets.carbsG, targets.fatG, targets.calories] as unknown[];
  if (values.every((value) => !isSet(value) || Number(value) === 0)) return 'EMPTY';
  return values.every((value) => isSet(value) && Number.isFinite(Number(value)) && Number(value) >= 0) ? 'FILLED' : 'INVALID';
}

/* « À corriger » box by box (2026-12-07): the same rules, said per box. */

export type TargetField = 'proteinG' | 'carbsG' | 'fatG' | 'calories';
export type TargetProblem = 'REQUIRED' | 'NEGATIVE';
export const TARGET_FIELDS: TargetField[] = ['proteinG', 'carbsG', 'fatG', 'calories'];

/** The macro boxes of a meal or a day to fix: all 4 empty, or all 4 filled with numbers ≥ 0. */
export function targetProblems(targets: MacroTargets | null | undefined): Partial<Record<TargetField, TargetProblem>> {
  const problems: Partial<Record<TargetField, TargetProblem>> = {};
  if (targetsStatus(targets) !== 'INVALID') return problems;
  for (const field of TARGET_FIELDS) {
    const value = (targets as any)?.[field];
    if (!isSet(value)) problems[field] = 'REQUIRED';
    else if (!Number.isFinite(Number(value)) || Number(value) < 0) problems[field] = 'NEGATIVE';
  }
  return problems;
}

/** What is wrong in a food line ('' when nothing), in the order nutritionDayIssue says it. */
export function foodLineProblem(food: Partial<Food> | null | undefined): 'NAME' | 'QUANTITY' | 'QUANTITY_MAX' | 'UNIT' | '' {
  if (nutritionFoodLineValid(food)) return '';
  if (!(food?.name?.trim() || food?.foodRef?.name?.trim())) return 'NAME';
  const quantity = Number(food?.quantity);
  if (!(Number.isFinite(quantity) && quantity > 0)) return 'QUANTITY';
  if (quantity > maxFoodLineQuantity(food)) return 'QUANTITY_MAX';
  return 'UNIT';
}

/** A meal without food is empty whatever its name; with per-meal macros, the meal is its targets. */
export function nutritionMealStatus(meal: Meal | null | undefined, mode?: MacroTrackingMode | null): ProgramDayState {
  if (!meal) return 'EMPTY';
  if (mode === 'EACH_MEAL') return targetsStatus(meal.mealTargets);
  const foods = meal.foods || [];
  if (!foods.length) return 'EMPTY';
  if (meal.draft || (isSet(meal.servings) && (Number(meal.servings) <= 0 || Number(meal.servings) > MAX_SERVINGS))) return 'INVALID';
  return foods.every(nutritionFoodLineValid) && !mealOptionFoodIssue(meal) ? 'FILLED' : 'INVALID';
}

/** « Options de repas »: the first food to fix in the other versions of a meal (option 2 is index 0), or null. */
export function mealOptionFoodIssue(meal: Meal | null | undefined): { option: number; food: number } | null {
  const options = meal?.options || [];
  for (let o = 0; o < options.length; o++) {
    const f = (options[o]?.foods || []).findIndex((food) => !nutritionFoodLineValid(food));
    if (f >= 0) return { option: o, food: f };
  }
  return null;
}

export function nutritionDayStatus(day: MealDay | null | undefined, mode?: MacroTrackingMode | null): ProgramDayState {
  if (!day) return 'EMPTY';
  if (day.cheatMeal) return 'REST';
  const meals = (day.meals || []).map((meal) => nutritionMealStatus(meal, mode));
  if (meals.includes('INVALID')) return 'INVALID';
  if (mode === 'TOTAL_FOR_DAY') return targetsStatus(day.dayTargets);
  return meals.includes('FILLED') ? 'FILLED' : 'EMPTY';
}

export function nutritionSummary(days: MealDay[] | null | undefined, mode?: MacroTrackingMode | null): ProgramSummary {
  return programSummary((days || []).map((day) => nutritionDayStatus(day, mode)));
}

/* ---------------- what to fix (translated messages) ---------------- */

/** First thing to fix in a day: an i18n key (PROGRAM_ISSUE_*) and its parameters (1-based numbers). */
export interface ProgramIssue {
  key: string;
  params: { day: number; meal?: number; option?: number; food?: number; exercise?: number; set?: number };
}

function setIssueKey(set: ExerciseSet | null | undefined, exerciseType?: string | null): string {
  if (!set) return 'PROGRAM_ISSUE_SET_REPS';
  if (isSet(set.weight) && (!Number.isFinite(Number(set.weight)) || Number(set.weight) < 0)) return 'PROGRAM_ISSUE_SET_WEIGHT';
  if (isSet(set.weight) && Number(set.weight) > MAX_WEIGHT) return 'PROGRAM_ISSUE_SET_WEIGHT_MAX';
  if (setValueTooHigh(set, exerciseType)) {
    return exerciseType === 'CARDIO' || exerciseType === 'TIME' ? 'PROGRAM_ISSUE_SET_DURATION_MAX' : 'PROGRAM_ISSUE_SET_REPS_MAX';
  }
  const restMin = set.restMin, restSec = set.restSec;
  if ((isSet(restMin) && (!Number.isFinite(Number(restMin)) || Number(restMin) < 0))
    || (isSet(restSec) && (!Number.isFinite(Number(restSec)) || Number(restSec) < 0 || Number(restSec) >= 60))) return 'PROGRAM_ISSUE_SET_REST';
  return exerciseType === 'CARDIO' || exerciseType === 'TIME' ? 'PROGRAM_ISSUE_SET_DURATION' : 'PROGRAM_ISSUE_SET_REPS';
}

export function workoutDayIssue(day: WorkoutDay | null | undefined, dayNumber: number): ProgramIssue | null {
  if (workoutDayStatus(day) !== 'INVALID') return null;
  for (const session of sessionsOf(day!).filter((s) => !!s?.exercises?.length)) {
    for (let e = 0; e < session.exercises.length; e++) {
      const exercise = session.exercises[e];
      if (!exercise || !text(exercise.name)) return { key: 'PROGRAM_ISSUE_EXERCISE_NAME', params: { day: dayNumber, exercise: e + 1 } };
      if (!exercise.sets?.length) return { key: 'PROGRAM_ISSUE_NO_SET', params: { day: dayNumber, exercise: e + 1 } };
      if (exercise.sets.length > MAX_SETS) return { key: 'PROGRAM_ISSUE_TOO_MANY_SETS', params: { day: dayNumber, exercise: e + 1 } };
      const s = exercise.sets.findIndex((set: ExerciseSet) => !workoutSetValid(set, setKind(exercise)));
      if (s >= 0) return { key: setIssueKey(exercise.sets[s], setKind(exercise)), params: { day: dayNumber, exercise: e + 1, set: s + 1 } };
    }
  }
  return null;
}

export function nutritionDayIssue(day: MealDay | null | undefined, dayNumber: number, mode?: MacroTrackingMode | null): ProgramIssue | null {
  if (nutritionDayStatus(day, mode) !== 'INVALID') return null;
  const meals = day!.meals || [];
  for (let m = 0; m < meals.length; m++) {
    const meal = meals[m];
    if (nutritionMealStatus(meal, mode) !== 'INVALID') continue;
    const params = { day: dayNumber, meal: m + 1 };
    if (mode === 'EACH_MEAL') return { key: 'PROGRAM_ISSUE_MEAL_TARGETS', params };
    if (meal.draft) return { key: 'PROGRAM_ISSUE_RECIPE_DRAFT', params };
    if (isSet(meal.servings) && Number(meal.servings) <= 0) return { key: 'PROGRAM_ISSUE_SERVINGS', params };
    if (isSet(meal.servings) && Number(meal.servings) > MAX_SERVINGS) return { key: 'PROGRAM_ISSUE_SERVINGS_MAX', params };
    const foods = meal.foods || [];
    const f = foods.findIndex((food) => !nutritionFoodLineValid(food));
    const optionIssue = f < 0 ? mealOptionFoodIssue(meal) : null;
    if (optionIssue) {
      return { key: 'PROGRAM_ISSUE_OPTION_FOOD', params: { ...params, option: optionIssue.option + 2, food: optionIssue.food + 1 } };
    }
    const food = foods[f];
    const foodParams = { ...params, food: f + 1 };
    if (!(food?.name?.trim() || food?.foodRef?.name?.trim())) return { key: 'PROGRAM_ISSUE_FOOD_NAME', params: foodParams };
    if (!(Number(food?.quantity) > 0)) return { key: 'PROGRAM_ISSUE_FOOD_QUANTITY', params: foodParams };
    if (Number(food?.quantity) > maxFoodLineQuantity(food)) return { key: 'PROGRAM_ISSUE_FOOD_QUANTITY_MAX', params: foodParams };
    return { key: 'PROGRAM_ISSUE_FOOD_UNIT', params: foodParams };
  }
  return mode === 'TOTAL_FOR_DAY' ? { key: 'PROGRAM_ISSUE_DAY_TARGETS', params: { day: dayNumber } } : null;
}

export function firstWorkoutIssue(days: WorkoutDay[] | null | undefined): ProgramIssue | null {
  const list = days || [];
  for (let i = 0; i < list.length; i++) {
    const issue = workoutDayIssue(list[i], i + 1);
    if (issue) return issue;
  }
  return null;
}

export function firstNutritionIssue(days: MealDay[] | null | undefined, mode?: MacroTrackingMode | null): ProgramIssue | null {
  const list = days || [];
  for (let i = 0; i < list.length; i++) {
    const issue = nutritionDayIssue(list[i], i + 1, mode);
    if (issue) return issue;
  }
  return null;
}

/* ---------------- shared ---------------- */

export function programSummary(states: ProgramDayState[]): ProgramSummary {
  let lastNonEmpty = 0;
  let readyDays = 0;
  const invalidDays: number[] = [];
  states.forEach((state, index) => {
    if (state !== 'EMPTY') lastNonEmpty = index + 1;
    if (state === 'INVALID') invalidDays.push(index + 1);
    if (state === 'FILLED' || state === 'REST') readyDays++;
  });
  const gaps = states.slice(0, lastNonEmpty)
    .map((state, index) => (state === 'EMPTY' ? index + 1 : 0))
    .filter((day) => day > 0);
  return { totalDays: states.length, lastNonEmpty, gaps, invalidDays, readyDays };
}

/** Body of a server refusal on the day rules (400): {code, error, days}. */
export interface ProgramDaysError {
  code: 'PROGRAM_GAP' | 'PROGRAM_INVALID_DAYS';
  error: string;
  days: number[];
  /** What to fix and where (same keys as the checks here), when the server knows it. */
  issue?: { key: string; day: number; exercise?: number; set?: number; meal?: number; food?: number; message?: string };
}

/**
 * The message of a day refused by the server, always with what to fix and where: the server's issue translated, else
 * the day numbers with what to look at.
 */
export function refusedDaysMessage(
  refused: ProgramDaysError,
  translate: (key: string, params?: any) => string,
  fallbackKey = 'PROGRAM_SERVER_INVALID_DAYS',
): string {
  if (refused.issue?.key) {
    const text = translate(refused.issue.key, refused.issue);
    if (text && text !== refused.issue.key) return text;
  }
  if (refused.code === 'PROGRAM_INVALID_DAYS' && refused.days?.length) {
    return translate(fallbackKey, { days: refused.days.join(', ') });
  }
  return refused.error;
}

export function programDaysError(httpError: any): ProgramDaysError | null {
  const body = httpError?.error;
  return body && (body.code === 'PROGRAM_GAP' || body.code === 'PROGRAM_INVALID_DAYS') && Array.isArray(body.days)
    ? (body as ProgramDaysError) : null;
}

/**
 * A client's program: the fewest weeks it can be shortened to. A week with a past day or a day the client already
 * started is never removed (« Supprimer la semaine » refuses it, the server refuses a save without a day done), so the
 * program keeps every week up to the last such one. 0: no such day.
 */
export function minimumWeeksKept<T>(days: T[] | null | undefined, locked: (day: T) => boolean): number {
  const list = days || [];
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i] && locked(list[i])) return Math.floor(i / 7) + 1;
  }
  return 0;
}
