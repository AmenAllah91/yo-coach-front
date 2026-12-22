import { TranslateService } from '@ngx-translate/core';
import { Meal } from '@shared/models/MealPlan';
import { isDefaultMealName, renumberDefaultMeals } from '@shared/program-copy/meal-numbering';

/**
 * A meal's name that only says its place (« New Meal », « Meal 2 », « Repas 2 »…): the screen numbers the meals by
 * their place in the day, so such a name is shown as « Repas N » for the place the meal has now. The editors keep the
 * stored name the same (renumberMeals), so that the client's app, which shows the stored name, says the same.
 */
export { isDefaultMealName };

/**
 * After meals of a day were added, removed, moved, duplicated or copied, and before saving: each meal with a default
 * name gets the stored « Repas N » of its place, in the coach's language. A name typed by the coach is never touched.
 */
export function renumberMeals(meals: Array<Pick<Meal, 'name'>> | null | undefined, translate: TranslateService): boolean {
  return renumberDefaultMeals(meals, (number) => storedMealNumber(number, translate));
}

/** « Repas 3 » in the coach's language; « Meal 3 » while the texts are not loaded yet (never the key itself). */
function storedMealNumber(number: number, translate: TranslateService): string {
  const name = translate.instant('MEAL_NUMBER', { number });
  return isDefaultMealName(name) && String(name).trim() ? name : `Meal ${number}`;
}

/** The name the coach sees: « Repas N » (N = its place, from 1) for a default name, else its own name. */
export function mealDisplayName(meal: Pick<Meal, 'name'> | null | undefined, index: number, translate: TranslateService): string {
  const name = meal?.name || '';
  return isDefaultMealName(name) ? translate.instant('MEAL_NUMBER', { number: Math.max(0, index) + 1 }) : name;
}

/** The name of a new meal at that place of the day: « Repas N » in the coach's language, never « New Meal ». */
export function newMealName(index: number, translate: TranslateService): string {
  return storedMealNumber(Math.max(0, index) + 1, translate);
}

/**
 * « Dupliquer » : « Déjeuner (copie) » ; un repas sans nom donne un repas sans nom, numéroté à sa nouvelle place
 * (`newIndex`), comme le client le verra.
 */
export function mealCopyName(meal: Pick<Meal, 'name'>, newIndex: number, translate: TranslateService): string {
  if (isDefaultMealName(meal?.name)) return newMealName(newIndex, translate);
  return `${meal.name} ${translate.instant('MEAL_COPY_SUFFIX')}`.trim();
}
