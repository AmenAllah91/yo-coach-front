// Carte du corps du site (2026-12-18), comme l'app mobile.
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

const r = load('src/app/shared/components/body-map/body-map-rules.ts');
const plain = (v) => JSON.parse(JSON.stringify(v));
const squat = { muscle: 'QUADRICEPS', secondaryMuscles: ['GLUTES'], equipment: 'BARBELL', type: 'STRENGTH' };
const curl = { muscle: 'ARMS', equipment: 'DUMBBELL', secondaryEquipment: ['CABLE'], type: 'MUSCULATION' };
const run = { muscle: null, equipment: 'MACHINE', type: 'CARDIO' };
const all = [squat, curl, run];

test('muscles of the map: main, secondary, old broad groups and aliases', () => {
  assert.deepEqual(plain(r.bodyMusclesOf(squat)), ['QUADRICEPS', 'GLUTES']);
  assert.deepEqual(plain(r.bodyMusclesOf(curl)), ['BICEPS', 'TRICEPS', 'FOREARMS']);
  assert.deepEqual(plain(r.bodyMusclesOf({ muscle: 'abs' })), ['CORE']);
  assert.deepEqual(plain(r.bodyMusclesOf(run)), []);
});

test('filter: type (Force = Musculation), any chosen muscle, any chosen equipment', () => {
  const f = (type, muscles, equipment) => all.filter((e) => r.matchesBodyFilter(e, { type, muscles, equipment }));
  assert.equal(f('MUSCULATION', [], []).length, 2);
  assert.equal(f('CARDIO', [], []).length, 1);
  assert.deepEqual(f('', ['GLUTES', 'BICEPS'], []), [squat, curl]);
  assert.deepEqual(f('', [], ['CABLE']), [curl]);
  assert.deepEqual(f('MUSCULATION', ['GLUTES'], ['DUMBBELL']), []);
  assert.equal(r.hasBodyFilter(r.EMPTY_BODY_FILTER), false);
});

test('counts of each step keep the other steps', () => {
  const filter = { type: 'MUSCULATION', muscles: [], equipment: [] };
  const muscles = r.countBy(all, filter, 'muscles');
  assert.equal(muscles.QUADRICEPS, 1);
  assert.equal(muscles.BICEPS, 1);
  assert.equal(muscles[''], 2);
  const types = r.countBy(all, { type: 'CARDIO', muscles: ['GLUTES'], equipment: [] }, 'type');
  assert.equal(types[''], 1);
  assert.equal(types.MUSCULATION, 1);
  assert.equal(types.CARDIO, undefined);
  const equipment = r.countBy(all, { type: '', muscles: [], equipment: ['BARBELL'] }, 'equipment');
  assert.equal(equipment.DUMBBELL, 1);
  assert.equal(equipment.MACHINE, 1);
});

test('shade: grey without exercise, stronger with more', () => {
  assert.equal(r.muscleShade(0, 5), 0);
  assert.ok(r.muscleShade(5, 5) > r.muscleShade(1, 5));
});

// Rangée « Corps / Muscles / Matériel / Mes exercices » (2026-12-19).
test('menu Muscles: Cardio takes the place of the muscles, a muscle leaves Cardio', () => {
  const chest = { type: '', muscles: ['CHEST'], equipment: ['DUMBBELL'] };
  const cardio = r.toggleCardio(chest);
  assert.deepEqual(plain(cardio), { type: 'CARDIO', muscles: [], equipment: ['DUMBBELL'] });
  assert.deepEqual(plain(r.toggleCardio(cardio)), { type: '', muscles: [], equipment: ['DUMBBELL'] });
  assert.deepEqual(plain(r.toggleMenuMuscle(cardio, 'BACK')), { type: '', muscles: ['BACK'], equipment: ['DUMBBELL'] });
  // « Musculation » chosen in « Corps » stays when a muscle is ticked or unticked.
  const muscu = { type: 'MUSCULATION', muscles: ['BACK'], equipment: [] };
  assert.deepEqual(plain(r.toggleMenuMuscle(muscu, 'BACK')), { type: 'MUSCULATION', muscles: [], equipment: [] });
  assert.deepEqual(plain(r.toggleMenuMuscle(muscu, 'CHEST')), { type: 'MUSCULATION', muscles: ['BACK', 'CHEST'], equipment: [] });
});

test('menu Matériel: several pieces, an exercise passes with one of them', () => {
  let f = { type: '', muscles: [], equipment: [] };
  f = r.toggleMenuEquipment(f, 'BARBELL');
  f = r.toggleMenuEquipment(f, 'CABLE');
  assert.deepEqual(plain(f.equipment), ['BARBELL', 'CABLE']);
  assert.deepEqual(all.filter((e) => r.matchesBodyFilter(e, f)), [squat, curl]);
  assert.deepEqual(plain(r.toggleMenuEquipment(f, 'BARBELL').equipment), ['CABLE']);
});

test('menu numbers: Cardio counted without the muscles, muscles counted outside Cardio', () => {
  assert.equal(r.muscleMenuChosen({ type: 'CARDIO', muscles: [], equipment: [] }), 1);
  assert.equal(r.muscleMenuChosen({ type: 'MUSCULATION', muscles: ['BACK', 'CHEST'], equipment: [] }), 2);
  const withChest = r.muscleMenuCounts(all, { type: '', muscles: ['GLUTES'], equipment: [] });
  assert.equal(withChest.CARDIO, 1);
  assert.equal(withChest.BICEPS, 1);
  const onCardio = r.muscleMenuCounts(all, { type: 'CARDIO', muscles: [], equipment: [] });
  assert.equal(onCardio.QUADRICEPS, 1);
  assert.equal(onCardio.CARDIO, 1);
  const barbellOnly = r.muscleMenuCounts(all, { type: '', muscles: [], equipment: ['BARBELL'] });
  assert.equal(barbellOnly.CARDIO, 0);
  assert.equal(barbellOnly.GLUTES, 1);
  assert.deepEqual(plain(r.MUSCLE_MENU_ORDER).sort(), plain(r.BODY_MAP_MUSCLES).sort());
});
