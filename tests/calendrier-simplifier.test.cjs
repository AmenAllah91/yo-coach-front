// Vérification du calendrier 2026-12-25 (simplifications S19, S20, S26, S27, S28) : « + » d'un jour sans programme
// (bibliothèque ou programme vide), message et éditeur après une création, relecture au retour sur l'onglet, « Importer
// un PDF / Excel » dans la vue « Fichiers », « Copier une semaine » seulement quand elle sert.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

/**
 * A file of the site without Angular: decorators do nothing, imports are empty stand-ins unless given in `modules`.
 * `globals`: what the page would have (a document, a sessionStorage that keeps what is written).
 */
function load(file, modules = {}, globals = {}) {
  const exports = {};
  const stand = new Proxy({}, { get: () => () => () => undefined });
  const storage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  vm.runInNewContext(ts.transpileModule(read(file), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, experimentalDecorators: true },
  }).outputText, {
    exports, console, crypto, localStorage: storage, sessionStorage: storage, require: (name) => modules[name] || stand, ...globals,
  });
  return exports;
}

const fileCheck = load('src/app/shared/models/program-file-check.ts');
const schedule = load('src/app/shared/models/program-schedule.ts', { './program-file-check': fileCheck });
const calendarFiles = load('src/app/shared/models/calendar-files.ts');
/** The small helpers of the cards (names, what was done, kinds of plan): the real ones, they import nothing. */
const helpers = Object.fromEntries(['session-name', 'nutrition-plan-kind', 'calendar-day', 'client-day-activity', 'coach-defaults',
  'display-name', 'nutrition-math'].map((name) => [`@shared/models/${name}`, load(`src/app/shared/models/${name}.ts`)]));
/** The day windows opened (kind of editor, client, program, day), as the router would show them. */
const outlets = [];
const dayOutlet = { openDayOutlet: (_router, kind, client, plan, day) => outlets.push([kind, client, plan, day]) };
const calendarModules = {
  ...helpers,
  '@shared/models/program-schedule': schedule,
  '@shared/models/program-file-check': fileCheck,
  '@shared/models/calendar-files': calendarFiles,
  '@shared/program-calendar/day-outlet': dayOutlet,
};

/** The page's document: the listeners added, removed, and a way to fire `visibilitychange`. */
const page = {
  visibilityState: 'visible',
  listeners: [],
  addEventListener(type, listener) { this.listeners.push([type, listener]); },
  removeEventListener(type, listener) { this.listeners = this.listeners.filter((entry) => entry[0] !== type || entry[1] !== listener); },
  querySelector: () => null,
  show(state) {
    this.visibilityState = state;
    this.listeners.filter(([type]) => type === 'visibilitychange').forEach(([, listener]) => listener());
  },
};
/** What the calendar writes in the session (its place before it leaves). */
const session = new Map();
const sessionStorage = {
  getItem: (key) => (session.has(key) ? session.get(key) : null),
  setItem: (key, value) => session.set(key, String(value)),
  removeItem: (key) => session.delete(key),
};
const { CalendarClientsComponent, CALENDAR_STALE_AFTER_MS } = load(
  'src/app/components/calendar/calendar-clients/calendar-clients.component.ts', calendarModules, { document: page, sessionStorage });

/** A value made inside the page's sandbox, as plain data (its arrays and objects are not the test's). */
const plain = (value) => JSON.parse(JSON.stringify(value));
const iso = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/** An answer of the server given at once (`fail`: an error), as the services' observables. */
const answer = (value, fail = false) => ({ subscribe: (observer) => (fail ? observer.error(value) : observer.next(value)) });
/** An answer that has not come yet: `reply(value)` gives it. */
function pending() {
  const observers = [];
  return { subscribe: (observer) => observers.push(observer), reply: (value) => observers.forEach((o) => o.next(value)) };
}

