// Vérification du calendrier 2026-12-25 (points moyens S4 à S7) : « Voir la journée » en vue Mois, jours d'un programme
// PDF / Excel, erreur de chargement, « aujourd'hui » du client.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

/** A file of the site without Angular: decorators do nothing, imports are empty stand-ins unless given in `modules`. */
function load(file, modules = {}) {
  const exports = {};
  const stand = new Proxy({}, { get: () => () => () => undefined });
  const storage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, experimentalDecorators: true },
  }).outputText, { exports, console, localStorage: storage, sessionStorage: storage, require: (name) => modules[name] || stand });
  return exports;
}

const fileCheck = load('src/app/shared/models/program-file-check.ts');
const schedule = load('src/app/shared/models/program-schedule.ts', { './program-file-check': fileCheck });
const calendarFiles = load('src/app/shared/models/calendar-files.ts');
const { CalendarClientsComponent } = load('src/app/components/calendar/calendar-clients/calendar-clients.component.ts', {
  '@shared/models/program-schedule': schedule,
  '@shared/models/program-file-check': fileCheck,
  '@shared/models/calendar-files': calendarFiles,
});

const iso = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/** The calendar of one client (the coach himself), with what these rules read. `today`: the day sent by the server. */
function calendar({ view = 'day', date = new Date(2030, 0, 15), today = '2030-01-15' } = {}) {
  const c = Object.create(CalendarClientsComponent.prototype);
  c.teamSpace = { isTeamSpace: () => false, canRead: () => true, canEdit: () => true };
  c.translate = { instant: (key, params) => (params ? `${key} ${JSON.stringify(params)}` : key), currentLang: 'fr' };
  c.ht = (_en, fr) => fr;
  Object.defineProperty(c, 'calendarLocale', { get: () => 'fr-FR' });
  c.toasts = [];
  c.toast = {
    info: (title) => c.toasts.push(title),
    warning: (title) => c.toasts.push(title),
    error: (title) => c.toasts.push(title),
    show: (toast) => { c.toasts.push(toast.title); return 'toast'; },
    remove: () => {},
  };
  c.openFile = { observed: false, emit: () => {} };
  c.created = [];
  // Since S26 (calendrier-simplifier), « + » on a free day first offers « bibliothèque » or « programme vide ».
  c.openAddChoice = (day) => c.created.push(day);
  c.showPeriod = () => {};
  Object.assign(c, {
    currentView: view, currentDate: date, calendarType: 'workout', selectedClient: 'c1', coachId: 'coach', serverToday: today,
    pick: null, cardMenu: null, narrow: false, wide: false, monthShow: ['workout', 'nutrition'], seenNotes: new Set(),
    workoutPrograms: [], nutritionPrograms: [], workoutFiles: [], nutritionFiles: [], workoutRanges: [], nutritionRanges: [],
    itemsByDate: new Map(), workoutByDate: new Map(), nutritionByDate: new Map(), tasksByDate: new Map(), checkInsByDate: new Map(),
    monthsRead: new Set(), monthsReading: new Set(), monthsFailed: new Set(), tasksFailed: new Set(),
    workoutPlansById: new Map(), mealPlansById: new Map(), tasksByMonth: new Map(), checkInsByMonth: new Map(),
    readGeneration: 0, freshPlans: null, periodFailed: false, periodLoading: false, workoutsLoaded: true, nutritionLoaded: true,
    selectedDate: null, dayFocus: null, dayDetail: null, monthWeeks: [], weekPlan: null, monthDay: null, tasksErrorToast: null,
    weekShown: '', nutritionRowOpened: false,
  });
  return c;
}

/** An answer of the server given at once (`fail`: an error), as the services' observables. */
const answer = (value, fail = false) => ({ subscribe: (observer) => (fail ? observer.error(value) : observer.next(value)) });

/* ---- S4 : en vue Mois, le panneau du jour n'existe pas ---- */

test('S4 — vue Mois : « Voir la journée » ouvre la vue Jour sur ce jour', () => {
  const c = calendar({ view: 'month' });
  c.cardAction('day', 'workout', '2030-01-10', { programId: 'p', id: 'd1', date: '2030-01-10', dayNumber: 3 });
  assert.equal(c.currentView, 'day');
  assert.equal(c.currentDayString, '2030-01-10');
});

