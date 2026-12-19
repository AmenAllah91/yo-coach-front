// 2026-12-09, programmes and exercises: YoCoach template preview, exercise library filters and type line,
// « Créer « … » » in the editor's exercise panel, names of the clients who have a copy of a library program.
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

const programDays = load('src/app/shared/models/program-days.ts');
const dayTitle = load('src/app/shared/models/workout-day-title.ts');
const preview = load('src/app/components/program-library/template-preview/template-preview.ts', {
  '@shared/models/program-days': programDays,
  '@shared/models/workout-day-title': dayTitle,
});
const validation = load('src/app/components/exercise-library/exercise-validation.ts');
const rules = load('src/app/components/exercise-library/exercise-library-rules.ts', { './exercise-validation': validation });
const displayName = load('src/app/shared/models/display-name.ts');
const copies = load('src/app/components/program-library/create-workout/library-copies.ts', { '@shared/models/display-name': displayName });

const set = (reps) => ({ reps });
const day = (title, ...exercises) => ({ title, workoutSessions: [{ name: 'Séance', exercises }] });

test('template preview: weeks of 7 days in calendar order, rest and empty days, the coach titles only', () => {
  const days = [
    { ...day('Day 2'), dayNumber: 2, restDay: true },
    { ...day('Push', { name: 'Développé couché', sets: [set('8'), set('8'), set('8'), set('8')] }), dayNumber: 1 },
    ...Array.from({ length: 6 }, (_, i) => ({ ...day(`Day ${i + 3}`), dayNumber: i + 3 })),
  ];
  const result = preview.templatePreview(days);
  assert.equal(result.weeks.length, 2);
  assert.equal(result.weeks[0].days.length, 7);
  assert.equal(result.weeks[1].days.length, 1, 'a week started counts');
  assert.deepEqual(JSON.parse(JSON.stringify(result.weeks[0].days[0])),
    { number: 1, title: 'Push', rest: false, exercises: [{ name: 'Développé couché', detail: '4 × 8' }] });
  assert.equal(result.weeks[0].days[1].rest, true);
  assert.equal(result.weeks[0].days[1].title, '', '« Day 2 » is not a title of the coach');
  assert.equal(result.weeks[1].days[0].number, 1);
  assert.equal(result.sessions, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(preview.templatePreview(null))), { weeks: [], sessions: 0 });
});

test('template preview: sets in reps, seconds and minutes', () => {
  assert.equal(preview.setsDetail({ sets: [set('12'), set('10'), set('8')] }), '3 × 12/10/8');
  assert.equal(preview.setsDetail({ measure: 'TIME', sets: [{ durationSec: 30 }, { durationSec: 30 }] }), '2 × 30 s');
  assert.equal(preview.setsDetail({ type: 'CARDIO', sets: [{ duration: 20 }] }), '1 × 20 min');
  assert.equal(preview.setsDetail({ exerciseRef: { type: 'CARDIO' }, sets: [{ duration: 15 }] }), '1 × 15 min');
  assert.equal(preview.setsDetail({ sets: [set('10'), {}] }), '', 'a set without value: no figure rather than a wrong one');
  assert.equal(preview.setsDetail({ sets: [] }), '');
  // an exercise without a name is not listed; a day of the older single session is read too
  const older = { session: { exercises: [{ name: 'Squat', sets: [set(5)] }, { name: ' ', sets: [set(5)] }] } };
  assert.deepEqual(JSON.parse(JSON.stringify(preview.templatePreview([older]).weeks[0].days[0].exercises)), [{ name: 'Squat', detail: '1 × 5' }]);
});

