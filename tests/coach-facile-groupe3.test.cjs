// 2026-12-23 (groupe 3, « le coach trouve tout facile ») : grammes tapés tels quels, séance sans nom, cardio en
// secondes dans un groupe, recherche sans accents + mots français, « Squat existe déjà », erreurs du serveur traduites.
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
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText, { exports, console, require: name => dependencies[name] ?? {} });
  return exports;
}

const plain = (value) => JSON.parse(JSON.stringify(value));
const validation = load('src/app/components/exercise-library/exercise-validation.ts');
const rules = load('src/app/components/exercise-library/exercise-library-rules.ts', { './exercise-validation': validation });
const groups = load('src/app/shared/models/exercise-groups.ts');
const sessionName = load('src/app/shared/models/session-name.ts');
const httpError = load('src/app/shared/models/http-error-message.ts');
const days = load('src/app/shared/models/program-days.ts');
const math = load('src/app/shared/models/nutrition-math.ts');
const servingRules = load('src/app/components/nutrition/food-servings/food-serving-rules.ts');
const swap = load('src/app/components/nutrition/food-servings/food-swap.ts', {
  '@shared/models/nutrition-math': math, './food-serving-rules': servingRules,
});
const serving = load('src/app/components/nutrition/food-servings/plan-food-serving.ts', {
  '@shared/models/nutrition-math': math, './food-serving-rules': servingRules, './food-swap': swap,
});

test('aliments : 150 g se tape 150, la quantité enregistrée ne change pas ; un œuf se compte', () => {
  const rice = { name: 'Riz', quantity: 100, unit: 'g', serving: { id: 's', size: 100, unit: 'g', energy: 130 } };
  assert.equal(serving.lineByAmount(rice), true);
  assert.equal(serving.lineEntry(rice), 100);
  assert.equal(serving.setLineEntry(rice, 150), true);
  assert.equal(rice.quantity, 150, 'quantity = 1,5 × 100 g, as before');
  assert.equal(math.lineMacros(rice).calories, 195);
  assert.equal(serving.lineStep(rice), 10);
  assert.equal(serving.setLineEntry(rice, ''), false);

  const egg = { name: 'Œuf', quantity: 2, unit: 'œuf', serving: { id: 'e', size: 1, unit: 'œuf', energy: 70 } };
  assert.equal(serving.lineByAmount(egg), false);
  assert.equal(serving.lineEntry(egg), 2);
  serving.setLineEntry(egg, 3);
  assert.equal(egg.quantity, 3);

  const label = (unit) => String(unit);
  assert.equal(serving.servingOptionLabel({ size: 100, unit: 'Grams' }, [{ size: 100, unit: 'Grams' }, { size: 1, unit: 'œuf' }], label), 'g');
  assert.equal(serving.servingOptionLabel({ size: 1, unit: 'œuf' }, [], label), '1 œuf');
  assert.equal(serving.servingOptionLabel({ size: 30, unit: 'g' }, [{ size: 100, unit: 'g' }, { size: 30, unit: 'g' }], label), 'g (30 g)');
});

test('fenêtre « Ajouter un aliment » : en grammes pour une unité en g', () => {
  const picker = new serving.PlanFoodServing(() => false);
  picker.start({ id: 'f', name: 'Riz', servings: [{ id: 'g', size: 100, unit: 'g', energy: 130 }] });
  assert.equal(picker.byAmount, true);
  assert.equal(picker.entry, 100);
  picker.entry = 150;
  assert.equal(picker.quantity, 150);
  picker.entry = '';
  assert.equal(picker.entry, null);
  assert.equal(picker.quantity, 0);
});

test('séance sans nom : valable, « Séance 2 » à sa place, « Main Session » ne compte pas', () => {
  const day = { workoutSessions: [{ name: '', exercises: [{ name: 'Squat', type: 'MUSCULATION', sets: [{ reps: '10' }] }] }] };
  assert.equal(days.workoutDayStatus(day), 'FILLED');
  const numbered = (n) => `Séance ${n}`;
  assert.equal(sessionName.sessionDisplayName('', 1, numbered), 'Séance 2');
  assert.equal(sessionName.sessionDisplayName('Main Session', 0, numbered), 'Séance 1');
  assert.equal(sessionName.sessionDisplayName(' Jambes ', 0, numbered), 'Jambes');
  assert.equal(sessionName.isDefaultSessionName('main session'), true);
});