test('S4 — vue Mois : une carte de nutrition passée, ou sans programme, ouvre aussi le jour', () => {
  const c = calendar({ view: 'month' });
  c.onCardClick('nutrition', '2030-01-05', { programId: 'p', id: 'n1', date: '2030-01-05', dayNumber: 1 });
  assert.equal(c.currentView, 'day');
  assert.equal(c.currentDayString, '2030-01-05');
  const other = calendar({ view: 'month' });
  other.onCardClick('workout', '2030-01-20', { id: 'x', date: '2030-01-20' });
  assert.equal(other.currentView, 'day');
  assert.equal(other.currentDayString, '2030-01-20');
});

test('S4 — vue Semaine : « Voir la journée » ouvre toujours le panneau sous la semaine', () => {
  const c = calendar({ view: 'week' });
  const opened = [];
  c.selectDay = (date, focus) => opened.push([date, focus]);
  c.cardAction('day', 'nutrition', '2030-01-10', { programId: 'p', id: 'n1', date: '2030-01-10' });
  assert.equal(c.currentView, 'week');
  assert.deepEqual(opened, [['2030-01-10', 'nutrition']]);
});

/* ---- S5 : les jours d'un programme PDF / Excel ---- */

const pdfPlan = {
  id: 'f1', name: 'Prise de masse', resourceType: 'PDF', fileName: 'prise-de-masse.pdf', workoutPlanMode: 'FILE',
  startDate: '2030-01-01', endDate: '2030-01-28',
};

/** The client's PDF program read as the server sends it (the real path: plans → files). */
function withPdf(options) {
  const c = calendar(options);
  c.workoutPlansById = new Map([[pdfPlan.id, pdfPlan]]);
  c.applyPlans();
  return c;
}

test('S5 — un jour couvert par un programme PDF porte son nom, sans « + »', () => {
  const c = withPdf();
  assert.equal(c.workoutFiles.length, 1);
  const day = c.rowDay(new Date(2030, 0, 10));
  assert.equal(day.workoutCovered, true);
  assert.equal(day.nutritionCovered, false);
  assert.equal(day.files.length, 1);
  assert.equal(c.fileLabel(day.files[0]), 'CALENDAR_FILE_COVERS {"kind":"PDF_PROGRAM","name":"Prise de masse"}');
  const after = c.rowDay(new Date(2030, 0, 29));
  assert.equal(after.workoutCovered, false);
  assert.equal(after.files.length, 0);
});

test('S5 — la semaine : la ligne Entraînement des jours du PDF est couverte', () => {
  const c = withPdf({ view: 'week', date: new Date(2030, 0, 30) }); // lun. 28 janv. → dim. 3 févr.
  c.updateMonthGrid();
  assert.deepEqual([...c.weekPlan.days.map((day) => day.workoutCovered)], [true, false, false, false, false, false, false]);
});

test('S5 — le panneau du jour dit le programme PDF au lieu de « Rien de prévu », sans « Ajouter une séance »', () => {
  const c = withPdf();
  const covered = c.buildDayDetail('2030-01-20');
  assert.equal(covered.files.length, 1);
  assert.equal(covered.files[0].day, 20);
  assert.equal(covered.files[0].total, 28);
  assert.equal(covered.addWorkout, false);
  assert.equal(covered.addNutrition, true);
  const free = c.buildDayDetail('2030-02-10');
  assert.equal(free.files.length, 0);
  assert.equal(free.addWorkout, true);
});

test('S5 — « + » sur un jour du PDF ne crée pas de programme : il le dit et ouvre le fichier', () => {
  const c = withPdf();
  c.addItem('2030-01-20', 'workout');
  assert.deepEqual(c.created, []);
  assert.equal(c.viewerFile.plan.id, 'f1');
  assert.match(c.toasts[0], /^CALENDAR_FILE_COVERS_DAY/);
  // Hors des dates du PDF : la création reste proposée.
  c.addItem('2030-02-10', 'workout');
  assert.deepEqual(c.created, ['2030-02-10']);
});

test('S5 — un assistant sans « Entraînement » ne voit pas le PDF d\'entraînement', () => {
  const c = withPdf();
  c.teamSpace = { isTeamSpace: () => true, canRead: (module) => module === 'NUTRITION', canEdit: () => false };
  assert.equal(c.rowDay(new Date(2030, 0, 10)).files.length, 0);
});

/* ---- S6 : une erreur de chargement n'est pas « pas de programme » ---- */

