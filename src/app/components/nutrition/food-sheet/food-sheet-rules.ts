/**
 * Food sheet (2026-12-18): what the sheet of a food shows, the same on the website and in the app. Values of the
 * chosen serving; a value the food does not carry (null) is left out instead of showing 0.
 * Units as the server stores them (base catalog note): energy kcal; macros, fibres, sugars, fats, omega-3 and salt
 * ("sodium" field = salt) in g; cholesterol, potassium, calcium, iron, zinc, vitamin C in mg; vitamin A in µg.
 */

export type FoodUnit = 'g' | 'mg' | 'µg';

export interface FoodSheetRow {
  key: string;
  /** i18n key of the name. */
  label: string;
  value: number;
  unit: FoodUnit;
  /** Part of the row above ("of which sugars"). */
  sub?: boolean;
}

export interface FoodMacroSplit {
  key: 'protein' | 'carbs' | 'fat';
  label: string;
  grams: number;
  /** Share of the calories, 0–100, rounded; the three make 100 when there are calories. */
  percent: number;
}

interface RowSpec { key: string; label: string; unit: FoodUnit; sub?: boolean; }

const DETAIL_ROWS: RowSpec[] = [
  { key: 'carbohydrates', label: 'CARBS', unit: 'g' },
  { key: 'sugar', label: 'FOOD_SHEET.OF_WHICH_SUGARS', unit: 'g', sub: true },
  { key: 'polyols', label: 'FOOD_SHEET.OF_WHICH_POLYOLS', unit: 'g', sub: true },
  { key: 'fiber', label: 'FIBER', unit: 'g' },
  { key: 'fat', label: 'FAT', unit: 'g' },
  { key: 'saturatedFat', label: 'FOOD_SHEET.SATURATED', unit: 'g', sub: true },
  { key: 'monounsaturatedFat', label: 'FOOD_SHEET.MONOUNSATURATED', unit: 'g', sub: true },
  { key: 'polyunsaturatedFat', label: 'FOOD_SHEET.POLYUNSATURATED', unit: 'g', sub: true },
  { key: 'tranFat', label: 'FOOD_SHEET.TRANS', unit: 'g', sub: true },
  { key: 'protein', label: 'PROTEIN', unit: 'g' },
  { key: 'sodium', label: 'SALT', unit: 'g' },
  { key: 'cholesterol', label: 'FOOD_SHEET.CHOLESTEROL', unit: 'mg' },
];

const MICRO_ROWS: RowSpec[] = [
  { key: 'potassium', label: 'FOOD_SHEET.POTASSIUM', unit: 'mg' },
  { key: 'calcium', label: 'FOOD_SHEET.CALCIUM', unit: 'mg' },
  { key: 'iron', label: 'FOOD_SHEET.IRON', unit: 'mg' },
  { key: 'zinc', label: 'FOOD_SHEET.ZINC', unit: 'mg' },
  { key: 'vitaminA', label: 'FOOD_SHEET.VITAMIN_A', unit: 'µg' },
  { key: 'vitaminC', label: 'FOOD_SHEET.VITAMIN_C', unit: 'mg' },
  { key: 'omega3', label: 'FOOD_SHEET.OMEGA3', unit: 'g' },
];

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

function rows(values: any, specs: RowSpec[]): FoodSheetRow[] {
  const out: FoodSheetRow[] = [];
  for (const spec of specs) {
    const value = nutrientValue(values, spec.key);
    if (value === null) continue;
    out.push({ key: spec.key, label: spec.label, value, unit: spec.unit, ...(spec.sub ? { sub: true } : {}) });
  }
  return out;
}

/** Carbs, fibres, fats, protein, salt, cholesterol, with their parts; empty values left out. */
export function detailRows(values: any): FoodSheetRow[] {
  return rows(values, DETAIL_ROWS);
}

/** Vitamins and minerals; empty values left out. */
export function microRows(values: any): FoodSheetRow[] {
  return rows(values, MICRO_ROWS);
}

/** Calories of the serving: the stored value, or 4/4/9 from the macros when the food has none. */
export function caloriesOf(values: any): number {
  const energy = nutrientValue(values, 'energy');
  if (energy !== null && energy > 0) return energy;
  return (nutrientValue(values, 'protein') ?? 0) * 4 + (nutrientValue(values, 'carbohydrates') ?? 0) * 4
    + (nutrientValue(values, 'fat') ?? 0) * 9;
}

/** Protein, carbs and fat with their share of the calories (4/4/9), largest remainder so the three make 100. */
export function macroSplit(values: any): FoodMacroSplit[] {
  const grams = {
    protein: nutrientValue(values, 'protein') ?? 0,
    carbs: nutrientValue(values, 'carbohydrates') ?? 0,
    fat: nutrientValue(values, 'fat') ?? 0,
  };
  const kcal = { protein: grams.protein * 4, carbs: grams.carbs * 4, fat: grams.fat * 9 };
  const total = kcal.protein + kcal.carbs + kcal.fat;
  const keys: FoodMacroSplit['key'][] = ['protein', 'carbs', 'fat'];
  const exact = keys.map((key) => (total > 0 ? (kcal[key] / total) * 100 : 0));
  const percent = exact.map(Math.floor);
  if (total > 0) {
    let left = 100 - percent.reduce((a, b) => a + b, 0);
    const order = exact.map((v, i) => [v - Math.floor(v), i] as const).sort((a, b) => b[0] - a[0]);
    for (let n = 0; left > 0 && n < order.length; n++, left--) percent[order[n][1]]++;
  }
  const labels = { protein: 'PROTEIN', carbs: 'CARBS', fat: 'FAT' };
  return keys.map((key, i) => ({ key, label: labels[key], grams: grams[key], percent: percent[i] }));
}

/** Readable number: no decimals from 100, one up to 10, two below 1 (0.37 mg of iron), trailing zeros dropped. */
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
