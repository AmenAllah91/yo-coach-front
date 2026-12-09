// Nutrition, check-ins, measurements and photos (2026-12-09): the small rules behind the screens.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(file) {
  const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', file), 'utf8');
  const exports = {};
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText, { exports, require: () => ({}), Set, Number, String, Date });
  return exports;
}
const plain = (value) => JSON.parse(JSON.stringify(value));

// ⇄ « Votre client peut changer cet aliment »
const swap = load('components/nutrition/food-servings/client-swap-mark.ts');

test('swap mark: a food of an active group, or one with the same name', () => {
  const swappable = swap.swappableFoods([
    { active: true, foods: [{ foodRefId: 'rice', name: 'Riz basmati' }, { foodRefId: 'pasta', name: 'Pâtes' }] },
    { active: false, foods: [{ foodRefId: 'bread', name: 'Pain' }] },
    { active: null, foods: [{ foodRefId: 'oats', name: 'Avoine' }] },
  ]);
  assert.equal(swap.clientCanSwap({ name: 'Riz', foodRef: { id: 'rice' } }, swappable), true);
  // an old copy of the same catalogue food: same name, other id (CE matchesOriginalFood)
  assert.equal(swap.clientCanSwap({ name: '  riz BASMATI ', foodRef: { id: 'rice-old' } }, swappable), true);
  // a group switched off (or never switched on) does not count, as on the server
  assert.equal(swap.clientCanSwap({ name: 'Pain', foodRef: { id: 'bread' } }, swappable), false);
  assert.equal(swap.clientCanSwap({ name: 'Avoine', foodRef: { id: 'oats' } }, swappable), false);
  assert.equal(swap.clientCanSwap({ name: 'Poulet', foodRef: { id: 'chicken' } }, swappable), false);
});

test('swap mark: a food typed by hand, or groups not read yet: no mark', () => {
  const swappable = swap.swappableFoods([{ active: true, foods: [{ foodRefId: 'rice', name: 'Riz' }] }]);
  assert.equal(swap.clientCanSwap({ name: 'Riz', foodRef: null }, swappable), false);
  assert.equal(swap.clientCanSwap({ name: 'Riz', foodRef: { id: 'rice' } }, null), false);
  assert.equal(swap.clientCanSwap(null, swappable), false);
  assert.deepEqual(plain([...swap.swappableFoods(null).ids]), []);
});

// Menus and YoCoach templates of the types switched off in Settings › Nutrition
const choices = load('components/nutrition/choose-plan-type-modal/plan-type-choices.ts');
const all = { fullMealPlan: true, macroPlanDaily: true, macroPlanMeal: true };

test('« Repas » and « Remplacements » leave the menu when « Plan complet » is off', () => {
  for (const page of ['/nutrition/meals', '/nutrition/food-replacement-groups']) {
    assert.equal(choices.pageHiddenBySettings(page, { ...all, fullMealPlan: false }), true);
    assert.equal(choices.pageHiddenBySettings(page, all), false);
  }
  assert.equal(choices.pageHiddenBySettings('/nutrition/plans', { ...all, fullMealPlan: false }), false);
  assert.equal(choices.pageHiddenBySettings('/nutrition/custom-foods', { ...all, fullMealPlan: false }), false);
  // settings not known yet: nothing hidden
  assert.equal(choices.pageHiddenBySettings('/nutrition/meals', null), false);
});

test('a YoCoach template of a type switched off is not offered', () => {
  assert.equal(choices.nutritionKindOn('FOODS', { ...all, fullMealPlan: false }), false);
  assert.equal(choices.nutritionKindOn('DAY_MACROS', { ...all, macroPlanDaily: false }), false);
  assert.equal(choices.nutritionKindOn('MEAL_MACROS', { ...all, macroPlanMeal: false }), false);
  assert.equal(choices.nutritionKindOn('FOODS', { ...all, macroPlanDaily: false, macroPlanMeal: false }), true);
  assert.equal(choices.nutritionKindOn('PDF', { fullMealPlan: false, macroPlanDaily: false, macroPlanMeal: false }), true);
});

// The rhythm and the clients of a check-in template
const rhythm = load('components/forms/checkin-rhythm.ts');
const t = (key, params) => key + (params ? JSON.stringify(params) : '');

