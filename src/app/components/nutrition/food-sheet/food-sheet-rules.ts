/**
 * Food sheet (2026-12-18): what the sheet of a food shows, the same on the website and in the app.
 * 2026-12-20: kept simple, as the user asked: calories, then protein, carbs and fat of the chosen serving. The other
 * values (fibres, sugars, salt, vitamins, minerals...) stay in the database but are no longer shown.
 */

export interface FoodMacro {
  key: 'protein' | 'carbs' | 'fat';
  /** i18n key of the name. */
  label: string;
  grams: number;
}

/** Allergens shown as warnings; the other tags (meat, pork, animal) are diet notes. */
export const FOOD_ALLERGENS = ['GLUTEN', 'LACTOSE', 'NUTS', 'EGGS', 'FISH', 'SEAFOOD'];
export const FOOD_DIET_TAGS = ['MEAT', 'PORK', 'ANIMAL'];
export const FOOD_CATEGORIES = ['POULTRY', 'MEAT', 'FISH_SEAFOOD', 'EGGS', 'DAIRY', 'STARCHES', 'LEGUMES',
  'VEGETABLES', 'FRUITS', 'NUTS_SEEDS', 'FATS', 'OTHER'];

export function nutrientValue(values: any, key: string): number | null {
  let raw = values?.[key];
  if (key === 'carbohydrates') raw = raw ?? values?.carbs;
  if (key === 'energy') raw = raw ?? values?.calories;
  if (raw === null || raw === undefined || raw === '') return null;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

/** Calories of the serving: the stored value, or 4/4/9 from the macros when the food has none. */
export function caloriesOf(values: any): number {
  const energy = nutrientValue(values, 'energy');
  if (energy !== null && energy > 0) return energy;
  return (nutrientValue(values, 'protein') ?? 0) * 4 + (nutrientValue(values, 'carbohydrates') ?? 0) * 4
    + (nutrientValue(values, 'fat') ?? 0) * 9;
}

/** Protein, carbs and fat of the serving, in that order; a missing value counts as 0. */
export function macrosOf(values: any): FoodMacro[] {
  return [
    { key: 'protein', label: 'PROTEIN', grams: nutrientValue(values, 'protein') ?? 0 },
    { key: 'carbs', label: 'CARBS', grams: nutrientValue(values, 'carbohydrates') ?? 0 },
    { key: 'fat', label: 'FAT', grams: nutrientValue(values, 'fat') ?? 0 },
  ];
}

/** Readable number: no decimals from 100, one up to 10, two below 1 (0.56 g), trailing zeros dropped. */
export function readableAmount(value: number, locale = 'fr'): string {
  const abs = Math.abs(value);
  const digits = abs >= 100 ? 0 : abs >= 10 ? 1 : abs >= 1 ? 1 : 2;
  return new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value);
}

export function allergensOf(food: any): string[] {
  const tags: string[] = Array.isArray(food?.tags) ? food.tags.map((t: unknown) => String(t).toUpperCase()) : [];
  return FOOD_ALLERGENS.filter((tag) => tags.includes(tag));
}

export function dietTagsOf(food: any): string[] {
  const tags: string[] = Array.isArray(food?.tags) ? food.tags.map((t: unknown) => String(t).toUpperCase()) : [];
  return FOOD_DIET_TAGS.filter((tag) => tags.includes(tag));
}

export function categoryOf(food: any): string | null {
  const code = String(food?.category ?? '').toUpperCase();
  return FOOD_CATEGORIES.includes(code) ? code : null;
}
