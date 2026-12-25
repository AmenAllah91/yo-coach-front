// Vérification du calendrier 2026-12-25 (grave 2) : un assistant ouvre le calendrier avec Entraînement OU Nutrition,
// ne voit que les sujets de ses droits et ne modifie que ceux qu'il a en « Modifier ».
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

/** A file of the site without Angular: decorators do nothing, every import is an empty stand-in. */
function load(file) {
  const exports = {};
  const stand = new Proxy({}, { get: () => () => () => undefined });
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, experimentalDecorators: true },
  }).outputText, { exports, console, localStorage: { getItem: () => null, setItem: () => {} }, require: () => stand });
  return exports;
}

const guard = load('src/app/config/guard/team-space.guard.ts');
const { CalendarClientsComponent } = load('src/app/components/calendar/calendar-clients/calendar-clients.component.ts');

const levels = (map) => (module) => (map[module] || 'NONE') !== 'NONE';

test('la page Calendrier s\'ouvre avec Entraînement ou Nutrition, pas avec Suivi seul', () => {
  assert.deepEqual([...guard.teamModulesOfUrl('/calendar')], ['TRAINING', 'NUTRITION']);
  assert.deepEqual([...guard.teamModulesOfUrl('/workout/program-library')], ['TRAINING']);
  assert.deepEqual([...guard.teamModulesOfUrl('/clients')], []);
  assert.equal(guard.teamPageOpen('/calendar', levels({ NUTRITION: 'EDIT' })), true);
  assert.equal(guard.teamPageOpen('calendar?clientId=1', levels({ TRAINING: 'READ' })), true);
  assert.equal(guard.teamPageOpen('/calendar', levels({ TRACKING: 'EDIT', CHAT: 'EDIT' })), false);
  assert.equal(guard.teamPageOpen('/nutrition/plans', levels({ TRAINING: 'EDIT' })), false);
});

/** The calendar with only what these rules read. `team`: the assistant's levels, or null for the coach himself. */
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

test('le coach lui-même garde tout', () => {
  const c = calendar(null);
  assert.equal(c.canWrite('workout'), true);
  assert.equal(c.canWrite('nutrition'), true);
  assert.equal(c.readsSubject('tasks'), true);
  assert.equal(c.canMessage, true);
  const types = c.cardMenuItems('nutrition', day).map((item) => item.type);
  assert.ok(types.includes('move') && types.includes('copyTo'));
});

test('Entraînement « Modifier », Nutrition « Lecture » : la nutrition se lit, rien ne bouge', () => {
  const c = calendar({ TRAINING: 'EDIT', NUTRITION: 'READ' });
  assert.equal(c.canWrite('workout'), true);
  assert.equal(c.canWrite('nutrition'), false);
  assert.equal(c.readsSubject('nutrition'), true);
  assert.equal(c.readsSubject('tasks'), false);
  assert.equal(c.readsSubject('checkins'), false);
  assert.equal(c.canMessage, false);
  assert.deepEqual([...c.cardMenuItems('nutrition', day).map((item) => item.type)], ['edit', 'day']);
  assert.equal(c.cardMenuItems('nutrition', day)[0].label, 'Ouvrir le jour');
  assert.equal(c.cardMenuItems('nutrition', day, true).length, 0);
  assert.ok(c.cardMenuItems('workout', day).some((item) => item.type === 'move'));
});

test('un jour ne se glisse pas sur une ligne en lecture seule', () => {
  const c = calendar({ TRAINING: 'READ', NUTRITION: 'READ' });
  c.dragging = { programId: 'p1', date: '2030-01-07' };
  c.dragKind = 'nutrition';
  c.serverToday = '2030-01-01';
  const target = { dateString: '2030-01-08', nutrition: [{ item: { programId: 'p1', id: 'd2' } }], workout: [] };
  assert.equal(c.dropTargetOf(target, 'nutrition'), null);
});

test('un refus d\'équipe est dit comme tel, pas « Réessayez »', () => {
  const c = calendar({ TRAINING: 'READ' });
  assert.equal(c.calendarChangeError({ error: { code: 'TEAM_MODULE_READ_ONLY' } }), 'COACH_TEAM_REFUSED_READ_ONLY');
  assert.equal(c.calendarChangeError({ error: { code: 'TEAM_MODULE_DENIED' } }), 'COACH_TEAM_REFUSED');
  assert.equal(c.calendarChangeError({ error: { code: 'DAY_DONE' } }), 'CALENDAR_DAY_DONE');
});

test('« Copier une semaine » part des 7 jours affichés (grave 3), même si le programme commence un mercredi', () => {
  const c = calendar(null);
  const week = (monday) => Array.from({ length: 7 }, (_, i) => new Date(2026, 0, monday + i));
  c.copyWeekProgram = () => ({ programId: 'p', start: '2026-01-07', end: '2026-01-27' });
  c.workoutPlansById = new Map([['p', { workoutDays: [] }]]);
  c.serverToday = '2026-01-01';
  c.getWeekDates = () => week(12); // lun. 12 → dim. 18 janv.
  c.openCopyWeek('workout');
  assert.equal(c.copyWeek.weekOffset, -2); // la semaine 1 commence le lundi 5
  assert.equal(c.copyWeek.sourceWeek, 2);
  assert.equal(c.copyWeek.startDate, '2026-01-07');
  assert.equal(c.copyWeek.dayCount, 21);
  c.getWeekDates = () => week(5); // la semaine où il commence
  c.openCopyWeek('workout');
  assert.equal(c.copyWeek.sourceWeek, 1);
  // Un programme qui commence un lundi : les semaines du programme et du calendrier sont les mêmes.
  c.copyWeekProgram = () => ({ programId: 'p', start: '2026-01-05', end: '2026-01-25' });
  c.getWeekDates = () => week(19);
  c.openCopyWeek('workout');
  assert.equal(c.copyWeek.weekOffset, 0);
  assert.equal(c.copyWeek.sourceWeek, 3);
});
