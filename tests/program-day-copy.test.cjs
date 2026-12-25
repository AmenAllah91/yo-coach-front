// Copies between program days (« Copier ce jour », « Dupliquer la semaine », « Coller sur des jours »), run with
// `node --test tests/program-day-copy.test.cjs`.
const { test } = require('node:test');
const assert = require('node:assert/strict');
// Values built inside the vm context have its own prototypes: compare their structure.
const sameAs = (actual, expected) => assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected);
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const DIR = path.join(__dirname, '../src/app/shared/program-copy');
const loaded = {};

class EventEmitter {
  constructor() { this.calls = []; }
  emit(value) { this.calls.push(value); }
}
const angularCore = {
  Component: () => (klass) => klass,
  Injectable: () => (klass) => klass,
  Input: () => () => {},
  Output: () => () => {},
  EventEmitter,
};

function load(file) {
  if (loaded[file]) return loaded[file];
  const exports = {};
  const source = fs.readFileSync(file, 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, experimentalDecorators: true },
  }).outputText;
  vm.runInNewContext(js, {
    exports,
    globalThis: { crypto: require('node:crypto') },
    require: (name) => {
      if (name === '@angular/core') return angularCore;
      if (name.startsWith('./')) return load(path.join(path.dirname(file), name + '.ts'));
      return {};
    },
  });
  loaded[file] = exports;
  return exports;
}

const copy = load(path.join(DIR, 'program-day-copy.ts'));
const { ProgramCopyController } = load(path.join(DIR, 'program-copy-controller.ts'));
const { ProgramDayClipboardService } = load(path.join(DIR, 'program-day-clipboard.service.ts'));
const { CopyDaysModalComponent } = load(path.join(DIR, 'copy-days-modal.component.ts'));
const activity = load(path.join(__dirname, '../src/app/shared/models/client-day-activity.ts'));

/** A workout editor with `count` days; `filled` days have one session with an exercise named after them. */
function editor(count, { filled = [], locked = [], readOnly = false } = {}) {
  const days = Array.from({ length: count }, (_, i) => ({
    id: `d${i}`, date: `2026-11-${String(i + 1).padStart(2, '0')}`, dayNumber: i + 1, title: `Day ${i + 1}`, name: `Day ${i + 1}`,
    status: 'PENDING',
    workoutSessions: filled.includes(i) ? [{ name: 'S', exercises: [{ id: `e${i}`, name: `ex${i}` }] }] : [],
  }));
  days.forEach((day) => (day.session = day.workoutSessions[0] ?? null));
  const host = {
    selected: days[0],
    notes: [],
    restoredDays: [],
  };
  const clipboard = new ProgramDayClipboardService();
  const controller = new ProgramCopyController(clipboard, 'workout', {
    days: () => days,
    selectedDay: () => host.selected,
    isFilled: (day) => (day.workoutSessions || []).length > 0,
    isLocked: (day) => locked.includes(days.indexOf(day)),
    apply: (source, target) => copy.copyWorkoutDayContent(source, target),
    restored: (day) => { host.restoredDays.push(day); day.session = day.workoutSessions?.[0] ?? null; },
    planName: () => 'Force',
    translate: (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key),
    notify: (title, message, undo) => host.notes.push({ title, message, undo }),
    readOnly: () => readOnly,
  });
  return { days, host, controller, clipboard };
}

function modal(inputs) {
  const m = new CopyDaysModalComponent();
  Object.assign(m, inputs);
  m.ngOnChanges();
  return m;
}

test('weekCopies: each day of the week onto the same weekday of the targets, existing days only', () => {
  const copies = copy.weekCopies(1, [2, 3], 17);
  assert.equal(copies.length, 10); // 7 for week 2, 3 for the partial week 3
  sameAs(copies[0], { from: 0, to: 7 });
  sameAs(copies.at(-1), { from: 2, to: 16 });
  sameAs(copy.weekCopies(2, [2], 14), []); // never onto itself
});

