/**
 * First step of a new nutrition plan (2026-12-09): one choice among 4 cards (Plan complet, Objectifs du jour,
 * Objectifs par repas, Importer un fichier), the types switched off in Settings left out. No imports, so the rules are
 * tested in Node (tests/nutrition-plan-choices.test.cjs).
 */
export type NutritionPlanChoice = 'full' | 'macro-total' | 'macro-each';
export type NutritionStartChoice = NutritionPlanChoice | 'file';

/** The coach's nutrition settings (Settings › Nutrition). */
export interface NutritionChoiceSettings {
  fullMealPlan: boolean;
  macroPlanDaily: boolean;
  macroPlanMeal: boolean;
  /** Missing: on (as in CoachSettingsService). */
  nutritionFileEnabled?: boolean;
}

/**
 * The cards shown, in this order. {@code fileImport}: the page can import a file (not for a YoCoach template, which is
 * always a plan made in the app).
 */
export function nutritionChoices(settings: NutritionChoiceSettings, fileImport: boolean): NutritionStartChoice[] {
  const choices: NutritionStartChoice[] = [];
  if (settings.fullMealPlan) choices.push('full');
  if (settings.macroPlanDaily) choices.push('macro-total');
  if (settings.macroPlanMeal) choices.push('macro-each');
  if (fileImport && settings.nutritionFileEnabled !== false) choices.push('file');
  return choices;
}

/** Only one card left: it is taken at once (no window with a single choice). */
export function onlyChoice(choices: NutritionStartChoice[]): NutritionStartChoice | null {
  return choices.length === 1 ? choices[0] : null;
}

export const NUTRITION_CHOICE_TITLES: Record<NutritionStartChoice, string> = {
  full: 'FULL_MEAL_PLAN',
  'macro-total': 'MACRO_TOTAL_DAY_PLAN',
  'macro-each': 'MACRO_EACH_MEAL_PLAN',
  file: 'NUTRITION_CHOOSER.FILE_TITLE',
};

export const NUTRITION_CHOICE_TEXTS: Record<NutritionStartChoice, string> = {
  full: 'NUTRITION_CHOOSER.FULL_TEXT',
  'macro-total': 'NUTRITION_CHOOSER.DAY_TEXT',
  'macro-each': 'NUTRITION_CHOOSER.MEAL_TEXT',
  file: 'NUTRITION_CHOOSER.FILE_TEXT',
};

export const NUTRITION_CHOICE_ICONS: Record<NutritionStartChoice, string> = {
  full: 'list',
  'macro-total': 'target',
  'macro-each': 'pie-chart',
  file: 'upload',
};