/** The calendar of one client (Sami), as these rules read it. `team`: an assistant's levels, or null for the coach. */
function calendar({ view = 'week', date = new Date(2030, 0, 15), today = '2030-01-15', team = null } = {}) {
  const c = Object.create(CalendarClientsComponent.prototype);
  c.teamSpace = {
    isTeamSpace: () => !!team,
    canRead: (module) => !!team && (team[module] || 'NONE') !== 'NONE',
    canEdit: (module) => !!team && team[module] === 'EDIT',
  };
  c.translate = { instant: (key, params) => (params ? `${key} ${JSON.stringify(params)}` : key), currentLang: 'fr' };
  c.ht = (_en, fr) => fr;
  Object.defineProperty(c, 'calendarLocale', { get: () => 'fr-FR' });
  c.toasts = [];
  c.removed = [];
  c.toast = {
    info: (title) => c.toasts.push(title),
    warning: (title) => c.toasts.push(title),
    error: (title) => c.toasts.push(title),
    show: (toast) => { c.toasts.push(toast.title); return `toast-${c.toasts.length}`; },
    remove: (id) => c.removed.push(id),
  };
  c.announced = [];
  c.programSchedule = {
    announceCalendarChange: (undoId, title, details) => c.announced.push({ undoId, title, details }),
    text: (sentence) => sentence.key,
    formatDate: (value) => value,
    calendar: () => answer({ workoutPlans: [], mealPlans: [], checkIns: [] }),
  };
  c.tasksApi = { calendar: () => answer({ items: [] }) };
  c.forgotten = [];
  c.profileCache = { forget: (what, client) => c.forgotten.push([what, client]) };
  c.coachSettingsService = {
    getProgramWeeks: () => 4,
    canCreateFullMealPlan: () => true,
    canCreateMacroDailyPlan: () => true,
    canCreateMacroEachMealPlan: () => true,
  };
  c.navigated = [];
  c.router = { url: '/calendar', navigate: (commands, extras) => { c.navigated.push([commands, extras]); return Promise.resolve(true); } };
  c.emitted = [];
  c.profileAction = { observed: false, emit: (value) => c.emitted.push(value) };
  c.openFile = { observed: false, emit: () => {} };
  c.showPeriod = () => {};
  Object.assign(c, {
    currentView: view, currentDate: date, calendarType: 'workout', selectedClient: 'c1', coachId: 'coach', serverToday: today,
    pick: null, cardMenu: null, copyWeekMenu: false, narrow: false, wide: false, monthShow: ['workout', 'nutrition'], seenNotes: new Set(),
    workoutPrograms: [], nutritionPrograms: [], workoutFiles: [], nutritionFiles: [], workoutRanges: [], nutritionRanges: [],
    itemsByDate: new Map(), workoutByDate: new Map(), nutritionByDate: new Map(), tasksByDate: new Map(), checkInsByDate: new Map(),
    monthsRead: new Set(), monthsReading: new Set(), monthsFailed: new Set(), tasksFailed: new Set(),
    workoutPlansById: new Map(), mealPlansById: new Map(), tasksByMonth: new Map(), checkInsByMonth: new Map(),
    readGeneration: 0, freshPlans: null, periodFailed: false, periodLoading: false, workoutsLoaded: true, nutritionLoaded: true,
    selectedDate: null, dayFocus: null, dayDetail: null, monthWeeks: [], weekPlan: null, monthDay: null, tasksErrorToast: null,
    weekShown: '', nutritionRowOpened: false, clients: [{ id: 'c1', firstName: 'Sami', lastName: 'Ben Ali', email: 'sami@example.com' }],
    embeddedClientName: '', embeddedClientPhoto: '', failedPhotos: new Set(), fileKinds: ['WORKOUT', 'NUTRITION'],
    workoutFileEnabled: true, nutritionFileEnabled: true, createProgramName: '', createProgramDurationWeeks: 4,
    createProgramStartDate: '', createProgramKind: 'FOODS', createProgramSaving: false, createProgramChecking: false,
    createProgramPreviews: {}, createProgramConfirmRows: null, createProgramConfirmed: false, showCreateProgramModal: false,
    addChoice: null, libraryAssign: null, createProgramDay: '',
  });
  return c;
}

/** A workout program built in the app (one day per date), as the server sends it. */
const appWorkout = (id, start, end, extra = {}) => ({
  id, name: `Programme ${id}`, startDate: start, endDate: end, client: { id: 'c1' },
  workoutDays: [{ id: `${id}-1`, dayNumber: 1, workoutSessions: [{ exercises: [{ name: 'Squat', sets: [{ reps: 8 }] }] }] }],
  ...extra,
});
const appMeal = (id, start, end) => ({
  id, name: `Plan ${id}`, startDate: start, endDate: end, client: { id: 'c1' },
  mealDays: [{ id: `${id}-1`, date: start, meals: [{ name: 'Repas 1', foods: [{ name: 'Riz', quantity: '100 g' }] }] }],
});
const pdfWorkout = {
  id: 'f1', name: 'Prise de masse', resourceType: 'PDF', fileName: 'prise-de-masse.pdf', workoutPlanMode: 'FILE',
  startDate: '2030-01-01', endDate: '2030-01-28', client: { id: 'c1' },
};

