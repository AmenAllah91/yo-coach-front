// Fiche d'aliment (2026-12-18) : ce qu'elle montre, pareil sur le site et dans l'app.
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

test('details: order, parts under their line, salt in g, cholesterol in mg, empty values left out', () => {
  const rows = r.detailRows(chicken);
  assert.deepEqual(plain(rows.map((x) => x.key)), ['carbohydrates', 'sugar', 'fiber', 'fat', 'saturatedFat', 'protein', 'sodium', 'cholesterol']);
  assert.equal(rows.find((x) => x.key === 'sugar').sub, true);
  assert.equal(rows.find((x) => x.key === 'sodium').unit, 'g');
  assert.equal(rows.find((x) => x.key === 'cholesterol').unit, 'mg');
});

test('vitamins and minerals: units, a 0 kept, null left out', () => {
  assert.deepEqual(plain(r.microRows(chicken).map((x) => [x.key, x.unit])),
    [['potassium', 'mg'], ['iron', 'mg'], ['vitaminA', 'µg'], ['vitaminC', 'mg']]);
  assert.deepEqual(plain(r.microRows({ protein: 3 })), []);
});

test('macro split: share of calories, the three make 100; no macros = 0', () => {
  const split = r.macroSplit({ protein: 10, carbs: 10, fat: 10 });
  assert.deepEqual(plain(split.map((m) => m.percent)), [24, 23, 53]);
  assert.equal(split.reduce((a, m) => a + m.percent, 0), 100);
  assert.deepEqual(plain(r.macroSplit({}).map((m) => m.percent)), [0, 0, 0]);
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