test('calendrier 2026-12-25 : « Copier une semaine » copie les 7 jours affichés, lundi sur lundi', () => {
  // Programme de 21 jours commencé un mercredi (7 janv. 2026) : le calendrier affiche lun. 12 → dim. 18 janv.
  // Jours du programme : index 0 = mer. 7, index 5 = lun. 12. La semaine 1 du calendrier commence au lundi 5 (index -2).
  const copies = copy.weekCopies(2, [3], 21, -2);
  sameAs(copies[0], { from: 5, to: 12 }); // lun. 12 → lun. 19
  sameAs(copies.at(-1), { from: 11, to: 18 }); // dim. 18 → dim. 25
  assert.equal(copies.length, 7);
  // La 1re semaine affichée (lun. 5 → dim. 11) n'a que 5 jours du programme : lun. et mar. n'existent pas.
  sameAs(copy.weekCopies(1, [2], 21, -2), [0, 1, 2, 3, 4].map((from) => ({ from, to: from + 7 })));
  // Sans décalage (éditeur) : inchangé.
  sameAs(copy.weekCopies(1, [2], 14)[0], { from: 0, to: 7 });

  const filled = Array.from({ length: 21 }, (_, i) => i >= 5 && i <= 11);
  const m = modal({ mode: 'week', dayCount: 21, sourceWeek: 2, weekOffset: -2, startDate: '2026-01-07', locale: 'fr-FR',
    filled, locked: [] });
  assert.equal(m.weekCount, 4); // 5 → 11, 12 → 18, 19 → 25, 26 → 27 janv.
  sameAs(m.daysOf(1), [0, 1, 2, 3, 4]);
  sameAs(m.daysOf(4), [19, 20]);
  assert.match(m.weekDay(2, 0), /12/);
  assert.match(m.weekDay(2, 6), /18/);
  assert.match(m.weekDay(1, 0), /5/);
  sameAs([...m.selected], [3]); // la semaine suivante cochée à l'ouverture
  sameAs(m.copies.map((c) => [c.from, c.to]), [[5, 12], [6, 13], [7, 14], [8, 15], [9, 16], [10, 17], [11, 18]]);
});

test('copyWorkoutDayContent: content only, the target keeps its place; a default title stays', () => {
  const source = { title: 'Push', name: 'Push', description: 'heavy', workoutSessions: [{ exercises: [{ id: 'e1' }] }], isRestDay: false };
  const target = { id: 't', date: '2026-11-05', dayNumber: 5, title: 'Day 5', name: 'Day 5', status: 'COMPLETED', clientExerciseLogs: [1] };
  copy.copyWorkoutDayContent(source, target);
  assert.equal(target.id, 't');
  assert.equal(target.date, '2026-11-05');
  assert.equal(target.status, 'COMPLETED');
  sameAs(target.clientExerciseLogs, [1]);
  assert.equal(target.title, 'Push');
  assert.equal(target.session, target.workoutSessions[0]);
  source.workoutSessions[0].exercises[0].id = 'changed';
  assert.equal(target.workoutSessions[0].exercises[0].id, 'e1'); // deep copy

  const other = { title: 'Day 3', name: 'Day 3' };
  copy.copyWorkoutDayContent({ title: 'Day 1', workoutSessions: [] }, other);
  assert.equal(other.title, 'Day 3');
});

test('copyMealDayContent: new meal and food ids, targets copied, client fields kept', () => {
  const source = { meals: [{ id: 'm1', foods: [{ id: 'f1' }] }], dayTargets: { calories: 2000 }, cheatMeal: false, refeedDay: true };
  const target = { id: 'd2', date: '2026-11-02', status: 'COMPLETED', hunger: 'low', meals: [] };
  copy.copyMealDayContent(source, target);
  assert.equal(target.id, 'd2');
  assert.equal(target.status, 'COMPLETED');
  assert.equal(target.hunger, 'low');
  assert.equal(target.refeedDay, true);
  assert.equal(target.dayTargets.calories, 2000);
  assert.notEqual(target.meals[0].id, 'm1');
  assert.notEqual(target.meals[0].foods[0].id, 'f1');
  source.dayTargets.calories = 1;
  assert.equal(target.dayTargets.calories, 2000);
});

test('an empty day cannot be copied; a week without a filled day cannot be duplicated', () => {
  const { host, controller, days } = editor(14, { filled: [3] });
  assert.equal(controller.canCopyDay, false); // day 1 is empty
  assert.equal(controller.canDuplicateWeek, true); // week 1 has day 4
  host.selected = days[3];
  assert.equal(controller.canCopyDay, true);
  host.selected = days[8];
  assert.equal(controller.canDuplicateWeek, false); // week 2 is empty
  assert.equal(editor(7, { filled: [0] }).controller.canDuplicateWeek, false); // a single week
  assert.equal(editor(14, { filled: [0], readOnly: true }).controller.canCopyDay, false);
});