test('S6 — le mois affiché n\'a pas pu être lu : encadré d\'erreur, aucun « + », puis « Réessayer » le relit', () => {
  const c = calendar({ today: '2030-01-14' });
  c.programSchedule = { calendar: () => answer(new Error('réseau'), true) };
  c.tasksApi = { calendar: () => answer({ items: [] }) };
  c.readPeriod();
  assert.equal(c.programsLoaded, true);
  assert.equal(c.periodFailed, true);
  assert.equal(c.dayDetail.addWorkout, false);
  c.addItem('2030-01-20', 'workout');
  assert.deepEqual(c.created, []);
  // « Réessayer » : le mois revient, l'encadré s'en va et le jour du serveur est repris.
  c.programSchedule = { calendar: () => answer({ workoutPlans: [], mealPlans: [], checkIns: [], today: '2030-01-15' }) };
  c.refreshCalendar();
  assert.equal(c.periodFailed, false);
  assert.equal(c.serverToday, '2030-01-15');
  assert.equal(c.dayDetail.addWorkout, true);
  c.addItem('2030-01-20', 'workout');
  assert.deepEqual(c.created, ['2030-01-20']);
});

test('S6 — un mois voisin dont les tâches ont échoué n\'est pas compté comme lu : relu quand le coach y va', () => {
  const c = calendar();
  const asked = [];
  let tasksFail = true;
  c.programSchedule = { calendar: () => answer({ workoutPlans: [], mealPlans: [], checkIns: [], today: '2030-01-15' }) };
  c.tasksApi = { calendar: (_client, from) => { asked.push(from); return answer(tasksFail ? new Error('tâches') : { items: [{ id: 't1', date: from }] }, tasksFail); } };
  c.readPeriod();
  assert.equal(c.monthsRead.has('2030-02'), false);
  assert.equal(c.monthsRead.has('2029-12'), false);
  assert.equal(c.periodFailed, false); // the calendar itself was read
  // No loop: each month was asked once.
  assert.deepEqual([...asked].sort(), ['2029-12-01', '2030-01-01', '2030-02-01']);
  // The coach goes to February: its tasks are read again.
  tasksFail = false;
  c.currentDate = new Date(2030, 1, 10);
  c.readPeriod();
  assert.equal(asked.filter((from) => from === '2030-02-01').length, 2);
  assert.equal(c.monthsRead.has('2030-02'), true);
  assert.equal(c.tasksByMonth.get('2030-02').length, 1);
});

test('S6 — des tâches qui échouent après le calendrier retirent aussi le mois des mois lus', () => {
  const c = calendar();
  let tasksObserver = null;
  c.programSchedule = { calendar: () => answer({ workoutPlans: [], mealPlans: [], checkIns: [] }) };
  c.tasksApi = { calendar: () => ({ subscribe: (observer) => { tasksObserver = tasksObserver || observer; } }) };
  c.readMonth('2030-03', true);
  assert.equal(c.monthsRead.has('2030-03'), true);
  tasksObserver.error(new Error('tâches'));
  assert.equal(c.monthsRead.has('2030-03'), false);
});

/* ---- S7 : « aujourd'hui » = le jour du client envoyé par le serveur ---- */

test('S7 — « Aujourd\'hui » de l\'écran est le jour du serveur (celui du client), comme les règles', () => {
  const c = calendar({ view: 'month', date: new Date(2030, 0, 1), today: '2030-01-11' });
  assert.equal(c.todayString, '2030-01-11');
  assert.equal(c.isToday(new Date(2030, 0, 11)), true);
  assert.equal(c.isToday(new Date(2030, 0, 10)), false);
  const workout = (date) => ({ programId: 'p', id: date, date, sessions: [{ exercises: [{ sets: [] }] }], status: 'PENDING' });
  assert.equal(c.calendarDayStatus(workout('2030-01-11'), '2030-01-11', true).tone, 'today');
  assert.equal(c.calendarDayStatus(workout('2030-01-12'), '2030-01-12', true).tone, 'planned');
  // The screen and the rules agree: a day shown « Manquée » is a day the ⋮ no longer moves.
  ['2030-01-10', '2030-01-11', '2030-01-12'].forEach((date) => {
    assert.equal(c.calendarDayStatus(workout(date), date, true).tone === 'missed', c.isLocked('workout', workout(date)), date);
  });
  assert.equal(c.showsToday, true);
  c.currentDate = new Date(2030, 1, 1);
  assert.equal(c.showsToday, false);
  c.goToday();
  assert.equal(iso(c.currentDate), '2030-01-11');
});

test('S7 — avant la première lecture (ou un autre client), le jour de l\'ordinateur', () => {
  const c = calendar({ today: null });
  assert.equal(c.todayString, iso(new Date()));
  c.serverToday = '2030-01-11';
  c.selectedClient = '';
  c.loadCalendar();
  assert.equal(c.serverToday, null);
  assert.equal(c.todayString, iso(new Date()));
});
