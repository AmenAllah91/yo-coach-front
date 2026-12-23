import { MacroTargets, MacroTrackingMode, Meal, MealDay } from '@shared/models/MealPlan';
import {
  MAX_SERVINGS, TargetField, TargetProblem, foodLineProblem, nutritionDayStatus, nutritionMealStatus, targetProblems,
} from '@shared/models/program-days';

/*
 * « À corriger » box by box in the 3 nutrition editors (2026-12-07), as in the workout editor: only the wrong box is
 * framed in red with a short message under it; the day's badge says how many and goes to the first one.
 */

export interface NutritionFix {
  /** data-fix of the box on the page: « m1-f0 » (meal 2, food 1), « m0-proteinG », « day-carbsG », « m2 » (a whole meal). */
  key: string;
  /** « Repas 2 · Poulet · Nombre de portions » */
  where: string;
  message: string;
}

const TARGET_LABELS: Record<TargetField, string> = { proteinG: 'PROTEIN', carbsG: 'CARBS', fatG: 'FAT', calories: 'CALORIES' };
const TARGET_MESSAGES: Record<TargetProblem, string> = { REQUIRED: 'FIX_FIELD_MACRO_REQUIRED', NEGATIVE: 'FIX_FIELD_NEGATIVE' };
const FOOD_MESSAGES = { NAME: 'FIX_DAY_FOOD_NAME', QUANTITY: 'FIX_FIELD_ABOVE_ZERO', QUANTITY_MAX: 'FIX_FIELD_QUANTITY_MAX', UNIT: 'FIX_DAY_FOOD_UNIT' } as const;

/** The message key of a macro box to fix, or ''. */
export function targetFixKey(targets: MacroTargets | null | undefined, field: TargetField): string {
  const problem = targetProblems(targets)[field];
  return problem ? TARGET_MESSAGES[problem] : '';
}

/** The message key of a food line to fix, or ''. */
export function foodFixKey(food: any): string {
  const problem = foodLineProblem(food);
  return problem ? FOOD_MESSAGES[problem] : '';
}

/** The boxes to fix in a day, in the order of the page (none when the day is not « À corriger »). */
export function nutritionDayFixes(
  day: MealDay | null | undefined,
  mode: MacroTrackingMode | null,
  t: (key: string, params?: object) => string,
  mealName: (meal: Meal, index: number) => string,
): NutritionFix[] {
  if (!day || nutritionDayStatus(day, mode) !== 'INVALID') return [];
  const fixes: NutritionFix[] = [];
  const targetFixes = (targets: MacroTargets | null | undefined, prefix: string, place: string[]) => {
    const problems = targetProblems(targets);
    for (const field of Object.keys(problems) as TargetField[]) {
      fixes.push({ key: `${prefix}-${field}`, where: [...place, t(TARGET_LABELS[field])].join(' · '), message: t(TARGET_MESSAGES[problems[field]!]) });
    }
  };
  (day.meals || []).forEach((meal, m) => {
    if (nutritionMealStatus(meal, mode) !== 'INVALID') return;
    const name = mealName(meal, m);
    if (mode === 'EACH_MEAL') {
      targetFixes(meal.mealTargets, `m${m}`, [name]);
      return;
    }
    if (meal.draft) {
      fixes.push({ key: `m${m}`, where: name, message: t('FIX_DAY_RECIPE_DRAFT') });
      return;
    }
    if (meal.servings !== null && meal.servings !== undefined && Number(meal.servings) <= 0) {
      fixes.push({ key: `m${m}`, where: name, message: t('FIX_DAY_SERVINGS') });
      return;
    }
    if (meal.servings !== null && meal.servings !== undefined && Number(meal.servings) > MAX_SERVINGS) {
      fixes.push({ key: `m${m}`, where: name, message: t('FIX_DAY_SERVINGS_MAX') });
      return;
    }
    (meal.foods || []).forEach((food, f) => {
      const key = foodFixKey(food);
      if (key) fixes.push({ key: `m${m}-f${f}`, where: [name, food?.name?.trim() || '', t('FOOD_QUANTITY')].filter(Boolean).join(' · '), message: t(key) });
    });
    // « Options de repas »: option 2 is « m0-o0-f1 » (its boxes carry the same data-fix).
    (meal.options || []).forEach((option, o) => {
      (option?.foods || []).forEach((food, f) => {
        const key = foodFixKey(food);
        const optionName = option?.name?.trim() || t('MEAL_OPTIONS.OPTION', { number: o + 2 });
        if (key) fixes.push({ key: `m${m}-o${o}-f${f}`, where: [name, optionName, food?.name?.trim() || '', t('FOOD_QUANTITY')].filter(Boolean).join(' · '), message: t(key) });
      });
    });
  });
  if (mode === 'TOTAL_FOR_DAY') targetFixes(day.dayTargets, 'day', []);
  return fixes;
}

/** « À corriger » on hover: each box to fix, one per line. */
export function nutritionFixesTitle(fixes: NutritionFix[], go: string, colon: string): string {
  return [go, ...fixes.map((fix) => (fix.where ? fix.where + colon : '') + fix.message)].join('\n');
}

/** « À corriger »: scrolls to the first box to fix (or its meal) and puts the cursor in it. */
export function goToNutritionFix(root: HTMLElement, fix: NutritionFix | undefined): void {
  setTimeout(() => {
    const boxes = Array.from(root.querySelectorAll<HTMLElement>('[data-fix]'));
    const element = (fix && boxes.find((box) => box.dataset['fix'] === fix.key))
      ?? (fix && boxes.find((box) => fix.key.startsWith(`${box.dataset['fix']}-`)))
      ?? root.querySelector<HTMLElement>('.is-invalid[data-fix]')
      ?? root.querySelector<HTMLElement>('.np-meal-status.is-warning');
    if (!element) return;
    element.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (element instanceof HTMLInputElement || element instanceof HTMLSelectElement) element.focus({ preventScroll: true });
    // The wrong value selected: what the coach types replaces it.
    if (element instanceof HTMLInputElement) element.select();
  });
}
