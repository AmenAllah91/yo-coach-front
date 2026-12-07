// « À corriger » box by box in nutrition (2026-12-07): src/app/components/nutrition/nutrition-fixes.ts.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.join(__dirname, '..', 'src', 'app');
const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file);
  const sandbox = {};
  cache.set(file, sandbox);
  const source = fs.readFileSync(file, 'utf8');
  const resolve = (name) => {
    if (name.startsWith('@shared/')) return path.join(root, 'shared', name.slice(8) + '.ts');
    if (name.startsWith('.')) return path.join(path.dirname(file), name + '.ts');
    return null;
  };
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText, { exports: sandbox, console, setTimeout, require: (name) => (resolve(name) && fs.existsSync(resolve(name)) ? load(resolve(name)) : {}) });
  return sandbox;
}

const { nutritionDayFixes, targetFixKey, foodFixKey, nutritionFixesTitle } = load(path.join(root, 'components/nutrition/nutrition-fixes.ts'));
const t = (key, params) => (params ? `${key} ${JSON.stringify(params)}` : key);
const mealName = (meal, i) => meal.name || `Meal ${i + 1}`;
const plain = (value) => JSON.parse(JSON.stringify(value));

test('macros: an empty box among filled ones, and a negative one', () => {
  assert.equal(targetFixKey({ proteinG: 30, carbsG: null, fatG: 10, calories: 210 }, 'carbsG'), 'FIX_FIELD_MACRO_REQUIRED');
  assert.equal(targetFixKey({ proteinG: 30, carbsG: null, fatG: 10, calories: 210 }, 'proteinG'), '');
  assert.equal(targetFixKey({ proteinG: -5, carbsG: 20, fatG: 10, calories: 150 }, 'proteinG'), 'FIX_FIELD_NEGATIVE');
  // All empty, or all filled: nothing to fix.
  assert.equal(targetFixKey({ proteinG: null, carbsG: null, fatG: null, calories: null }, 'carbsG'), '');
  assert.equal(targetFixKey({ proteinG: 0, carbsG: 0, fatG: 0, calories: 0 }, 'carbsG'), '');
});

test('foods: a quantity of 0 is the box to fix', () => {
  assert.equal(foodFixKey({ name: 'Riz', quantity: 0, unit: 'g' }), 'FIX_FIELD_ABOVE_ZERO');
  assert.equal(foodFixKey({ name: 'Riz', quantity: 100, unit: 'g' }), '');
  assert.equal(foodFixKey({ name: 'Riz', quantity: 100, unit: '' }), 'FIX_DAY_FOOD_UNIT');
});

test('a day of foods: each wrong line named, in the order of the page', () => {
  const day = { meals: [
    { name: 'Breakfast', foods: [{ name: 'Oats', quantity: 50, unit: 'g' }] },
    { name: 'Lunch', foods: [{ name: 'Rice', quantity: 0, unit: 'g' }, { name: 'Chicken', quantity: 0, unit: 'g' }] },
  ] };
  const fixes = plain(nutritionDayFixes(day, null, t, mealName));
  assert.deepEqual(fixes.map((fix) => fix.key), ['m1-f0', 'm1-f1']);
  assert.equal(fixes[0].where, 'Lunch · Rice · FOOD_PORTIONS');
  assert.equal(nutritionFixesTitle(fixes, 'GO', ': '), 'GO\nLunch · Rice · FOOD_PORTIONS: FIX_FIELD_ABOVE_ZERO\nLunch · Chicken · FOOD_PORTIONS: FIX_FIELD_ABOVE_ZERO');
});

test('macros per meal and per day', () => {
  const perMeal = { meals: [{ name: 'Lunch', foods: [], mealTargets: { proteinG: 30, carbsG: null, fatG: null, calories: 120 } }] };
  assert.deepEqual(plain(nutritionDayFixes(perMeal, 'EACH_MEAL', t, mealName)).map((fix) => fix.key), ['m0-carbsG', 'm0-fatG']);
  const perDay = { meals: [], dayTargets: { proteinG: 150, carbsG: -1, fatG: 60, calories: 1000 } };
  assert.deepEqual(plain(nutritionDayFixes(perDay, 'TOTAL_FOR_DAY', t, mealName)), [{ key: 'day-carbsG', where: 'CARBS', message: 'FIX_FIELD_NEGATIVE' }]);
  // A day already right, or a free day: nothing.
  assert.deepEqual(plain(nutritionDayFixes({ meals: [], dayTargets: { proteinG: 1, carbsG: 1, fatG: 1, calories: 17 } }, 'TOTAL_FOR_DAY', t, mealName)), []);
  assert.deepEqual(plain(nutritionDayFixes({ cheatMeal: true, meals: [] }, 'TOTAL_FOR_DAY', t, mealName)), []);
});