test('copy onto days, then « Annuler » puts every target back as it was', () => {
  const { days, host, controller } = editor(14, { filled: [0, 9] });
  const before = JSON.stringify(days[9]);
  controller.openDay();
  assert.equal(controller.modal.mode, 'day');
  controller.confirm([{ from: 0, to: 7 }, { from: 0, to: 9 }]);
  assert.equal(controller.modal, null);
  assert.equal(days[7].workoutSessions[0].exercises[0].name, 'ex0');
  assert.equal(days[9].workoutSessions[0].exercises[0].name, 'ex0');
  assert.equal(host.notes.length, 1);
  assert.match(host.notes[0].title, /COPY_DAYS.DONE/);

  const sameObject = days[9];
  host.notes[0].undo();
  assert.equal(days[9], sameObject); // the editor keeps its reference
  assert.equal(JSON.stringify(days[9]), before);
  assert.equal(days[7].workoutSessions.length, 0);
  assert.equal(days[9].session, days[9].workoutSessions[0]); // relinked
});

test('locked days (past or done by the client) are never written, even if asked', () => {
  const { days, controller } = editor(14, { filled: [0], locked: [7] });
  controller.openDay();
  sameAs(controller.modal.locked.slice(6, 9), [false, true, false]);
  controller.confirm([{ from: 0, to: 7 }, { from: 0, to: 8 }]);
  assert.equal(days[7].workoutSessions.length, 0);
  assert.equal(days[8].workoutSessions.length, 1);
});

test('« Copier vers un autre programme », banner, paste uses it up, « ✕ » cancels it', () => {
  const a = editor(14, { filled: [0] });
  a.controller.openDay();
  a.controller.keepForAnotherProgram();
  assert.equal(a.controller.modal, null);
  assert.equal(a.controller.copied.label, 'WEEK_NUMBER:{"number":1} · DAY_NUMBER:{"number":1} · Force');

  // Another program of the same kind sees the same clipboard (one service in the app).
  const b = editor(7);
  const shared = new ProgramCopyController(a.clipboard, 'workout', {
    days: () => b.days, selectedDay: () => b.days[0], isFilled: () => false, isLocked: () => false,
    apply: (s, t) => copy.copyWorkoutDayContent(s, t), restored: () => {}, planName: () => 'B',
    translate: (k) => k, notify: () => {}, readOnly: () => false,
  });
  assert.ok(shared.copied);
  shared.openPaste();
  assert.equal(shared.modal.mode, 'paste');
  shared.confirm([{ from: null, to: 2 }, { from: null, to: 4 }]);
  assert.equal(b.days[2].workoutSessions[0].exercises[0].name, 'ex0');
  assert.equal(b.days[4].workoutSessions[0].exercises[0].name, 'ex0');
  assert.notEqual(b.days[2].workoutSessions, b.days[4].workoutSessions); // each paste is its own copy
  assert.equal(shared.copied, null); // pasted: the banner goes away

  a.controller.openDay();
  a.controller.keepForAnotherProgram();
  a.controller.cancelKept();
  assert.equal(a.controller.copied, null);
  // A workout day is never offered to a nutrition plan.
  a.controller.keepForAnotherProgram();
  assert.equal(a.clipboard.get('nutrition:FOODS'), null);
});

test('modal, week mode: next week preselected, empty source days and locked targets skipped', () => {
  const filled = Array(21).fill(false);
  [0, 2, 4].forEach((i) => (filled[i] = true));
  const locked = Array(21).fill(false);
  locked[16] = true;
  const m = modal({ mode: 'week', dayCount: 21, sourceWeek: 1, filled, locked });
  sameAs([...m.selected], [2]);
  sameAs(m.copies.map((c) => c.to), [7, 9, 11]);
  m.selectFollowingWeeks();
  sameAs(m.copies.map((c) => c.to), [7, 9, 11, 14, 18]); // 16 is locked
});

test('modal, day mode: shortcuts never pick the source or a locked day; overwrite count', () => {
  const filled = Array(14).fill(false);
  filled[0] = filled[8] = true;
  const locked = Array(14).fill(false);
  locked[1] = true;
  const m = modal({ mode: 'day', dayCount: 14, sourceIndex: 0, filled, locked });
  m.selectSameWeekday();
  sameAs(m.copies, [{ from: 0, to: 7 }]);
  m.selected.clear();
  m.selectAll();
  // Unchecked by default (same rule on every screen): only the empty days receive the copy, the filled one is kept.
  assert.equal(m.copies.length, 11); // 14 - source - locked - filled day 9
  assert.equal(m.overwriteCount, 0);
  assert.equal(m.keptCount, 1);
  // « Remplacer aussi les jours déjà remplis » ticked: the filled day is replaced, with the warning.
  m.replaceFilled = true;
  assert.equal(m.copies.length, 12); // 14 - source - locked
  assert.ok(!m.copies.some((c) => c.to === 0 || c.to === 1));
  assert.equal(m.overwriteCount, 1); // day 9
  assert.equal(m.keptCount, 0);
  m.selected.clear();
  m.selectEmptyDays();
  assert.ok(!m.copies.some((c) => c.to === 8));
  m.toggle(1); // a locked day cannot be added by hand either
  assert.ok(!m.copies.some((c) => c.to === 1));
});

