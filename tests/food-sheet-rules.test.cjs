// Fiche d'aliment (2026-12-18) : ce qu'elle montre, pareil sur le site et dans l'app.
// 2026-12-20 : calories, protéines, glucides, lipides seulement.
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
  }).outputText, { exports, console, Intl, require: () => ({}) });
  return exports;
}

const r = load('src/app/components/nutrition/food-sheet/food-sheet-rules.ts');
const plain = (v) => JSON.parse(JSON.stringify(v));
const chicken = { energy: 120, protein: 22.5, carbohydrates: 0, fat: 2.62, saturatedFat: 0.563, sugar: 0, fiber: 0,
  sodium: 0.1125, cholesterol: 73, potassium: 334, iron: 0.37, vitaminA: 9, vitaminC: 0, polyols: null, tranFat: undefined };

test('the sheet shows protein, carbs and fat of the serving; a missing value counts as 0', () => {
  assert.deepEqual(plain(r.macrosOf(chicken).map((m) => [m.key, m.label, m.grams])),
    [['protein', 'PROTEIN', 22.5], ['carbs', 'CARBS', 0], ['fat', 'FAT', 2.62]]);
  assert.deepEqual(plain(r.macrosOf({ carbs: 30 }).map((m) => m.grams)), [0, 30, 0]);
  assert.deepEqual(plain(r.macrosOf({}).map((m) => m.grams)), [0, 0, 0]);
  // Nothing else is offered any more.
  assert.equal(r.detailRows, undefined);
  assert.equal(r.microRows, undefined);
});

test('calories: stored value, else 4/4/9', () => {
  assert.equal(r.caloriesOf(chicken), 120);
  assert.equal(r.caloriesOf({ protein: 10, carbs: 5, fat: 2 }), 78);
});

test('readable numbers', () => {
  assert.equal(r.readableAmount(334, 'en'), '334');
  assert.equal(r.readableAmount(22.53, 'en'), '22.5');
  assert.equal(r.readableAmount(0.3712, 'en'), '0.37');
  assert.equal(r.readableAmount(2.0, 'en'), '2');
});

test('family, allergens and diet tags', () => {
  const food = { category: 'poultry', tags: ['MEAT', 'gluten', 'X'] };
  assert.equal(r.categoryOf(food), 'POULTRY');
  assert.equal(r.categoryOf({ category: 'Volailles' }), null);
  assert.deepEqual(plain(r.allergensOf(food)), ['GLUTEN']);
  assert.deepEqual(plain(r.dietTagsOf(food)), ['MEAT']);
  assert.deepEqual(plain(r.allergensOf({})), []);
});