test('rhythm of a check-in that repeats, in the words of the client file', () => {
  assert.equal(rhythm.checkinRhythm({ frequency: 'WEEKLY', daysOfWeek: ['MON'], time: '09:00:00' }, t),
    'SCHED.WEEKLY_ON{"days":"DAY_MON"} SCHED.AT_TIME{"time":"09:00"}');
  assert.equal(rhythm.checkinRhythm({ frequency: 'DAILY' }, t), 'SCHED.EVERY_DAY');
  assert.equal(rhythm.checkinRhythm({ frequency: 'BIWEEKLY', daysOfWeek: ['MON', 'THU'], biweeklyWeeks: 'W1_3', time: '18:30' }, t),
    'SCHED.BIWEEKLY_ON{"days":"DAY_MON, DAY_THU"} (SCHED.BIWEEKLY_WEEKS_W1_3) SCHED.AT_TIME{"time":"18:30"}');
  assert.equal(rhythm.checkinRhythm({ frequency: 'MONTHLY', monthlyMode: 'SPECIFIC', monthlyDay: 15 }, t), 'SCHED.MONTHLY_DAY{"day":15}');
  assert.equal(rhythm.checkinRhythm({ frequency: 'MONTHLY', monthlyMode: 'END' }, t), 'SCHED.MONTHLY_END');
});

test('a check-in sent by hand has no rhythm; clients: none, one, many', () => {
  assert.equal(rhythm.checkinRhythm(null, t), '');
  assert.equal(rhythm.checkinRhythm({ frequency: null }, t), '');
  assert.equal(rhythm.checkinClientsKey(0), 'CHECKIN_LIST_CLIENTS_NONE');
  assert.equal(rhythm.checkinClientsKey(1), 'CHECKIN_LIST_CLIENTS_ONE');
  assert.equal(rhythm.checkinClientsKey(7), 'CHECKIN_LIST_CLIENTS_MANY');
});

// « Jusqu'au … » / « Sans fin »
const until = load('components/forms/checkin-until.ts');

test('« Sans fin » by default: nothing to fill in, sent as noEndDate', () => {
  const choice = until.defaultUntil();
  assert.equal(choice.noEnd, true);
  assert.equal(until.untilError(choice, '2026-12-09'), null);
  assert.deepEqual(plain(until.untilFields(choice)), { endDate: null, noEndDate: true });
});

test('« Jusqu\'au »: a date today or later, sent as endDate', () => {
  assert.equal(until.untilError({ noEnd: false, until: '' }, '2026-12-09'), 'CHECKIN_UNTIL_REQUIRED');
  assert.equal(until.untilError({ noEnd: false, until: '2026-12-08' }, '2026-12-09'), 'CHECKIN_UNTIL_PAST');
  assert.equal(until.untilError({ noEnd: false, until: '2026-12-09' }, '2026-12-09'), null);
  assert.deepEqual(plain(until.untilFields({ noEnd: false, until: '2027-03-01' })), { endDate: '2027-03-01' });
});

test('the button says « Programmer » when the check-in goes out later', () => {
  assert.equal(until.assignButtonKey(true, false), 'CHECKIN_PROGRAM_BUTTON');
  assert.equal(until.assignButtonKey(false, true), 'CHECKIN_PROGRAM_BUTTON');
  assert.equal(until.assignButtonKey(false, false), 'ASSIGN_FORM');
});

// « Saisir plusieurs mesures »
const batch = load('components/body-measurements/measurement-batch.ts');
const types = [
  { key: 'BODYWEIGHT', min: 20, max: 500 },
  { key: 'WAIST', min: 20, max: 300 },
  { key: 'NECK', min: 10, max: 100 },
];

test('the latest value of each measure, by date then by save time', () => {
  const latest = batch.latestByType([
    { measurementType: 'BODYWEIGHT', value: 80, date: '2026-11-01' },
    { measurementType: 'BODYWEIGHT', value: 78, date: '2026-12-01', createdAt: '2026-12-01T08:00:00Z' },
    { measurementType: 'BODYWEIGHT', value: 77.5, date: '2026-12-01', createdAt: '2026-12-01T19:00:00Z' },
    { measurementType: 'WAIST', value: 90, date: '2026-10-01' },
  ]);
  assert.equal(latest.BODYWEIGHT.value, 77.5);
  assert.equal(latest.WAIST.value, 90);
  assert.equal(latest.NECK, undefined);
});

test('only the boxes filled in are saved; each one checked in the stored unit', () => {
  const values = { BODYWEIGHT: 176, WAIST: '', NECK: null };
  assert.deepEqual(plain(batch.filledTypes(values, types).map((type) => type.key)), ['BODYWEIGHT']);
  // 176 lbs = 79.8 kg: fine
  const lbs = (value, type) => (type.key === 'BODYWEIGHT' ? value / 2.2046226218 : value);
  assert.deepEqual(plain(batch.batchProblems(values, types, lbs)), {});
  assert.deepEqual(plain(batch.batchProblems({ BODYWEIGHT: 5, WAIST: -2, NECK: 'abc' }, types, (value) => value)),
    { BODYWEIGHT: 'RANGE', WAIST: 'POSITIVE', NECK: 'POSITIVE' });
  assert.deepEqual(plain(batch.filledTypes({}, types)), []);
});

