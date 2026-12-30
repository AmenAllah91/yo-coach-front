// « Supprimer ce programme » dans « Modifier » (2026-12-30) : l'utilisateur ne trouvait pas comment supprimer un programme
// depuis son écran (liste ou calendrier). Bibliothèque : la fenêtre de suppression de la liste ; programme d'un client :
// « Retirer ce programme » (« Arrêter aujourd'hui » s'il l'a suivi) ; jamais en lecture seule ni pour le modèle d'un autre.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

function load(file, modules) {
  const exports = {};
  const stand = new Proxy({}, { get: () => () => () => undefined });
  vm.runInNewContext(ts.transpileModule(read(file), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, experimentalDecorators: true },
  }).outputText, {
    exports, console, setTimeout, clearTimeout, setInterval, clearInterval,
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    require: (name) => modules[name] || stand,
  });
  return exports;
}

const { CreateWorkoutComponent } = load('src/app/components/program-library/create-workout/create-workout.component.ts', {
  '@shared/models/program-schedule': {
    todayIso: () => '2030-01-10',
    isHasActivityError: (e) => e?.status === 409 && e?.error?.code === 'PROGRAM_HAS_ACTIVITY',
  },
  '@shared/models/client-day-activity': { workoutDayActive: (day) => !!day.done },
  '@shared/models/workout-day-title': { weeksOfDays: (n) => Math.ceil(n / 7) },
  './program-editor-draft': { deleteProgramDraft: () => {} },
});

function editor({ client = false, removable = true, server } = {}) {
  const c = Object.create(CreateWorkoutComponent.prototype);
  const calls = { toasts: [], back: 0, libraryChanged: 0, scheduleChanged: 0, deleted: [] };
  Object.defineProperty(c, 'clientId', { value: client ? 'c1' : null });
  // Le programme et ses jours sont ceux de la façade de l'éditeur.
  c.facade = {
    plan: { id: 'p1', name: 'Force 4 semaines' },
    days: [{ done: true }, { done: true }, {}, {}, {}, {}, {}],
    setPlan(plan) { this.plan = plan; },
  };
  Object.assign(c, {
    isEditMode: true, readOnly: false, embedded: false, planLoading: false, planLoadError: null,
    planEditOpen: true, isVisibleToOthers: false, stoppedAt: null,
    startDate: '2030-01-06', endDate: '2030-02-02',
    teamLibrary: { removable: () => removable },
    translate: { instant: (key) => key },
    toast: { success: (t) => calls.toasts.push(['success', t]), show: (o) => calls.toasts.push([o.type, o.title]) },
    programSchedule: { changed$: { next: () => calls.scheduleChanged++ } },
    workoutService: {
      libraryChanged: { next: () => calls.libraryChanged++ },
      deleteWorkout: (id) => ({ subscribe: (o) => { calls.deleted.push(id); server ? o.error(server) : o.next(); } }),
    },
    savedContent: { changed: () => true },
    content: () => 'x',
    goBack: () => calls.back++,
  });
  return { c, calls };
}

test('le bouton est là pour un programme enregistré que le coach peut changer', () => {
  assert.equal(editor().c.canDeleteHere, true);
  assert.equal(editor({ client: true }).c.canDeleteHere, true);
  for (const change of [{ readOnly: true }, { embedded: true }, { planLoading: true }, { isEditMode: false }, { workoutPlan: {} }]) {
    const { c } = editor();
    Object.assign(c, change);
    assert.equal(c.canDeleteHere, false, JSON.stringify(change));
  }
  // Équipe : le modèle d'un autre ne se supprime pas (la même règle que la liste).
  assert.equal(editor({ removable: false }).c.canDeleteHere, false);
  // Le programme d'un client se retire même dans une équipe (la fiche du client fait pareil).
  assert.equal(editor({ client: true, removable: false }).c.canDeleteHere, true);
});

