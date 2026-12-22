/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Les noms de repas « par défaut » (2026-12-22) : « New Meal », « Meal 2 », « Repas 2 », « الوجبة 2 » ne disent que la
 * place du repas dans le jour. Le site les montre « Repas N » (N = sa place) et l'app du client montre le nom
 * enregistré : on garde donc le nom enregistré égal à sa place (renumberDefaultMeals) chaque fois que les repas d'un
 * jour bougent et à l'enregistrement. Un nom tapé par le coach (« Déjeuner ») n'est jamais touché.
 * Sans import : chargé tel quel par les tests (tests/program-day-copy.test.cjs).
 */
const DEFAULT_MEAL_NAME = /^\s*(new meal|meal\s+\d+|repas\s+\d+|الوجبة\s+\d+)\s*$/i;

export function isDefaultMealName(name: string | null | undefined): boolean {
  return !String(name || '').trim() || DEFAULT_MEAL_NAME.test(String(name));
}

/**
 * Chaque repas au nom par défaut prend le nom de sa place (`label(1)` pour le premier…), dans la langue du coach.
 * Renvoie vrai si un nom a changé.
 */
export function renumberDefaultMeals(meals: any[] | null | undefined, label: (number: number) => string): boolean {
  let changed = false;
  (meals || []).forEach((meal, index) => {
    if (!meal || !isDefaultMealName(meal.name)) return;
    const name = label(index + 1);
    if (name && meal.name !== name) {
      meal.name = name;
      changed = true;
    }
  });
  return changed;
}

/** « Déjeuner », « déjeuner  » et « DÉJEUNER » : le même repas. */
export function sameMealName(a: string | null | undefined, b: string | null | undefined): boolean {
  const norm = (value: string | null | undefined) => String(value || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
  return !!norm(a) && norm(a) === norm(b);
}

function someTarget(targets: any): boolean {
  return ['calories', 'proteinG', 'carbsG', 'fatG'].some((key) => Number(targets?.[key]) > 0);
}

/** Un repas sans aliment, sans macros, sans étapes ni photo (comme nutritionMealHasContent). */
export function emptyMeal(meal: any): boolean {
  return !meal || !((meal.foods || []).length || someTarget(meal.mealTargets) || (meal.directions || []).length || meal.coverImage);
}