// Add a progress photo: what is still missing
const missing = load('components/progress-pictures-module/add-progress-picture-modal/picture-missing.ts');

test('photo window: the photo, the weight and the date, said one by one', () => {
  assert.deepEqual(plain(missing.pictureMissing({ requiredPoses: [], posesWithPhoto: [], weight: null, date: '2026-12-09' })),
    ['PROGRESS_MISSING_PHOTO', 'PROGRESS_MISSING_WEIGHT']);
  assert.deepEqual(plain(missing.pictureMissing({ requiredPoses: [], posesWithPhoto: ['SIDE'], weight: 72.4, date: '' })),
    ['PROGRESS_MISSING_DATE']);
  assert.deepEqual(plain(missing.pictureMissing({ requiredPoses: [], posesWithPhoto: ['FRONT'], weight: 72.4, date: '2026-12-09' })), []);
  assert.deepEqual(plain(missing.pictureMissing({ requiredPoses: [], posesWithPhoto: ['FRONT'], weight: 0, date: '2026-12-09' })),
    ['PROGRESS_MISSING_WEIGHT']);
});

test('photo window: a coach task needs every pose it asks for', () => {
  assert.deepEqual(plain(missing.pictureMissing({ requiredPoses: ['FRONT', 'BACK'], posesWithPhoto: ['FRONT'], weight: 70, date: '2026-12-09' })),
    ['PROGRESS_MISSING_PHOTOS']);
  assert.deepEqual(plain(missing.pictureMissing({ requiredPoses: ['FRONT'], posesWithPhoto: [], weight: 70, date: '2026-12-09' })),
    ['PROGRESS_MISSING_PHOTO']);
  assert.deepEqual(plain(missing.pictureMissing({ requiredPoses: ['FRONT', 'BACK'], posesWithPhoto: ['BACK', 'FRONT'], weight: 70, date: '2026-12-09' })), []);
});

// Every new text exists in the three languages
test('the new texts are in fr, en and ar', () => {
  const keys = ['CLIENT_CAN_SWAP_FOOD', 'FOODS_FILTER_LABEL', 'FOODS_FILTER_ALL', 'FOODS_FILTER_MINE', 'FOOD_MINE_BADGE', 'NO_MY_FOODS_YET',
    'NUTRITION_FREE_DAY_TEXT', 'CHECKIN_USAGE_REACHES_ONE', 'CHECKIN_USAGE_REACHES_MANY', 'CHECKIN_LIST_CLIENTS_NONE',
    'CHECKIN_LIST_CLIENTS_ONE', 'CHECKIN_LIST_CLIENTS_MANY', 'CHECKIN_UNTIL_LABEL', 'CHECKIN_UNTIL_NO_END', 'CHECKIN_UNTIL_NO_END_HINT',
    'CHECKIN_UNTIL_DATE_HINT', 'CHECKIN_UNTIL_REQUIRED', 'CHECKIN_UNTIL_PAST', 'CHECKIN_PROGRAM_BUTTON', 'MEASUREMENTS_BATCH_BUTTON',
    'MEASUREMENTS_BATCH_TITLE', 'MEASUREMENTS_BATCH_TEXT', 'MEASUREMENTS_BATCH_LAST', 'MEASUREMENTS_BATCH_SAVE_ONE',
    'MEASUREMENTS_BATCH_SAVE_MANY', 'MEASUREMENTS_BATCH_EMPTY', 'MEASUREMENTS_BATCH_FIX', 'MEASUREMENTS_BATCH_PARTIAL',
    'PROGRESS_ADD_SUBTITLE', 'PROGRESS_PHOTO_LABEL', 'PROGRESS_UPLOAD_FORMATS', 'PROGRESS_NOTE_PLACEHOLDER', 'PROGRESS_MISSING',
    'PROGRESS_MISSING_PHOTO', 'PROGRESS_MISSING_PHOTOS', 'PROGRESS_MISSING_WEIGHT', 'PROGRESS_MISSING_DATE'];
  for (const lang of ['fr', 'en', 'ar']) {
    const texts = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'assets', 'i18n', `${lang}.json`), 'utf8'));
    for (const key of keys) assert.ok(String(texts[key] || '').trim(), `${lang}: ${key}`);
  }
});