test('modal, paste mode: every day except the locked ones, from the clipboard', () => {
  const m = modal({ mode: 'paste', dayCount: 7, sourceIndex: null, filled: Array(7).fill(false), locked: [true, false, false, false, false, false, false] });
  m.selectAll();
  assert.equal(m.copies.length, 6);
  assert.ok(m.copies.every((c) => c.from === null));
});

test('client activity: the server rule for workout and nutrition days', () => {
  assert.equal(activity.workoutDayActive({ status: 'PENDING' }), false);
  assert.equal(activity.workoutDayActive({ status: 'COMPLETED' }), true);
  assert.equal(activity.workoutDayActive({ status: 'MISSED' }), true);
  assert.equal(activity.workoutDayActive({ status: 'PENDING', clientExerciseLogs: [{}] }), true);
  assert.equal(activity.workoutDayActive({ status: 'PENDING', workoutElapsedSeconds: 12 }), true);
  assert.equal(activity.workoutDayActive({ status: null, overallWorkoutNote: '  ' }), false);
  assert.equal(activity.mealDayActive({ status: 'PENDING', hunger: '' }), false);
  assert.equal(activity.mealDayActive({ status: 'PENDING', energy: 'high' }), true);
  assert.equal(activity.mealDayActive({ status: 'PENDING', clientMealLogs: [{}] }), true);
});

// « Copier ce repas vers d'autres jours » (2026-12-09 ; 2026-12-22 : un repas nommé va sur le repas du même nom, un
// « Repas N » sur la même place, jamais sur un repas nommé autrement)
test('a named meal replaces the meal of the same name, never a meal named otherwise; else it is added', () => {
  const lunch = { id: 'm1', name: 'Déjeuner', mealTime: '12:30', foods: [{ id: 'f1', name: 'Riz', quantity: 100 }] };
  const sameName = { meals: [{ id: 'a', name: 'Petit-déjeuner', foods: [] }, { id: 'b', name: 'Collation', foods: [{ name: 'Fruit' }] }, { id: 'c', name: '  déjeuner ', foods: [{ name: 'Pâtes' }] }] };
  const otherName = { meals: [{ id: 'd', name: 'Petit-déjeuner', foods: [{ name: 'Pain' }] }, { id: 'e', name: 'Collation', foods: [{ name: 'Fruit' }] }] };
  const freePlace = { meals: [{ id: 'f', name: 'Repas 1', foods: [{ name: 'Oeufs' }] }, { id: 'g', name: 'Repas 2', foods: [] }] };
  const filledPlace = { meals: [{ id: 'h', name: 'Repas 1', foods: [] }, { id: 'i', name: 'Repas 2', foods: [{ name: 'Soupe' }] }] };
  const noMeals = {};

  assert.equal(copy.mealCopyIndex(sameName, lunch, 1), 2);
  assert.equal(copy.mealCopyIndex(otherName, lunch, 1), -1);
  assert.equal(copy.mealCopyIndex(freePlace, lunch, 1), 1);
  assert.equal(copy.mealCopyIndex(filledPlace, lunch, 1), -1);
  assert.equal(copy.mealCopyIndex(noMeals, lunch, 0), -1);

  for (const day of [sameName, otherName, freePlace, filledPlace, noMeals]) copy.copyMealToDay(lunch, day, 1);

  assert.deepEqual(sameName.meals.map((m) => m.name), ['Petit-déjeuner', 'Collation', 'Déjeuner']);
  assert.equal(sameName.meals[1].foods[0].name, 'Fruit');
  assert.deepEqual(otherName.meals.map((m) => m.name), ['Petit-déjeuner', 'Collation', 'Déjeuner']);
  assert.equal(otherName.meals[1].id, 'e');
  assert.deepEqual(freePlace.meals.map((m) => m.name), ['Repas 1', 'Déjeuner']);
  assert.deepEqual(filledPlace.meals.map((m) => m.name), ['Repas 1', 'Repas 2', 'Déjeuner']);
  assert.equal(noMeals.meals.length, 1);
  // New ids, and the copied day does not share its objects with the source.
  for (const day of [sameName, otherName, freePlace, filledPlace, noMeals]) {
    const copied = day.meals.find((m) => m.name === 'Déjeuner');
    assert.notEqual(copied.id, 'm1');
    assert.notEqual(copied.foods[0].id, 'f1');
    assert.equal(copied.mealTime, '12:30');
    copied.foods[0].quantity = 999;
  }
  assert.equal(lunch.foods[0].quantity, 100);
});

