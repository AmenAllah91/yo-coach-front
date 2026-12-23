import { MacroTargets } from '@shared/models/MealPlan';

/**
 * « Objectif du jour » (2026-12-23) : un objectif de calories (et, si le coach veut, de protéines / glucides /
 * lipides) pour chaque jour d'un plan complet. Enregistré dans MealPlan.dayGoal, jamais recalculé par le serveur ;
 * « Total du jour » montre « 1 850 / 2 000 kcal » pendant que le coach remplit le jour.
 */
export interface DayGoal {
  calories: number;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
}

/** Ce que le coach tape : des cases vides possibles. */
export interface DayGoalForm {
  calories: unknown;
  proteinG: unknown;
  carbsG: unknown;
  fatG: unknown;
}

export const GOAL_MACROS = ['proteinG', 'carbsG', 'fatG'] as const;
export type GoalMacro = typeof GOAL_MACROS[number];

const empty = (value: unknown) => value === null || value === undefined || String(value).trim() === '';

export function emptyGoalForm(goal?: Partial<DayGoal> | null): DayGoalForm {
  return { calories: goal?.calories ?? '', proteinG: goal?.proteinG ?? '', carbsG: goal?.carbsG ?? '', fatG: goal?.fatG ?? '' };
}

/** Les cases à corriger : calories au-dessus de 0, chaque macro vide ou de 0 ou plus (comme le serveur). */
export function dayGoalErrors(form: DayGoalForm): Partial<Record<keyof DayGoalForm, string>> {
  const errors: Partial<Record<keyof DayGoalForm, string>> = {};
  const calories = Number(form.calories);
  if (empty(form.calories) || !Number.isFinite(calories) || Math.round(calories) <= 0) errors.calories = 'NUTRITION_GOAL.CALORIES_REQUIRED';
  for (const key of GOAL_MACROS) {
    if (empty(form[key])) continue;
    const value = Number(form[key]);
    if (!Number.isFinite(value) || value < 0) errors[key] = 'NUTRITION_GOAL.MACRO_INVALID';
  }
  return errors;
}

/** L'objectif à enregistrer, ou null (calories vides ou fausses). */
export function dayGoalOf(form: DayGoalForm | null | undefined): DayGoal | null {
  if (!form || Object.keys(dayGoalErrors(form)).length) return null;
  const macro = (value: unknown) => (empty(value) ? null : Math.round(Number(value)));
  return { calories: Math.round(Number(form.calories)), proteinG: macro(form.proteinG), carbsG: macro(form.carbsG), fatG: macro(form.fatG) };
}

/** Un objectif lu du serveur (ou d'un brouillon) : gardé seulement s'il est valable. */
export function readDayGoal(value: Partial<MacroTargets> | null | undefined): DayGoal | null {
  return value ? dayGoalOf(emptyGoalForm(value as Partial<DayGoal>)) : null;
}

/** La part de l'objectif atteinte, de 0 à 100 (la barre), et si le jour le dépasse. */
export function goalProgress(total: unknown, goal: unknown): { percent: number; over: boolean } {
  const done = Number(total) || 0;
  const target = Number(goal) || 0;
  if (target <= 0) return { percent: 0, over: false };
  return { percent: Math.max(0, Math.min(100, Math.round((done / target) * 100))), over: Math.round(done) > Math.round(target) };
}
