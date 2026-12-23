// 2026-12-23 : jour libre, repas vides, limites du serveur, aliment déjà existant.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(file, dependencies = {}) {
  const exports = {};
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, experimentalDecorators: true, useDefineForClassFields: false },
  }).outputText, { exports, console, require: name => dependencies[name] ?? {} });
  return exports;
}

const programDays = load('src/app/shared/models/program-days.ts');
const publication = load('src/app/shared/models/nutrition-publication.ts', { './program-days': programDays });
const schedule = load('src/app/shared/models/program-schedule.ts');
const numbering = load('src/app/shared/program-copy/meal-numbering.ts');
const httpErrors = load('src/app/shared/models/http-error-message.ts');
const { NutritionDraftState } = load('src/app/components/nutrition/nutrition-draft-state.ts', {
  '@shared/models/nutrition-publication': publication,
  '@shared/models/program-days': programDays,
  '@shared/models/program-schedule': schedule,
  '@shared/program-copy/meal-numbering': numbering,
  '@shared/models/http-error-message': httpErrors,
  '@config/guard/unsaved-changes.guard': { SavedContent: class { remember() {} rememberAfterDisplay() {} changed() { return false; } } },
});
const foodValidation = load('src/app/components/nutrition/custom-foods/food-validation.ts');

const route = { snapshot: { paramMap: { get: () => null }, queryParamMap: { get: () => null } } };
const draft = (mode = null) => new NutritionDraftState({}, route, mode, undefined, {}, (key) => key);
const food = (quantity = 100) => ({ name: 'Riz', quantity, unit: 'g' });
const meal = (name, foods = []) => ({ name, foods, mealTargets: { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 } });

test('« Jour libre » : demandé seulement si un repas a du contenu, avec leur nombre', () => {
  const state = draft();
  const empty = { meals: [meal('Repas 1'), meal('Déjeuner')] };
  assert.equal(state.freeDayQuestion([empty], empty), null);
  const one = { meals: [meal('Repas 1', [food()]), meal('Déjeuner')] };
  assert.equal(state.freeDayQuestion([one], one).text, 'CONFIRM_ACTION.FREE_DAY_TEXT_ONE');
  const two = { meals: [meal('Repas 1', [food()]), meal('Dîner', [food()])] };
  const question = state.freeDayQuestion([two], two);
  assert.equal(question.text, 'CONFIRM_ACTION.FREE_DAY_TEXT_MEALS');
  assert.equal(question.params.count, 2);
});

test('« Remettre des repas » : les repas d\'avant le jour libre reviennent une fois', () => {
  const state = draft();
  const day = { meals: [meal('Dîner', [food()])], dayTargets: { calories: 130 } };
  state.rememberFreedContent(day);
  day.meals = [];
  assert.equal(state.takeFreedContent(day).meals[0].name, 'Dîner');
  assert.equal(state.takeFreedContent(day), null);
});

test('un repas nommé resté vide sur un jour rempli est signalé, pas un « Repas N »', () => {
  const state = draft();
  const days = [
    { meals: [meal('Repas 1', [food()]), meal('Dîner'), meal('Repas 3')] },
    { meals: [meal('Collation')] },
    { cheatMeal: true, meals: [] },
  ];
  assert.deepEqual(JSON.parse(JSON.stringify(state.emptyNamedMeals(days))), [{ name: 'Dîner', day: 1 }]);
});

test('limites du serveur : répétitions, poids, durée, séries, quantité, portions', () => {
  const { workoutSetProblems, workoutDayStatus, nutritionFoodLineValid, foodLineProblem, nutritionMealStatus, firstWorkoutIssue } = programDays;
  assert.equal(workoutSetProblems({ reps: 1001 }, 'STRENGTH').value, true);
  assert.equal(workoutSetProblems({ reps: 1000, weight: 1000 }, 'STRENGTH').value, false);
  assert.equal(workoutSetProblems({ reps: 10, weight: 1001 }, 'STRENGTH').weight, true);
  assert.equal(workoutSetProblems({ duration: 86401 }, 'CARDIO').value, true);
  const sets = Array.from({ length: 51 }, () => ({ reps: 10 }));
  const day = { workoutSessions: [{ exercises: [{ name: 'Squat', type: 'STRENGTH', sets }] }] };
  assert.equal(workoutDayStatus(day), 'INVALID');
  assert.equal(firstWorkoutIssue([day]).key, 'PROGRAM_ISSUE_TOO_MANY_SETS');
  assert.equal(nutritionFoodLineValid(food(10000)), true);
  assert.equal(foodLineProblem(food(10001)), 'QUANTITY_MAX');
  assert.equal(nutritionMealStatus({ ...meal('Riz', [food()]), servings: 101 }), 'INVALID');
});

test('fiche d\'aliment : 10 000 au plus, jamais négatif ; 409 FOOD_EXISTS lu', () => {
  const valid = { foodName: 'Riz', servingDescription: 'g', servingSize: '100', calories: '130', protein: '2', carbs: '28', fat: '0', fiber: '', sugar: '', polyols: '', saturated: '', polyunsaturated: '', monounsaturated: '', salt: '' };
  assert.equal(Object.keys(foodValidation.foodErrors(valid)).length, 0);
  assert.equal(foodValidation.foodErrors({ ...valid, calories: '10001' }).calories, 'FOOD_VALID_MAX');
  assert.equal(foodValidation.foodErrors({ ...valid, servingSize: '10', calories: '1500' }).calories, 'FOOD_VALID_MAX_PER_100');
  assert.equal(foodValidation.foodErrors({ ...valid, protein: '-1' }).protein, 'FOOD_VALID_NONNEGATIVE');
  assert.equal(foodValidation.foodNameKey(' RÏZ  complet '), 'riz complet');
  const exists = foodValidation.foodExistsError({ status: 409, error: { code: 'FOOD_EXISTS', params: { id: 'f1', name: 'Riz', yocoach: true } } });
  assert.equal(exists.id, 'f1');
  assert.equal(exists.yocoach, true);
  assert.equal(foodValidation.foodExistsError({ status: 409, error: { code: 'PLAN_CHANGED' } }), null);
});