/** The client's plans read as the server sends them (the real path: plans → days, ranges, files). */
function withPlans(c, { workouts = [], meals = [] } = {}) {
  c.workoutPlansById = new Map(workouts.map((plan) => [plan.id, plan]));
  c.mealPlansById = new Map(meals.map((plan) => [plan.id, plan]));
  c.applyPlans();
  return c;
}

/* ---- S26 : le « + » d'un jour sans programme propose la bibliothèque ou un programme vide ---- */

test('S26 — « + » sur un jour sans programme propose deux choix (pas directement un programme vide)', () => {
  const c = calendar();
  const created = [];
  c.openCreateProgramModal = (day) => created.push(day);
  c.addItem('2030-02-10', 'workout');
  assert.deepEqual(created, []);
  assert.equal(c.addChoice.kind, 'workout');
  assert.equal(c.addChoice.date, '2030-02-10');
  assert.match(c.addChoice.label, /^CALENDAR_ADD_CHOICE_FROM /);
  assert.match(c.addChoice.label, /"kind":"CALENDAR_ROW_WORKOUT"/);
  // Échap ferme le choix.
  c.onEscape();
  assert.equal(c.addChoice, null);
});

test('S26 — un jour passé : le programme commence aujourd\'hui (le jour du client)', () => {
  const c = calendar({ today: '2030-01-15' });
  c.addItem('2030-01-10', 'nutrition');
  assert.equal(c.addChoice.kind, 'nutrition');
  assert.equal(c.addChoice.date, '2030-01-15');
});

test('S26 — « Assigner un programme de la bibliothèque » : la fenêtre d\'assignation, ce client, à partir du jour cliqué', () => {
  const c = calendar();
  c.embeddedClientPhoto = 'https://exemple.test/sami.jpg';
  c.addItem('2030-02-10', 'nutrition');
  c.chooseAdd('library');
  assert.equal(c.addChoice, null);
  assert.equal(c.libraryAssign.kind, 'nutrition');
  assert.equal(c.libraryAssign.start, '2030-02-10');
  assert.equal(c.libraryAssign.client.id, 'c1');
  assert.equal(c.libraryAssign.client.firstName, 'Sami Ben Ali');
  assert.equal(c.libraryAssign.client.email, 'sami@example.com');
  assert.equal(c.libraryAssign.client.avatarUrl, 'https://exemple.test/sami.jpg');
  assert.equal(c.showCreateProgramModal, false);
  // Assigné : la copie des programmes de la fiche client est oubliée (le calendrier se relit par changed$).
  c.onLibraryAssigned();
  assert.deepEqual(c.forgotten, [['nutrition', 'c1']]);
});

test('S26 — « Créer un programme vide » : la fenêtre de création, du bon type, sur ce jour', () => {
  const c = calendar();
  c.addItem('2030-02-10', 'nutrition');
  c.chooseAdd('empty');
  assert.equal(c.libraryAssign, null);
  assert.equal(c.showCreateProgramModal, true);
  assert.equal(c.calendarType, 'nutrition');
  assert.equal(c.createProgramStartDate, '2030-02-10');
});

test('S26 — droits d\'équipe : rien n\'est proposé sur une ligne en lecture seule', () => {
  const c = calendar({ team: { TRAINING: 'EDIT', NUTRITION: 'READ' } });
  c.addItem('2030-02-10', 'nutrition');
  assert.equal(c.addChoice, null);
  c.openAddChoice('2030-02-10', 'nutrition');
  assert.equal(c.addChoice, null);
  c.addItem('2030-02-10', 'workout');
  assert.equal(c.addChoice.kind, 'workout');
  // Un choix resté ouvert ne passe pas outre les droits.
  c.addChoice = { kind: 'nutrition', date: '2030-02-10', label: '' };
  c.chooseAdd('library');
  assert.equal(c.libraryAssign, null);
});

