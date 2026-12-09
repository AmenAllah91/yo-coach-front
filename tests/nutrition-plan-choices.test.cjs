// First step of a new nutrition plan (2026-12-09): 4 cards, the types switched off in Settings left out.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

const rules = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(
  'src/app/components/nutrition/choose-plan-type-modal/plan-type-choices.ts', 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText, { exports: rules });

const all = { fullMealPlan: true, macroPlanDaily: true, macroPlanMeal: true, nutritionFileEnabled: true };

test('all on: the 4 cards, in order', () => {
  assert.deepEqual([...rules.nutritionChoices(all, true)], ['full', 'macro-total', 'macro-each', 'file']);
});

test('a type switched off in Settings is not shown', () => {
  assert.deepEqual([...rules.nutritionChoices({ ...all, macroPlanDaily: false }, true)], ['full', 'macro-each', 'file']);
  assert.deepEqual([...rules.nutritionChoices({ ...all, nutritionFileEnabled: false }, true)], ['full', 'macro-total', 'macro-each']);
  // Missing file setting: on, as in CoachSettingsService.
  assert.deepEqual([...rules.nutritionChoices({ fullMealPlan: true, macroPlanDaily: false, macroPlanMeal: false }, true)], ['full', 'file']);
});

test('no file card where a file cannot be imported (YoCoach template)', () => {
  assert.deepEqual([...rules.nutritionChoices(all, false)], ['full', 'macro-total', 'macro-each']);
});

test('a single card is taken at once; none: nothing', () => {
  assert.equal(rules.onlyChoice(rules.nutritionChoices({ ...all, macroPlanDaily: false, macroPlanMeal: false, nutritionFileEnabled: false }, true)), 'full');
  assert.equal(rules.onlyChoice(rules.nutritionChoices({ fullMealPlan: false, macroPlanDaily: false, macroPlanMeal: false }, true)), 'file');
  assert.equal(rules.onlyChoice(rules.nutritionChoices(all, true)), null);
  assert.equal(rules.onlyChoice([]), null);
});

test('every card has a title, a text and an icon', () => {
  for (const choice of ['full', 'macro-total', 'macro-each', 'file']) {
    assert.ok(rules.NUTRITION_CHOICE_TITLES[choice]);
    assert.ok(rules.NUTRITION_CHOICE_TEXTS[choice]);
    assert.ok(rules.NUTRITION_CHOICE_ICONS[choice]);
  }
});