test('exercise library: « Mes exercices » keeps the coach exercises, with the other filters', () => {
  const list = [
    { name: 'Squat', muscle: 'LEGS', equipment: 'BARBELL', type: 'STRENGTH', mine: false },
    { name: 'Squat bulgare', muscle: 'LEGS', equipment: 'DUMBBELL', type: 'MUSCULATION', mine: true },
    { name: 'Rameur', muscle: 'BACK', equipment: 'MACHINE', type: 'CARDIO', mine: true },
  ];
  const names = (filters) => rules.filterExercises(list, { search: '', equipment: '', muscle: '', type: '', owner: 'ALL', ...filters }, (e) => e.mine).map((e) => e.name);
  assert.deepEqual(names({}), ['Squat', 'Squat bulgare', 'Rameur']);
  assert.deepEqual(names({ owner: 'MINE' }), ['Squat bulgare', 'Rameur']);
  assert.deepEqual(names({ owner: 'MINE', search: ' squat ' }), ['Squat bulgare']);
  assert.deepEqual(names({ search: 'machine' }), ['Rameur']);
  assert.deepEqual(names({ muscle: 'LEGS', type: 'STRENGTH' }), ['Squat']);
});

test('exercise type line: what each type is for, both told apart when none is chosen', () => {
  assert.equal(rules.exerciseTypeHintKey('MUSCULATION'), 'EXERCISE_TYPE_HINT_MUSCULATION');
  assert.equal(rules.exerciseTypeHintKey('strength'), 'EXERCISE_TYPE_HINT_STRENGTH');
  assert.equal(rules.exerciseTypeHintKey('CARDIO'), 'EXERCISE_TYPE_HINT_CARDIO');
  assert.equal(rules.exerciseTypeHintKey(''), 'EXERCISE_TYPE_HINT_NONE');
  assert.equal(rules.exerciseTypeHintKey('YOGA'), 'EXERCISE_TYPE_HINT_NONE');
});

test('exercise panel: « Créer « … » » for a name not in the results', () => {
  assert.equal(rules.quickExerciseName('  squat bulgare ', []), 'squat bulgare');
  assert.equal(rules.quickExerciseName('squat bulgare', [{ name: 'Squat' }]), 'squat bulgare', 'a longer name is offered');
  assert.equal(rules.quickExerciseName('Squat', [{ name: ' squat ' }]), '', 'the same name is already there');
  assert.equal(rules.quickExerciseName('a', []), '', 'at least 2 characters');
  assert.equal(rules.quickExerciseName('x'.repeat(101), []), '');
  assert.equal(rules.quickExerciseName(null, null), '');
});

test('exercise panel: the short form follows the library rules, and sends a coach exercise', () => {
  const draft = { name: '  Squat bulgare ', type: 'MUSCULATION', muscle: 'LEGS', equipment: 'DUMBBELL' };
  assert.deepEqual(JSON.parse(JSON.stringify(rules.quickExerciseErrors(draft))), {});
  assert.deepEqual(JSON.parse(JSON.stringify(rules.quickExerciseErrors({ name: ' ', type: '', muscle: 'LEGS', equipment: '' }))),
    { name: 'EX_VALID_NAME_REQUIRED', type: 'EX_VALID_REQUIRED', equipment: 'EX_VALID_REQUIRED' });
  const payload = rules.quickExercisePayload(draft);
  assert.equal(payload.name, 'Squat bulgare');
  assert.equal(payload.isTemplate, false);
  assert.equal(payload.type, 'MUSCULATION');
  assert.equal(payload.muscle, 'LEGS');
  assert.equal(payload.equipment, 'DUMBBELL');
});

test('library banner: the names of the clients, each opening his program, the rest counted', () => {
  const clients = [
    { clientId: 'a', firstName: 'julie', lastName: 'martin', planId: 'p1' },
    { clientId: 'b', firstName: 'Karim', lastName: null, planId: 'p2' },
    { clientId: '', firstName: 'Sans', lastName: 'id', planId: 'p3' },
    { clientId: 'c', firstName: 'Sara', lastName: 'L', planId: 'p4' },
  ];
  const banner = copies.libraryCopiesBanner(clients, 2);
  assert.equal(banner.count, 3);
  assert.deepEqual(JSON.parse(JSON.stringify(banner.shown)), [
    { name: 'Julie Martin', link: ['/clients/create-workout', 'a', 'edit', 'p1'] },
    { name: 'Karim', link: ['/clients/create-workout', 'b', 'edit', 'p2'] },
  ]);
  assert.equal(banner.more, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(copies.libraryCopiesBanner(null))), { count: 0, shown: [], more: 0 });
});

