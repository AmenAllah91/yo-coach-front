// « Retirer ce programme » simple (2026-12-29) : dans le menu ⋮ de chaque carte du calendrier, en dernier et en rouge,
// le même nom que dans les onglets Entraînement / Nutrition ; jamais pour un assistant en lecture seule.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(file) {
  const exports = {};
  const stand = new Proxy({}, { get: () => () => () => undefined });
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, experimentalDecorators: true },
  }).outputText, { exports, console, localStorage: { getItem: () => null, setItem: () => {} }, require: () => stand });
  return exports;
}

const { CalendarClientsComponent } = load('src/app/components/calendar/calendar-clients/calendar-clients.component.ts');

function calendar(team) {
  const c = Object.create(CalendarClientsComponent.prototype);
  c.teamSpace = {
    isTeamSpace: () => !!team,
    canRead: (module) => !!team && (team[module] || 'NONE') !== 'NONE',
    canEdit: (module) => !!team && team[module] === 'EDIT',
  };
  c.translate = { instant: (key) => key };
  c.ht = (_en, fr) => fr;
  c.isLocked = () => false;
  return c;
}

const day = { programId: 'p1', id: 'd1', date: '2030-01-07', dayNumber: 1 };

test('le menu ⋮ d\'une carte finit par « Retirer ce programme » (« Retirer ce plan » en nutrition), en rouge', () => {
  const c = calendar(null);
  const workout = c.cardMenuItems('workout', day);
  assert.equal(workout.at(-1).type, 'remove');
  assert.equal(workout.at(-1).label, 'CLIENT_PROGRAMS.REMOVE_PROGRAM');
  assert.equal(workout.at(-1).danger, true);
  assert.equal(c.cardMenuItems('nutrition', day).at(-1).label, 'CLIENT_PROGRAMS.REMOVE_PLAN');
  assert.equal(workout.filter((item) => item.danger).length, 1, 'seule cette ligne est rouge');
});

test('dans le panneau du jour, le bouton rouge suffit : pas de doublon dans le menu', () => {
  const c = calendar(null);
  assert.ok(!c.cardMenuItems('workout', day, true).some((item) => item.type === 'remove'));
});

test('un assistant en lecture seule n\'a jamais « Retirer »', () => {
  const c = calendar({ TRAINING: 'READ', NUTRITION: 'READ' });
  assert.ok(!c.cardMenuItems('workout', day).some((item) => item.type === 'remove'));
  assert.ok(!c.cardMenuItems('nutrition', day).some((item) => item.type === 'remove'));
});

test('le menu ouvre la même fenêtre que le bouton du panneau', () => {
  const c = calendar(null);
  let opened = null;
  c.removeFrom = (kind, item) => { opened = { kind, item }; };
  c.cardMenu = { open: true };
  c.cardAction('remove', 'nutrition', '2030-01-07', day);
  assert.deepEqual(opened, { kind: 'nutrition', item: day });
  assert.equal(c.cardMenu, null, 'le menu se ferme');
});

test('les textes existent dans les 3 langues, et les anciens noms ont disparu', () => {
  for (const lang of ['fr', 'en', 'ar']) {
    const d = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src/assets/i18n', lang + '.json'), 'utf8'));
    for (const key of ['REMOVE_PROGRAM', 'REMOVE_PLAN', 'REMOVE_DATES', 'STOP_TITLE', 'STOP_TEXT_WORKOUT',
      'STOP_TEXT_NUTRITION', 'STOP_CONFIRM', 'STOPPED', 'STOP_NOTHING', 'STOP_FAILED']) {
      assert.ok(d.CLIENT_PROGRAMS[key], lang + ' ' + key);
    }
    assert.equal(d.CLIENT_PROGRAMS.REMOVE, undefined, lang + ' « Retirer du calendrier »');
    assert.equal(d.CALENDAR_REMOVE_PROGRAM, undefined, lang);
  }
  const fr = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src/assets/i18n/fr.json'), 'utf8'));
  assert.equal(fr.CLIENT_PROGRAMS.REMOVE_PROGRAM, 'Retirer ce programme');
  assert.equal(fr.CLIENT_PROGRAMS.STOP_CONFIRM, 'Arrêter aujourd\'hui');
});
