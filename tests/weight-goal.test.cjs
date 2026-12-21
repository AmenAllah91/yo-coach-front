// Client profile, goal weight (2026-12-09): a weight GAIN showed « 0 % », « Encore 0 kg » and a green arrow down.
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

const { weightGoalProgress } = load('src/app/components/clients/shared/weight-goal.ts');
const plain = value => JSON.parse(JSON.stringify(value));

test('loss: 90 → 85, goal 80: half way, 5 kg left, toward the goal', () => {
  assert.deepEqual(plain(weightGoalProgress(90, 85, 80)), { change: -5, remaining: 5, percent: 50, towardGoal: true });
});

test('gain: 60 → 63, goal 70: 30 %, 7 kg left, toward the goal (arrow up)', () => {
  assert.deepEqual(plain(weightGoalProgress(60, 63, 70)), { change: 3, remaining: 7, percent: 30, towardGoal: true });
});

test('away from the goal: 0 %, the whole way plus the extra left, not toward', () => {
  assert.deepEqual(plain(weightGoalProgress(60, 58, 70)), { change: -2, remaining: 12, percent: 0, towardGoal: false });
  assert.deepEqual(plain(weightGoalProgress(90, 92, 80)), { change: 2, remaining: 12, percent: 0, towardGoal: false });
});

test('goal reached or passed: 100 %, nothing left', () => {
  assert.equal(weightGoalProgress(60, 70, 70).percent, 100);
  assert.equal(weightGoalProgress(60, 72, 70).remaining, 0);
  assert.equal(weightGoalProgress(60, 72, 70).percent, 100);
  assert.equal(weightGoalProgress(90, 78, 80).remaining, 0);
  assert.equal(weightGoalProgress(90, 78, 80).percent, 100);
});

test('no change, no goal, no weigh-in', () => {
  assert.equal(weightGoalProgress(80, 80, 70).towardGoal, null);
  assert.deepEqual(plain(weightGoalProgress(80, 78, null)), { change: -2, remaining: null, percent: 0, towardGoal: null });
  assert.deepEqual(plain(weightGoalProgress(null, null, 70)), { change: null, remaining: null, percent: 0, towardGoal: null });
});

test('decimals do not leave crumbs', () => {
  assert.equal(weightGoalProgress(80, 80.1, 85).change, 0.1);
  assert.equal(weightGoalProgress(80, 80.1, 85).remaining, 4.9);
});