test('cardio dans un groupe : en secondes, sans case rouge ; retour en minutes quand le compte est rond', () => {
  const run = { name: 'Course', type: 'CARDIO', supersetGroupId: 'g', sets: [{ duration: 5 }, { duration: 2 }] };
  const squat = { name: 'Squat', type: 'MUSCULATION', supersetGroupId: 'g', sets: [{ reps: '10' }, { reps: '10' }] };
  groups.syncGroup([run, squat], 'CIRCUIT');
  assert.equal(run.measure, 'TIME');
  assert.deepEqual(run.sets.map((s) => s.durationSec), [300, 120]);
  assert.equal(days.workoutDayStatus({ workoutSessions: [{ exercises: [run, squat] }] }), 'FILLED');
  groups.changeMeasure(run, 'REPS');
  assert.equal(run.measure, 'TIME', 'a grouped cardio stays in seconds');
  run.sets[0].durationSec = 240;
  run.sets[1].durationSec = 45;
  groups.ungroup([run, squat]);
  assert.equal(run.measure, null);
  assert.deepEqual(run.sets.map((s) => s.duration), [4, 2], '45 s is not a whole minute: the minutes stay');
  assert.equal(days.workoutDayStatus({ workoutSessions: [{ exercises: [run] }] }), 'FILLED');
});

test('recherche d\'exercices : sans accents, mots français des muscles et du matériel', () => {
  const list = [
    { name: 'Développé couché', muscle: 'CHEST', equipment: 'BARBELL', type: 'MUSCULATION' },
    { name: 'Écarté à la poulie', muscle: 'CHEST', equipment: 'CABLE', type: 'MUSCULATION' },
    { name: 'Squat', muscle: 'QUADRICEPS', secondaryMuscles: ['GLUTES'], equipment: 'BARBELL', type: 'MUSCULATION' },
    { name: 'Rameur', muscle: 'BACK', equipment: 'MACHINE', type: 'CARDIO' },
  ];
  const names = (search) => plain(rules.filterExercises(list, { search, equipment: '', muscle: '', type: '', owner: 'ALL' }, () => false).map((e) => e.name));
  assert.deepEqual(names('developpe'), ['Développé couché']);
  assert.deepEqual(names('ECARTE'), ['Écarté à la poulie']);
  assert.deepEqual(names('poitrine'), ['Développé couché', 'Écarté à la poulie']);
  assert.deepEqual(names('pectoraux poulie'), ['Écarté à la poulie']);
  assert.deepEqual(names('fessiers'), ['Squat'], 'a secondary muscle counts');
  assert.deepEqual(names('dos'), ['Rameur']);
  assert.deepEqual(names('chest'), ['Développé couché', 'Écarté à la poulie']);
  assert.deepEqual(names('epaul'), []);
});

test('« Squat existe déjà » : toute la bibliothèque, accents et majuscules ignorés ; 409 EXERCISE_EXISTS lu', () => {
  const library = [{ id: '1', name: 'Développé couché' }, { id: '2', name: 'Squat' }];
  assert.equal(rules.findSameExercise(' developpe  COUCHE ', library).id, '1');
  assert.equal(rules.quickExerciseName('squat', library), '');
  assert.equal(rules.quickExerciseName('squat bulgare', library), 'squat bulgare');
  const conflict = { status: 409, error: { code: 'EXERCISE_EXISTS', params: { id: '9', name: 'Squat', yocoach: true } } };
  assert.deepEqual(plain(rules.exerciseExistsError(conflict)), { id: '9', name: 'Squat', yocoach: true });
  assert.equal(rules.exerciseExistsError({ status: 409, error: {} }), null);
});

test('erreurs du serveur pour un programme : en mots du coach', () => {
  assert.equal(httpError.programErrorKey({ status: 404, error: { code: 'PROGRAM_NOT_FOUND' } }), 'HTTP_ERROR.PROGRAM_NOT_FOUND');
  assert.equal(httpError.programErrorKey({ status: 500, error: { code: 'UNEXPECTED_ERROR' } }), 'HTTP_ERROR.SERVER');
  assert.equal(httpError.programErrorKey({ status: 500, error: 'boom' }), null);
});

const goal = load('src/app/components/nutrition/day-goal.ts');

test('objectif du jour : calories > 0 obligatoires, macros facultatives ≥ 0, barre plafonnée', () => {
  assert.deepEqual(plain(goal.dayGoalOf({ calories: '2000', proteinG: '150', carbsG: '', fatG: null })), { calories: 2000, proteinG: 150, carbsG: null, fatG: null });
  assert.equal(goal.dayGoalOf({ calories: '', proteinG: '150', carbsG: '', fatG: '' }), null);
  assert.equal(goal.dayGoalOf({ calories: 2000, proteinG: -1, carbsG: '', fatG: '' }), null);
  assert.deepEqual(Object.keys(goal.dayGoalErrors({ calories: 0, proteinG: 'x', carbsG: '', fatG: '' })), ['calories', 'proteinG']);
  assert.equal(goal.readDayGoal(null), null);
  assert.deepEqual(plain(goal.goalProgress(1850, 2000)), { percent: 93, over: false });
  assert.deepEqual(plain(goal.goalProgress(2300, 2000)), { percent: 100, over: true });
  assert.deepEqual(plain(goal.goalProgress(500, null)), { percent: 0, over: false });
});