test('S26 — un jour couvert par un PDF : pas de choix, le fichier s\'ouvre (S5)', () => {
  const c = withPlans(calendar(), { workouts: [pdfWorkout] });
  c.addItem('2030-01-20', 'workout');
  assert.equal(c.addChoice, null);
  assert.equal(c.viewerFile.plan.id, 'f1');
});

test('S26 — la page : les deux choix, la fenêtre d\'assignation réutilisée avec la date, les textes en 3 langues', () => {
  const html = read('src/app/components/calendar/calendar-clients/calendar-clients.component.html');
  assert.match(html, /\(click\)="chooseAdd\('library'\)"/);
  assert.match(html, /\(click\)="chooseAdd\('empty'\)"/);
  assert.match(html, /<app-modal-assign-toclient[\s\S]*?\[presetStartDate\]="libraryAssign\.start"[\s\S]*?<\/app-modal-assign-toclient>/);
  assert.match(html, /\[chooseProgram\]="true"/);
  assert.match(html, /\[presetClients\]="\[libraryAssign\.client\]"/);
  const keys = ['CALENDAR_ADD_CHOICE_TITLE', 'CALENDAR_ADD_CHOICE_FROM', 'CALENDAR_ADD_FROM_LIBRARY', 'CALENDAR_ADD_FROM_LIBRARY_HINT',
    'CALENDAR_ADD_EMPTY', 'CALENDAR_ADD_EMPTY_HINT', 'CALENDAR_PROGRAM_CREATED'];
  for (const lang of ['fr', 'en', 'ar']) {
    const texts = JSON.parse(read(`src/assets/i18n/${lang}.json`));
    for (const key of keys) assert.ok(typeof texts[key] === 'string' && texts[key].trim(), `${lang} ${key}`);
    assert.match(texts.CALENDAR_ADD_CHOICE_FROM, /\{\{kind\}\}.*\{\{date\}\}/, lang);
  }
  const fr = JSON.parse(read('src/assets/i18n/fr.json'));
  assert.equal(fr.CALENDAR_ADD_FROM_LIBRARY, 'Assigner un programme de la bibliothèque');
  assert.equal(fr.CALENDAR_ADD_EMPTY, 'Créer un programme vide');
  assert.equal(fr.CALENDAR_PROGRAM_CREATED, 'Programme créé');
  for (const key of keys) assert.doesNotMatch(fr[key], /Attribu|Affect|\btu\b|\bton\b|\bta\b/i, key);
  const ar = JSON.parse(read('src/assets/i18n/ar.json'));
  for (const key of keys) assert.match(ar[key], /[\u0600-\u06FF]/, `ar ${key}`);
});

/* ---- S19 : après « Créer un programme » : un message, et le jour choisi s'ouvre dans l'éditeur ---- */

test('S19 — entraînement : « Programme créé » et la fenêtre du jour cliqué s\'ouvre dans l\'éditeur', () => {
  outlets.length = 0;
  const c = calendar();
  const payloads = [];
  c.workoutService = { createWorkout: (payload) => { payloads.push(payload); return answer({ id: 'w9', scheduleChanges: [] }); } };
  c.openCreateProgramModal('2030-01-20');
  c.createProgramName = 'Programme mars';
  // Le coach avance le début de deux jours : le jour cliqué est le 3e du programme.
  c.createProgramStartDate = '2030-01-18';
  c.submitCreateProgramModal();
  assert.equal(payloads.length, 1);
  assert.equal(payloads[0].startDate, '2030-01-18');
  assert.equal(c.showCreateProgramModal, false);
  // Un seul message, même sans changement sur les autres programmes (avant : souvent aucun).
  assert.deepEqual(plain(c.announced), [{ undoId: null, title: 'CALENDAR_PROGRAM_CREATED', details: [] }]);
  assert.deepEqual(plain(outlets), [['workout', 'c1', 'w9', 3]]);
  assert.deepEqual(c.forgotten, [['workouts', 'c1']]);
});

test('S19 — nutrition : le bon éditeur (objectifs du jour), ce qui a changé ailleurs dans le même message', () => {
  outlets.length = 0;
  const c = calendar();
  c.calendarType = 'nutrition';
  c.nutritionService = {
    createNutritionPlan: () => answer({ id: 'n7', scheduleChanges: [{ kind: 'STOPPED', programName: 'Ancien plan', endDate: '2030-01-19' }] }),
  };
  c.openCreateProgramModal('2030-01-20');
  c.createProgramName = 'Plan sèche';
  c.createProgramKind = 'DAY_MACROS';
  c.submitCreateProgramModal();
  assert.deepEqual(plain(c.announced), [{ undoId: null, title: 'CALENDAR_PROGRAM_CREATED', details: ['ASSIGN_FLOW.LINE_STOPPED'] }]);
  assert.deepEqual(plain(outlets), [['macro-day', 'c1', 'n7', 1]]);
  assert.deepEqual(c.forgotten, [['nutrition', 'c1']]);
});