test('every new text is in French, English and Arabic', () => {
  const read = (lang) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src/assets/i18n', `${lang}.json`), 'utf8'));
  const files = ['fr', 'en', 'ar'].map(read);
  const keys = ['TEMPLATE_PREVIEW', 'TEMPLATE_PREVIEW_HINT', 'TEMPLATE_PREVIEW_WEEK', 'TEMPLATE_PREVIEW_DAY', 'TEMPLATE_PREVIEW_EMPTY_DAY',
    'TEMPLATE_PREVIEW_NO_DAYS', 'TEMPLATE_PREVIEW_SESSIONS', 'TEMPLATE_PREVIEW_SESSIONS_ONE', 'WEEKS_COUNT_ONE', 'WEEKS_DAYS_COUNT_ONE',
    'CREATE_WORKOUT_TEMPLATE_INFO_ONE', 'LIBRARY_COPIES_NAMES_ONE', 'LIBRARY_COPIES_NAMES_MANY', 'LIBRARY_COPIES_OPEN', 'LIBRARY_COPIES_MORE',
    'DELETE_PROGRAM_CLIENTS_KEEP_COPY', 'EXERCISE_CREATE_BUTTON', 'EXERCISE_FILTER_LABEL', 'EXERCISE_FILTER_ALL', 'EXERCISE_FILTER_MINE',
    'EXERCISE_MINE_EMPTY', 'EXERCISE_CREATED', 'EXERCISE_UPDATED', 'EXERCISE_DELETED', 'EXERCISE_DELETE_FAILED',
    'EXERCISE_TYPE_HINT_MUSCULATION', 'EXERCISE_TYPE_HINT_STRENGTH', 'EXERCISE_TYPE_HINT_CARDIO', 'EXERCISE_TYPE_HINT_NONE',
    'EXERCISE_QUICK_CREATE_ROW', 'EXERCISE_QUICK_CREATE_TITLE', 'EXERCISE_QUICK_CREATE_HINT', 'EXERCISE_QUICK_CREATE_SAVE',
    'EXERCISE_QUICK_CREATE_ERROR', 'EXERCISE_LAST_SKIPPED'];
  for (const file of files) {
    for (const key of keys) assert.ok(String(file[key] || '').trim(), key);
    assert.ok(file.COPY_DAYS.BUTTON_COPY_WEEK_TO && file.COPY_DAYS.TITLE_WEEK_TO);
  }
  assert.equal(files[0].EXERCISE_CREATE_BUTTON, 'Créer un exercice');
  assert.equal(files[0].COPY_DAYS.BUTTON_COPY_WEEK_TO, 'Copier la semaine vers…');
});

test('library list window: in progress first, finished apart; an older server counts everyone in progress', () => {
  const clients = [
    { clientId: 'a', firstName: 'Julie', lastName: 'Martin', planId: 'p1', finished: false },
    { clientId: 'b', firstName: 'Karim', lastName: 'Ben Ali', planId: 'p2', finished: true },
    { clientId: 'c', firstName: 'Sami', planId: 'p3' },
    { clientId: '', planId: 'p4' },
  ];
  const split = JSON.parse(JSON.stringify(copies.libraryCopiesSplit(clients)));
  assert.deepEqual(split.inProgress.map((c) => c.link[1]), ['a', 'c']);
  assert.deepEqual(split.finished.map((c) => c.link), [['/clients/create-workout', 'b', 'edit', 'p2']]);
  assert.equal(copies.libraryCopiesInProgress(clients), 2);
  assert.equal(copies.libraryCopiesInProgress(null), 0);
});

// « Mes exercices » du panneau de l'éditeur (2026-12-19) : ceux du coach ont un auteur et ne sont pas publics.
test('editor panel: the coach own exercises are the authored, non-public ones', () => {
  assert.equal(rules.isOwnExercise({ createdBy: 'coach-1', isTemplate: false }), true);
  assert.equal(rules.isOwnExercise({ createdBy: 'coach-1' }), true);
  assert.equal(rules.isOwnExercise({ createdBy: 'admin', isTemplate: true }), false);
  assert.equal(rules.isOwnExercise({ createdBy: null }), false);
  assert.equal(rules.isOwnExercise({ createdBy: '  ' }), false);
  assert.equal(rules.isOwnExercise(null), false);
});
