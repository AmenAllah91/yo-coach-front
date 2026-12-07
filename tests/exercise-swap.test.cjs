// « Remplacer » (2026-12-07): the new exercise keeps the coach's numbers (shared/models/exercise-swap.ts).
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

const { swapExercise } = load('src/app/shared/models/exercise-swap.ts');
// Objects made in another context: compared through JSON.
const plain = value => JSON.parse(JSON.stringify(value));

const set = (reps, weight, restMin = 1, restSec = 30, type = 'REGULAR') => ({ setNumber: 1, type, reps, weight, restMin, restSec });
const fresh = (name, type, sets = [set('8', null)]) => ({ id: 'new-id', name, type, sets, description: name + ' from the library' });
const strengthStart = { set: set('8', null, 1, 0), measure: null };

test('same kind: the sets, the note and the group stay, the name and the media change', () => {
  const old = {
    id: 'old-id', name: 'Bench press', type: 'STRENGTH', measure: null,
    supersetGroupId: 'g1', groupType: 'SUPERSET', groupRestSec: 90, coachNote: 'Slow down',
    sets: [set('10', 60, 0, 0, 'WARM_UP'), set('8', 80, 0, 0)],
  };
  const out = plain(swapExercise(old, fresh('Dumbbell press', 'STRENGTH'), strengthStart));
  assert.equal(out.id, 'new-id');
  assert.equal(out.name, 'Dumbbell press');
  assert.equal(out.description, 'Dumbbell press from the library');
  assert.equal(out.supersetGroupId, 'g1');
  assert.equal(out.groupType, 'SUPERSET');
  assert.equal(out.groupRestSec, 90);
  assert.equal(out.coachNote, 'Slow down');
  assert.deepEqual(out.sets, plain(old.sets));
  assert.notEqual(swapExercise(old, fresh('X', 'STRENGTH'), strengthStart).sets[0], old.sets[0], 'copies, not the same objects');
});

test('a timed exercise stays timed (plank → side plank)', () => {
  const old = { id: 'o', name: 'Plank', type: 'STRENGTH', measure: 'TIME', sets: [{ setNumber: 1, durationSec: 45, restMin: 0, restSec: 30 }] };
  const out = plain(swapExercise(old, fresh('Side plank', 'STRENGTH'), strengthStart));
  assert.equal(out.measure, 'TIME');
  assert.equal(out.sets[0].durationSec, 45);
});

test('strength → cardio: as many sets, same rests and kinds, the value from the start set', () => {
  const old = { id: 'o', name: 'Squat', type: 'STRENGTH', sets: [set('10', 60, 1, 30, 'WARM_UP'), set('8', 100, 2, 0)] };
  const start = { set: { setNumber: 1, type: 'REGULAR', duration: 20, weight: null, restMin: 1, restSec: 0 }, measure: null };
  const out = plain(swapExercise(old, fresh('Bike', 'CARDIO'), start));
  assert.equal(out.sets.length, 2);
  assert.deepEqual(out.sets.map(s => [s.setNumber, s.type, s.duration, s.weight, s.restMin, s.restSec, s.reps]),
    [[1, 'WARM_UP', 20, null, 1, 30, undefined], [2, 'REGULAR', 20, null, 2, 0, undefined]]);
  assert.equal(out.measure, null);
});

test('cardio in a group → strength: counted in reps again, the group rest stays', () => {
  const old = { id: 'o', name: 'Rope', type: 'CARDIO', measure: 'TIME', supersetGroupId: 'c1', groupType: 'CIRCUIT', groupRestSec: 60,
    sets: [{ setNumber: 1, type: 'REGULAR', durationSec: 30, restMin: 0, restSec: 0 }] };
  const start = { set: { setNumber: 1, type: 'REGULAR', reps: '15', durationSec: null, weight: null, restMin: 0, restSec: 0 }, measure: null };
  const out = plain(swapExercise(old, fresh('Push-up', 'STRENGTH'), start));
  assert.equal(out.measure, null);
  assert.equal(out.sets[0].reps, '15');
  assert.equal(out.sets[0].durationSec, null);
  assert.equal(out.groupType, 'CIRCUIT');
  assert.equal(out.groupRestSec, 60);
});

test('an exercise without sets takes the new exercise\'s first sets', () => {
  const old = { id: 'o', name: 'Row', type: 'STRENGTH', sets: [] };
  const out = plain(swapExercise(old, fresh('Pull-up', 'STRENGTH', [set('6', null), set('6', null)]), strengthStart));
  assert.equal(out.sets.length, 2);
  assert.equal(out.sets[0].reps, '6');
});
