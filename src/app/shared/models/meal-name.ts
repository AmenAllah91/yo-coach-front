import { TranslateService } from '@ngx-translate/core';
import { Meal } from '@shared/models/MealPlan';

/**
 * A meal's name that only says its place (« New Meal », « Meal 2 », « Repas 2 »…): the screen numbers the meals by
 * their place in the day, so such a name is shown as « Repas N » for the place the meal has now.
 */
const DEFAULT_MEAL_NAME = /^\s*(new meal|meal\s+\d+|repas\s+\d+|الوجبة\s+\d+)\s*$/i;

export function isDefaultMealName(name: string | null | undefined): boolean {
  return !String(name || '').trim() || DEFAULT_MEAL_NAME.test(String(name));
}

/** The name the coach sees: « Repas N » (N = its place, from 1) for a default name, else its own name. */
export function mealDisplayName(meal: Pick<Meal, 'name'> | null | undefined, index: number, translate: TranslateService): string {
  const name = meal?.name || '';
  return isDefaultMealName(name) ? translate.instant('MEAL_NUMBER', { number: Math.max(0, index) + 1 }) : name;
}

/** The name of a new meal at that place of the day: « Repas N » in the coach's language, never « New Meal ». */
export function newMealName(index: number, translate: TranslateService): string {
  return translate.instant('MEAL_NUMBER', { number: Math.max(0, index) + 1 });
}

/** « Dupliquer » : « Déjeuner (copie) », « Repas 2 (copie) ». */
export function mealCopyName(meal: Pick<Meal, 'name'>, index: number, translate: TranslateService): string {
  return `${mealDisplayName(meal, index, translate)} ${translate.instant('MEAL_COPY_SUFFIX')}`.trim();
}