test('S19 — le début déplacé après le jour cliqué : son premier jour s\'ouvre', () => {
  outlets.length = 0;
  const c = calendar();
  c.workoutService = { createWorkout: () => answer({ id: 'w3' }) };
  c.openCreateProgramModal('2030-01-20');
  c.createProgramName = 'Programme';
  c.createProgramStartDate = '2030-01-27';
  c.submitCreateProgramModal();
  assert.deepEqual(plain(outlets), [['workout', 'c1', 'w3', 1]]);
  assert.equal(c.announced.length, 1);
});

/* ---- S20 : au retour sur l'onglet après plus de 2 minutes, la période affichée est relue ---- */

test('S20 — onglet caché 3 minutes : la période est relue sans vider l\'écran', () => {
  const c = withPlans(calendar(), { workouts: [appWorkout('w1', '2030-01-14', '2030-01-27')] });
  assert.equal(c.workoutPrograms.length, 1);
  const reading = pending();
  let asked = 0;
  c.programSchedule.calendar = () => { asked++; return reading; };
  const start = 1_000_000;
  c.onVisibilityChange(false, start);
  c.onVisibilityChange(true, start + CALENDAR_STALE_AFTER_MS + 60_000);
  assert.ok(asked > 0, 'the months shown are read again');
  assert.equal(c.periodLoading, true);
  // Pendant la lecture, l'écran garde ce qu'il montrait (pas de calendrier vide).
  assert.equal(c.workoutPrograms.length, 1);
  assert.equal(c.programsLoaded, true);
  // La réponse arrive : le client a fait sa séance, la carte suit.
  const done = appWorkout('w1', '2030-01-14', '2030-01-27');
  done.workoutDays[0].status = 'COMPLETED';
  reading.reply({ workoutPlans: [done], mealPlans: [], checkIns: [], today: '2030-01-15' });
  assert.equal(c.periodLoading, false);
  assert.equal(c.workoutPrograms[0].status, 'COMPLETED');
});

test('S20 — un court passage ailleurs, ou rien encore de chargé : rien n\'est relu', () => {
  const c = calendar();
  let asked = 0;
  c.programSchedule.calendar = () => { asked++; return pending(); };
  c.onVisibilityChange(false, 0);
  c.onVisibilityChange(true, 30_000);
  // Visible sans avoir été caché (premier affichage) : rien.
  c.onVisibilityChange(true, 10 * 60_000);
  assert.equal(asked, 0);
  // Le premier chargement n'est pas fini : il n'est pas recommencé à vide.
  c.workoutsLoaded = false;
  c.onVisibilityChange(false, 0);
  c.onVisibilityChange(true, 10 * 60_000);
  assert.equal(asked, 0);
  // Pas de client choisi : rien.
  const none = calendar();
  none.selectedClient = '';
  none.refreshCalendar = () => assert.fail('no client, nothing to read');
  none.onVisibilityChange(false, 0);
  none.onVisibilityChange(true, 10 * 60_000);
});

test('S20 — des retours répétés avec des tâches en erreur : un seul message à la fois, pas de pile', () => {
  const c = calendar();
  c.tasksApi = { calendar: () => answer(new Error('réseau'), true) };
  for (let i = 0; i < 3; i++) {
    c.onVisibilityChange(false, i * 10 * 60_000);
    c.onVisibilityChange(true, i * 10 * 60_000 + CALENDAR_STALE_AFTER_MS + 1);
  }
  const shown = c.toasts.filter((title) => title === 'CALENDAR_TASKS_LOAD_ERROR').length;
  assert.ok(shown >= 2);
  assert.equal(shown - c.removed.length, 1);
});

