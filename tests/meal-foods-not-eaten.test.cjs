// « Modifié » ticked off food by food (2027-01-02): the client unticks what he did not eat, the day counts only what
// was eaten, the coach reads which foods were left out.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(file) {
  const exports = {};
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText, { exports, console, require: () => ({}) });
  return exports;
}

const u = load('src/app/components/clients/shared/client-plan-utils.ts');
const d = load('src/app/shared/models/calendar-day.ts');
const food = (id, name, calories, protein, carbs, fat) => ({ id, name, quantity: 100, unit: 'g', calories, protein, carbs, fat });
// Chicken 300 kcal, rice 200 kcal, oil 100 kcal.
const lunch = () => ({
  id: 'l', name: 'Déjeuner',
  mealTargets: { calories: 600, proteinG: 54, carbsG: 45, fatG: 22 },
  foods: [food('chicken', 'Poulet', 300, 50, 0, 10), food('rice', 'Riz', 200, 4, 45, 1), food('oil', 'Huile', 100, 0, 0, 11)],
});

test('the day counts the meal minus the foods not eaten, not a share of each macro', () => {
  const day = { meals: [lunch()], clientMealLogs: [{ mealId: 'l', status: 'MODIFIED', portion: 0.67, notEatenFoodIds: ['rice'] }] };
  const eaten = u.consumedTotals(day);
  assert.deepEqual([eaten.calories, eaten.protein, eaten.carbs, eaten.fat], [400, 50, 0, 21]);
  assert.deepEqual([...u.notEatenFoodIds(day, day.meals[0])], ['rice']);
});

test('foods only on a « modified » meal, unknown ids dropped, in the meal order', () => {
  const asPlanned = { meals: [lunch()], clientMealLogs: [{ mealId: 'l', status: 'AS_PLANNED', notEatenFoodIds: ['rice'] }] };
  assert.deepEqual([...u.notEatenFoodIds(asPlanned, asPlanned.meals[0])], []);
  const mixed = { meals: [lunch()], clientMealLogs: [{ mealId: 'l', status: 'MODIFIED', notEatenFoodIds: ['oil', 'x', 'chicken'] }] };
  assert.deepEqual([...u.notEatenFoodIds(mixed, mixed.meals[0])], ['chicken', 'oil']);
});

test('part eaten by calories, as the server works it out', () => {
  assert.equal(u.eatenPart(lunch(), ['rice']), 0.67);
  assert.equal(u.eatenPart(lunch(), new Set(['oil'])), 0.83);
  const water = { foods: [food('w', 'Eau', 0, 0, 0, 0), food('t', 'Thé', 0, 0, 0, 0)] };
  assert.equal(u.eatenPart(water, ['t']), 0.5);
});

test('a meal with only macros is not ticked off food by food', () => {
  assert.equal(u.canTickFoods(lunch()), true);
  assert.equal(u.canTickFoods({ ...lunch(), macrosOnly: true }), false);
  assert.equal(u.canTickFoods({ id: 'x', mealTargets: { calories: 500 } }), false);
});

test('calendar day panel: the foods not eaten, no « ¾ » as well', () => {
  const report = d.nutritionReport({
    meals: [lunch()],
    clientMealLogs: [{ mealId: 'l', status: 'MODIFIED', portion: 0.67, notEatenFoodIds: ['rice', 'oil'] }],
  });
  assert.deepEqual([...report.meals[0].notEaten], ['Riz', 'Huile']);
  assert.equal(report.meals[0].part, '');
  const older = d.nutritionReport({ meals: [lunch()], clientMealLogs: [{ mealId: 'l', status: 'MODIFIED', portion: 0.5 }] });
  assert.deepEqual([...older.meals[0].notEaten], []);
  assert.equal(older.meals[0].part, '½');
});
