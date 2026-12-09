// « L'assigner à des clients ? » after creating from the item's own page (Settings › Préférences, 2026-12-09).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

const rules = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(
  'src/app/components/coach-dashboard/post-create-assign/post-create-assign.rules.ts', 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText, { exports: rules });

test('a new program: the editor shows its own address while the router still reads the creation page', () => {
  assert.equal(rules.createdWorkoutId('/workout/create-workout?name=Jambes&durationWeeks=4', '/workout/edit-workout/p1'), 'p1');
  assert.equal(rules.createdWorkoutId('/workout/create-workout', '/workout/edit-workout/p1?returnUrl=%2Fcoach-dashboard'), 'p1');
  // Opening an existing program, or a client's program: nothing was created here.
  assert.equal(rules.createdWorkoutId('/workout/program-library', '/workout/edit-workout/p1'), null);
  assert.equal(rules.createdWorkoutId('/clients/create-workout/c1', '/clients/create-workout/c1/edit/p1'), null);
});

test('a new nutrition plan: its first save adds draftId to the creation address', () => {
  assert.equal(rules.createdNutritionId('/nutrition/create-full-plan?type=full&draftId=n1'), 'n1');
  assert.equal(rules.createdNutritionId('/nutrition/create-macro-plan-total-day?draftId=n2'), 'n2');
  assert.equal(rules.createdNutritionId('/nutrition/create-full-plan?type=full'), null);
  assert.equal(rules.createdNutritionId('/nutrition/create-full-plan/n1?draftId=n1'), null); // an opened plan
});

test('the proposal waits in the editor, shows on the list or the dashboard, is dropped anywhere else', () => {
  assert.equal(rules.isEditorPage('workout', '/workout/edit-workout/p1?returnUrl=x'), true);
  assert.equal(rules.isEditorPage('nutrition', '/nutrition/create-full-plan?draftId=n1'), true);
  assert.equal(rules.isEditorPage('workout', '/workout/program-library'), false);
  assert.equal(rules.isReturnPage('workout', '/workout/program-library'), true);
  assert.equal(rules.isReturnPage('workout', '/coach-dashboard'), true);
  assert.equal(rules.isReturnPage('nutrition', '/nutrition/plans?tab=mine'), true);
  assert.equal(rules.isReturnPage('checkin', '/forms?tab=active'), true);
  assert.equal(rules.isReturnPage('workout', '/clients'), false);
  assert.equal(rules.isReturnPage('nutrition', '/workout/program-library'), false);
});