test('S20 — l\'écoute de « visibilitychange » est posée à l\'ouverture et retirée à la fermeture', () => {
  page.listeners = [];
  const c = calendar();
  const destroyers = [];
  c.destroyRef = { onDestroy: (fn) => destroyers.push(fn) };
  c.coachSettingsService = { ...c.coachSettingsService, loadConfig: () => ({ subscribe: () => {} }) };
  c.programSchedule.changed$ = { pipe: () => ({ subscribe: () => {} }) };
  c.clientService = { getListClientsByCoachWithoutPagination: () => ({ subscribe: () => {} }) };
  c.hideClientFilter = true;
  c.embeddedClientId = 'c1';
  let reads = 0;
  c.programSchedule.calendar = () => { reads++; return answer({ workoutPlans: [], mealPlans: [], checkIns: [] }); };
  c.ngOnInit();
  assert.equal(page.listeners.filter(([type]) => type === 'visibilitychange').length, 1);
  const afterOpen = reads;
  page.show('hidden');
  c.hiddenSince -= CALENDAR_STALE_AFTER_MS + 1;
  page.show('visible');
  assert.ok(reads > afterOpen, 'back on the tab: the period is read again');
  destroyers.forEach((fn) => fn());
  assert.equal(page.listeners.filter(([type]) => type === 'visibilitychange').length, 0);
});

/* ---- S27 : la vue « Fichiers » propose « Importer un PDF / Excel » ---- */

test('S27 — l\'import est proposé pour les types listés que le coach peut changer', () => {
  const coach = calendar();
  assert.deepEqual([...coach.importKinds], ['WORKOUT', 'NUTRITION']);
  // La même liste d'un affichage à l'autre (la liste des fichiers la lit).
  assert.equal(coach.importKinds, coach.importKinds);
  coach.fileKinds = ['NUTRITION'];
  assert.deepEqual([...coach.importKinds], ['NUTRITION']);
  const assistant = calendar({ team: { TRAINING: 'READ', NUTRITION: 'EDIT' } });
  assert.deepEqual([...assistant.importKinds], ['NUTRITION']);
  const reader = calendar({ team: { TRAINING: 'READ', NUTRITION: 'READ' } });
  assert.deepEqual([...reader.importKinds], []);
});

test('S27 — le calendrier seul : la fiche client s\'ouvre sur l\'onglet avec sa fenêtre d\'import, la place est gardée', () => {
  session.clear();
  const c = calendar({ view: 'files' });
  c.onFileListAction({ type: 'import', kind: 'NUTRITION' });
  assert.deepEqual(plain(c.navigated), [[['/clients/profil-client', 'c1'], { queryParams: { tab: 'nutrition', openImport: 'nutrition' } }]]);
  const place = JSON.parse(session.get('yo-coach.calendar-place'));
  assert.equal(place.view, 'files');
  assert.equal(place.client, 'c1');
  // Au retour, la vue « Fichiers » revient.
  const back = calendar({ view: 'week' });
  back.placeRestored = false;
  back.embeddedClientId = null;
  back.selectedClient = '';
  back.restorePlace();
  assert.equal(back.currentView, 'files');
  assert.equal(back.selectedClient, 'c1');
});

test('S27 — dans la fiche client : la fiche ouvre elle-même sa fenêtre ; une ligne en lecture seule : rien', () => {
  const c = calendar({ view: 'files' });
  c.profileAction.observed = true;
  c.onFileListAction({ type: 'import', kind: 'WORKOUT' });
  assert.deepEqual(plain(c.emitted), [{ type: 'import', kind: 'workout' }]);
  assert.deepEqual(c.navigated, []);
  const reader = calendar({ view: 'files', team: { TRAINING: 'READ', NUTRITION: 'EDIT' } });
  reader.onFileListAction({ type: 'import', kind: 'WORKOUT' });
  reader.onFileListAction({ type: 'rename', kind: 'NUTRITION' });
  assert.deepEqual(reader.navigated, []);
  assert.deepEqual(reader.emitted, []);
});

test('S27 — la fiche client ouvre la fenêtre d\'import qui existe déjà (depuis le calendrier ou par l\'adresse)', () => {
  const { ProfilClientComponent } = load('src/app/components/clients/profil-client/profil-client.component.ts');
  const profile = Object.create(ProfilClientComponent.prototype);
  const calls = [];
  profile.setTab = (tab) => calls.push(['tab', tab]);
  profile.openFileWorkoutImportModal = () => calls.push(['import', 'workout']);
  profile.openImportNutritionFileFromProfile = () => calls.push(['import', 'nutrition']);
  profile.onCalendarAction({ type: 'import', kind: 'nutrition' });
  profile.onCalendarAction({ type: 'import', kind: 'workout' });
  assert.deepEqual(calls, [['tab', 'nutrition'], ['import', 'nutrition'], ['tab', 'workouts'], ['import', 'workout']]);
  const source = read('src/app/components/clients/profil-client/profil-client.component.ts');
  assert.match(source, /params\['openImport'\]/);
  assert.match(source, /queryParams: \{ openAssign: null, openImport: null \}/);
});