test('a « Repas N » goes by its place, only onto a meal without a name; else at the end', () => {
  const second = { id: 'm2', name: 'Repas 2', foods: [{ id: 'f1', name: 'Riz' }] };
  const defaults = { meals: [{ id: 'a', name: 'New Meal', foods: [{ name: 'Pain' }] }, { id: 'b', name: 'Meal 2', foods: [{ name: 'Pâtes' }] }] };
  const named = { meals: [{ id: 'c', name: 'Repas 1', foods: [] }, { id: 'd', name: 'Collation', foods: [{ name: 'Fruit' }] }] };
  const short = { meals: [{ id: 'e', name: 'Repas 1', foods: [] }] };
  assert.equal(copy.mealCopyIndex(defaults, second, 1), 1);
  assert.equal(copy.mealCopyIndex(named, second, 1), -1);
  assert.equal(copy.mealCopyIndex(short, second, 1), -1);
  copy.copyMealToDay(second, defaults, 1);
  copy.copyMealToDay(second, named, 1);
  copy.copyMealToDay(second, short, 1);
  assert.equal(defaults.meals[0].foods[0].name, 'Pain');
  assert.equal(defaults.meals[1].foods[0].name, 'Riz');
  assert.deepEqual(named.meals.map((m) => m.id === 'd' ? 'Collation' : m.foods[0]?.name || ''), ['', 'Collation', 'Riz']);
  assert.equal(short.meals.length, 2);
});

test('default meal names follow their place; names typed by the coach never change', () => {
  const numbering = load(path.join(DIR, 'meal-numbering.ts'));
  const label = (n) => `Repas ${n}`;
  // Coach deletes meal 1 of « Repas 1, Repas 2, Repas 3 »: stored = shown = « Repas 1, Repas 2 ».
  const meals = [{ name: 'Repas 2' }, { name: 'Repas 3' }];
  assert.equal(numbering.renumberDefaultMeals(meals, label), true);
  sameAs(meals.map((m) => m.name), ['Repas 1', 'Repas 2']);
  // Moved, duplicated, old names: « Déjeuner » stays, the others take their place.
  const mixed = [{ name: 'Déjeuner' }, { name: 'New Meal' }, { name: 'Meal 1' }, { name: '' }, { name: 'الوجبة 9' }, { name: 'Repas 2 (copie)' }];
  numbering.renumberDefaultMeals(mixed, label);
  sameAs(mixed.map((m) => m.name), ['Déjeuner', 'Repas 2', 'Repas 3', 'Repas 4', 'Repas 5', 'Repas 2 (copie)']);
  assert.equal(numbering.renumberDefaultMeals(mixed, label), false);
  assert.equal(numbering.sameMealName(' Déjeuner  du  midi', 'DÉJEUNER du midi'), true);
  assert.equal(numbering.sameMealName('', ''), false);
});

test('the copy window in meal mode: free and past days locked, replaced meals counted, no « Jours vides »', () => {
  const m = new CopyDaysModalComponent();
  m.mode = 'meal';
  m.mealName = 'Déjeuner';
  m.mealNamed = true;
  m.replacedMeals = ['', 'Déjeuner', '', '', 'Collation', '', ''];
  m.dayCount = 7;
  m.sourceIndex = 0;
  m.filled = [true, true, false, false, true, false, false];
  m.locked = [false, false, true, false, false, false, false];
  m.ngOnChanges();
  m.selectAll();
  sameAs(m.copies.map((c) => c.to), [1, 3, 4, 5, 6]);
  assert.equal(m.overwriteCount, 2);
  // Two different meals replaced: both named in the window.
  assert.equal(m.overwriteKey, 'COPY_DAYS.OVERWRITE_MEALS');
  assert.equal(m.overwriteNames, 'Déjeuner, Collation');
  assert.equal(m.dayTitle(4, 1), 'COPY_DAYS.DAY_MEAL_REPLACED');
  assert.equal(m.dayTitle(3, 1), 'COPY_DAYS.DAY_OF_WEEK');
  assert.equal(m.dayTitle(2, 1), 'COPY_DAYS.MEAL_DAY_LOCKED');
  m.selected.clear();
  m.toggle(1);
  assert.equal(m.overwriteKey, 'COPY_DAYS.OVERWRITE_MEAL_ONE');
  assert.equal(m.overwriteNames, 'Déjeuner');
  m.mode = 'day';
  assert.equal(m.dayTitle(2, 1), 'COPY_DAYS.PAST_DAY');
});