test('bibliothèque : « Modifier » se ferme, la fenêtre de suppression s\'ouvre ; supprimé, on revient sans question', () => {
  const { c, calls } = editor();
  c.askDeleteProgram();
  assert.equal(c.planEditOpen, false);
  assert.equal(c.deleteOpen, true);
  assert.equal(c.removeTarget ?? null, null);
  assert.equal(c.hasUnsavedChanges(), true);
  c.confirmDeleteProgram();
  assert.deepEqual(calls.deleted, ['p1']);
  assert.equal(c.deleteOpen, false);
  assert.deepEqual(calls.toasts, [['success', 'PROGRAM_DELETED']]);
  assert.equal(calls.libraryChanged, 1);
  assert.equal(calls.back, 1);
  // Les changements non enregistrés ne bloquent plus la sortie : le programme n'existe plus.
  assert.equal(c.hasUnsavedChanges(), false);
});

test('bibliothèque : un refus garde la fenêtre ouverte et l\'éditeur', () => {
  const { c, calls } = editor({ server: { status: 500 } });
  c.askDeleteProgram();
  c.confirmDeleteProgram();
  assert.equal(c.deleteOpen, true);
  assert.equal(c.deleting, false);
  assert.equal(calls.back, 0);
});

test('client : « Retirer ce programme » avec ce que le client a fait (2 séances) et où il en est', () => {
  const { c } = editor({ client: true });
  c.askDeleteProgram();
  assert.equal(c.deleteOpen ?? false, false);
  assert.equal(c.removeTarget.id, 'p1');
  assert.equal(c.removeTarget.doneDays, 2);
  assert.equal(c.removeTarget.status, 'CURRENT');
  c.startDate = '2030-02-01';
  c.askDeleteProgram();
  assert.equal(c.removeTarget.status, 'UPCOMING');
  c.startDate = '2029-11-01'; c.endDate = '2029-12-01';
  c.askDeleteProgram();
  assert.equal(c.removeTarget.status, 'FINISHED');
});

test('client : retiré → la fiche du client ; déjà suivi entre-temps → il reste, le message le dit', () => {
  const ok = editor({ client: true });
  ok.c.askDeleteProgram();
  ok.c.confirmRemoveProgram();
  assert.deepEqual(ok.calls.toasts, [['success', 'CLIENT_PROGRAMS.REMOVED']]);
  assert.equal(ok.calls.scheduleChanged, 1);
  assert.equal(ok.calls.back, 1);

  const kept = editor({ client: true, server: { status: 409, error: { code: 'PROGRAM_HAS_ACTIVITY' } } });
  kept.c.askDeleteProgram();
  kept.c.confirmRemoveProgram();
  assert.equal(kept.c.removeTarget, null);
  assert.deepEqual(kept.calls.toasts, [['warning', 'CLIENT_PROGRAMS.REMOVE_HAS_ACTIVITY']]);
  assert.equal(kept.calls.back, 0);
});

test('client : « Arrêter aujourd\'hui » fait → retour à la fiche du client', () => {
  const { c, calls } = editor({ client: true });
  c.askDeleteProgram();
  c.onClientProgramStopped();
  assert.equal(c.removeTarget, null);
  assert.equal(calls.back, 1);
  assert.equal(c.hasUnsavedChanges(), false);
});

test('la page : le bouton est dans le pied de « Modifier », avec les deux fenêtres ; les 3 langues ont le texte', () => {
  const html = read('src/app/components/program-library/create-workout/create-workout.component.html');
  const foot = html.slice(html.indexOf('np-modal__foot np-planedit__foot'));
  assert.match(foot.slice(0, 600), /np-planedit__delete" \*ngIf="canDeleteHere" \(click\)="askDeleteProgram\(\)"/);
  assert.match(html, /<app-delete-dialog[\s\S]*?\(confirmed\)="confirmDeleteProgram\(\)"/);
  assert.match(html, /<app-remove-program-confirm[\s\S]*?\(stopped\)="onClientProgramStopped\(\)"/);
  for (const lang of ['fr', 'en', 'ar']) {
    const text = JSON.parse(read(`src/assets/i18n/${lang}.json`));
    assert.ok(text.DELETE_THIS_PROGRAM, lang);
  }
  assert.equal(JSON.parse(read('src/assets/i18n/fr.json')).DELETE_THIS_PROGRAM, 'Supprimer ce programme');
  const confirm = read('src/app/shared/components/remove-program-confirm/remove-program-confirm.component.ts');
  assert.match(confirm, /this\.stopped\.emit\(\);\s*this\.cancelled\.emit\(\);/);
});