test('S27 — la page : la liste des fichiers reçoit l\'import, seulement pour les types modifiables', () => {
  const html = read('src/app/components/calendar/calendar-clients/calendar-clients.component.html');
  const list = html.match(/<app-program-files-list[\s\S]*?<\/app-program-files-list>/)[0];
  assert.match(list, /\[writable\]="importKinds\.length > 0"/);
  assert.match(list, /\[actions\]="fileListActions"/);
  assert.match(list, /\[importKinds\]="importKinds"/);
  assert.match(list, /\(action\)="onFileListAction\(\$event\)"/);
  assert.match(read('src/app/shared/components/program-files-list/program-files-list.component.html'), /let kind of importKinds \?\? kinds/);
});

/* ---- S28 : « Copier une semaine » seulement en vue Semaine, quand un programme de l'app couvre la semaine ---- */

test('S28 — vue Semaine sans programme, ou avec un PDF seulement : pas de « Copier une semaine »', () => {
  const empty = calendar({ view: 'week' });
  empty.updateMonthGrid();
  assert.deepEqual([...empty.copyWeekKinds], []);
  const pdf = withPlans(calendar({ view: 'week' }), { workouts: [pdfWorkout] });
  assert.deepEqual([...pdf.copyWeekKinds], []);
});

test('S28 — un programme de l\'app couvre la semaine : le bouton, pour son type ; les deux types : le choix', () => {
  const workout = withPlans(calendar({ view: 'week' }), { workouts: [appWorkout('w1', '2030-01-09', '2030-02-05')] });
  assert.deepEqual([...workout.copyWeekKinds], ['workout']);
  const both = withPlans(calendar({ view: 'week' }), {
    workouts: [appWorkout('w1', '2030-01-09', '2030-02-05')], meals: [appMeal('m1', '2030-01-14', '2030-02-10')],
  });
  assert.deepEqual([...both.copyWeekKinds], ['workout', 'nutrition']);
  const click = { stopPropagation: () => {} };
  both.onCopyWeekClick(click);
  assert.equal(both.copyWeekMenu, true);
  // Une autre semaine, après la fin des deux programmes : le bouton s'en va.
  both.currentDate = new Date(2030, 1, 20);
  both.updateMonthGrid();
  assert.deepEqual([...both.copyWeekKinds], []);
});

test('S28 — vue Jour ou Mois, programme arrêté, ou ligne en lecture seule : pas de bouton', () => {
  const plans = { workouts: [appWorkout('w1', '2030-01-09', '2030-02-05')] };
  for (const view of ['day', 'month']) {
    assert.deepEqual([...withPlans(calendar({ view }), plans).copyWeekKinds], [], view);
  }
  const stopped = withPlans(calendar({ view: 'week' }), {
    workouts: [appWorkout('w1', '2030-01-09', '2030-02-05', { stoppedAt: '2030-01-12' })],
  });
  assert.deepEqual([...stopped.copyWeekKinds], []);
  const reader = withPlans(calendar({ view: 'week', team: { TRAINING: 'READ', NUTRITION: 'EDIT' } }), plans);
  assert.deepEqual([...reader.copyWeekKinds], []);
});

test('S28 — la page : le bouton suit cette liste (plus « tout sauf le mois »)', () => {
  const html = read('src/app/components/calendar/calendar-clients/calendar-clients.component.html');
  assert.match(html, /<div class="copy-week" \*ngIf="copyWeekKinds\.length && !periodFailed"/);
  assert.doesNotMatch(html, /class="copy-week" \*ngIf="currentView !== 'month'/);
});

test('les dates de ces tests : la semaine du 15 janvier 2030 va du lundi 14 au dimanche 20', () => {
  const c = calendar({ view: 'week' });
  const days = c.getWeekDates().map(iso);
  assert.equal(days[0], '2030-01-14');
  assert.equal(days[6], '2030-01-20');
});
