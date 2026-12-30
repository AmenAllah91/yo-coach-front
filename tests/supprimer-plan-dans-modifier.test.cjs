// « Supprimer ce plan » / « Retirer ce plan » dans « Modifier » des 3 éditeurs nutrition (2026-12-30), comme les séances :
// bibliothèque = la fenêtre de suppression de la liste ; plan d'un client = « Retirer ce plan » (« Arrêter aujourd'hui »
// s'il l'a suivi) ; jamais en lecture seule ni pour le modèle d'un autre membre de l'équipe.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

function load(file, modules = {}, extra = {}) {
  const exports = {};
  const stand = new Proxy({}, { get: () => () => () => undefined });
  vm.runInNewContext(ts.transpileModule(read(file), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, experimentalDecorators: true, useDefineForClassFields: false },
  }).outputText, {
    exports, console, setTimeout, clearTimeout,
    sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {}, key: () => null, length: 0 },
    require: (name) => modules[name] || stand,
    ...extra,
  });
  return exports;
}

const hasActivity = (e) => e?.status === 409 && e?.error?.code === 'PROGRAM_HAS_ACTIVITY';
const dialogs = load('src/app/shared/components/plan-delete-dialogs/plan-delete-dialogs.component.ts', {
  '@shared/models/program-schedule': { todayIso: () => '2030-01-10', isHasActivityError: hasActivity },
});
const forgotten = [];
const { NutritionCalendar } = load('src/app/components/nutrition/nutrition-calendar.ts', {
  '@shared/components/plan-delete-dialogs/plan-delete-dialogs.component': dialogs,
  '@shared/models/client-day-activity': { mealDayActive: (day) => !!day.done },
  './nutrition-plans/nutrition-plans-cache': { forgetCachedNutritionPlan: (id) => forgotten.push(id) },
});

const answer = (error) => ({ subscribe: (o) => (error ? o.error(error) : o.next()) });

function calendar({ client = false, removable = true, draft = {} } = {}) {
  const cal = Object.create(NutritionCalendar.prototype);
  const calls = { back: 0, gone: 0, forgot: [], sent: [] };
  const editor = {
    planName: 'Sèche 4 semaines',
    planEditOpen: true,
    days: [{ done: true }, { done: true }, {}, {}, {}, {}, {}],
    draft: {
      currentPlanId: 'n1', readOnly: false, loadFailed: false, gone: false, authorId: 'me',
      savedEnd: '2030-01-12', stoppedAt: null,
      markGone() { this.gone = true; calls.gone++; },
      forgetClientCache: (id) => calls.forgot.push(id),
      ...draft,
    },
    clientMode: { active: client, clientId: client ? 'c1' : null, clientName: 'Sami Ben Ali', startDate: '2030-01-06', endDate: '2030-01-12' },
    goBack: () => calls.back++,
  };
  Object.defineProperty(cal, 'editor', { value: editor });
  Object.defineProperty(cal, 'embedded', { value: false, writable: true });
  Object.defineProperty(cal, 'library', { value: { removable: (item) => removable && item.authorId === 'me' } });
  Object.defineProperty(cal, 'nutrition', { value: { deleteNutritionPlan: (id) => { calls.sent.push(id); return answer(); } } });
  return { cal, editor, calls };
}

test('le bouton est là pour un plan enregistré que le coach peut changer', () => {
  assert.equal(calendar().cal.canDeletePlan, true);
  assert.equal(calendar({ client: true }).cal.canDeletePlan, true);
  for (const draft of [{ currentPlanId: null }, { readOnly: true }, { loadFailed: true }, { gone: true }]) {
    assert.equal(calendar({ draft }).cal.canDeletePlan, false, JSON.stringify(draft));
  }
  const { cal } = calendar();
  cal.embedded = true;
  assert.equal(cal.canDeletePlan, false, 'pas dans la fenêtre du jour posée sur la fiche du client');
  // Équipe : le modèle d'un autre ne se supprime pas (la règle de la liste) ; le plan d'un client se retire toujours.
  assert.equal(calendar({ removable: false }).cal.canDeletePlan, false);
  assert.equal(calendar({ client: true, removable: false }).cal.canDeletePlan, true);
});

test('bibliothèque : « Modifier » se ferme et la fenêtre de suppression s\'ouvre ; supprimé = la liste l\'oublie, retour', () => {
  forgotten.length = 0;
  const { cal, editor, calls } = calendar();
  cal.askDeletePlan();
  assert.equal(editor.planEditOpen, false);
  assert.equal(cal.deleteRequest.kind, 'NUTRITION');
  assert.equal(cal.deleteRequest.name, 'Sèche 4 semaines');
  assert.equal(cal.deleteRequest.client, null);
  cal.deleteRequest.send().subscribe({ next() {} });
  assert.deepEqual(calls.sent, ['n1']);
  cal.planGone('deleted');
  assert.equal(cal.deleteRequest, null);
  assert.deepEqual(forgotten, ['n1']);
  assert.equal(calls.gone, 1, 'plus rien ne s\'enregistre, quitter ne demande rien');
  assert.equal(calls.back, 1);
});

test('plan d\'un client : la fenêtre « Retirer » reçoit ses dates et les jours suivis', () => {
  const { cal, calls } = calendar({ client: true });
  cal.askDeletePlan();
  const { client } = cal.deleteRequest;
  assert.equal(client.name, 'Sami Ben Ali');
  assert.equal(client.item.startDate, '2030-01-06');
  assert.equal(client.item.endDate, '2030-01-12');
  assert.equal(client.item.totalDays, 7);
  assert.equal(client.item.doneDays, 2);
  assert.equal(client.item.status, 'CURRENT');
  forgotten.length = 0;
  cal.planGone('stopped');
  assert.deepEqual(forgotten, [], 'arrêté : il existe encore');
  assert.deepEqual(calls.forgot, ['c1'], 'la fiche du client relit ses plans');
  assert.equal(calls.back, 1);
});

test('clientPlanItem : à venir, en cours, terminé', () => {
  const base = { id: 'n1', name: 'x', stoppedAt: null, totalDays: 14, doneDays: 0 };
  const status = (startDate, endDate) => dialogs.clientPlanItem({ ...base, startDate, endDate }, '2030-01-10').status;
  assert.equal(status('2030-01-11', '2030-01-24'), 'UPCOMING');
  assert.equal(status('2030-01-01', '2030-01-14'), 'CURRENT');
  assert.equal(status('2029-12-01', '2029-12-14'), 'FINISHED');
  assert.equal(dialogs.clientPlanItem({ ...base, startDate: '2030-01-01', endDate: null }, '2030-01-10').weeks, 2);
});

function windowOf(request) {
  const w = Object.create(dialogs.PlanDeleteDialogsComponent.prototype);
  const calls = { toasts: [], closed: 0, gone: [], changed: 0 };
  Object.assign(w, {
    request, busy: false,
    closed: { emit: () => calls.closed++ },
    gone: { emit: (how) => calls.gone.push(how) },
  });
  Object.defineProperty(w, 'translate', { value: { instant: (key) => key } });
  Object.defineProperty(w, 'toast', { value: { success: (t) => calls.toasts.push(['success', t]), show: (o) => calls.toasts.push([o.type, o.title]) } });
  Object.defineProperty(w, 'schedule', { value: { changed$: { next: () => calls.changed++ } } });
  return { w, calls };
}

test('fenêtre de suppression : supprimé = message + départ ; refusé = la fenêtre reste ouverte', () => {
  let r = windowOf({ kind: 'NUTRITION', id: 'n1', name: 'x', client: null, send: () => answer() });
  r.w.deleteFromLibrary();
  assert.deepEqual(r.calls.toasts, [['success', 'PROGRAM_DELETED']]);
  assert.deepEqual(r.calls.gone, ['deleted']);
  r = windowOf({ kind: 'NUTRITION', id: 'n1', name: 'x', client: null, send: () => answer({ status: 500 }) });
  r.w.deleteFromLibrary();
  assert.deepEqual(r.calls.gone, []);
  assert.equal(r.calls.closed, 0);
  assert.equal(r.w.busy, false);
});

test('fenêtre « Retirer » : retiré, déjà suivi entre-temps, ou refusé', () => {
  const client = { name: 'Sami', item: {} };
  let r = windowOf({ kind: 'NUTRITION', id: 'n1', name: 'x', client, send: () => answer() });
  r.w.removeFromClient();
  assert.deepEqual(r.calls.toasts, [['success', 'CLIENT_PROGRAMS.REMOVED']]);
  assert.equal(r.calls.changed, 1);
  assert.deepEqual(r.calls.gone, ['removed']);

  r = windowOf({ kind: 'NUTRITION', id: 'n1', name: 'x', client, send: () => answer({ status: 409, error: { code: 'PROGRAM_HAS_ACTIVITY' } }) });
  r.w.removeFromClient();
  assert.deepEqual(r.calls.toasts, [['warning', 'CLIENT_PROGRAMS.REMOVE_HAS_ACTIVITY_NUTRITION']]);
  assert.deepEqual(r.calls.gone, []);
  assert.equal(r.calls.closed, 1, 'l\'éditeur reste, le plan aussi');

  r = windowOf({ kind: 'NUTRITION', id: 'n1', name: 'x', client, send: () => answer({ status: 500 }) });
  r.w.removeFromClient();
  assert.deepEqual(r.calls.toasts, [['error', 'CLIENT_PROGRAMS.REMOVE_FAILED']]);
  assert.equal(r.calls.closed, 0);
});

test('l\'état de l\'éditeur : un plan parti ne s\'enregistre plus et n\'est pas supprimé une 2e fois', () => {
  const src = read('src/app/components/nutrition/nutrition-draft-state.ts');
  assert.match(src, /hasUnsavedChanges\(\): boolean \{\n    return !this\.gone && /);
  assert.match(src, /if \(this\.saving \|\| this\.readOnly \|\| this\.loadFailed \|\| this\.gone\) return;/);
  assert.match(src, /markGone\(\): void \{\n    this\.gone = true;\n    this\.createdId = null;/);
  assert.match(src, /this\.authorId = plan\.authorId \?\? null;/);
});

test('les 3 éditeurs ont le bouton au bas de « Modifier » et la fenêtre ; les textes existent', () => {
  for (const name of ['create-full-plan', 'create-macro-plan', 'create-macro-plan-total-day']) {
    const html = read(`src/app/components/nutrition/${name}/${name}.component.html`);
    const foot = html.slice(html.indexOf('<div class="pe-dialog__foot">'));
    assert.match(foot, /^<div class="pe-dialog__foot">\s*<button type="button" class="pe-dialog__delete" \*ngIf="cal\.canDeletePlan" \(click\)="cal\.askDeletePlan\(\)"/, name);
    assert.match(foot, /'CLIENT_PROGRAMS\.REMOVE_PLAN' : 'DELETE_THIS_PLAN'/, name);
    assert.match(html, /<app-plan-delete-dialogs \[request\]="cal\.deleteRequest" \(closed\)="cal\.deleteRequest = null" \(gone\)="cal\.planGone\(\$event\)">/, name);
    assert.match(read(`src/app/components/nutrition/${name}/${name}.component.ts`), /imports: \[PlanDeleteDialogsComponent, /, name);
  }
  const fr = JSON.parse(read('src/assets/i18n/fr.json'));
  const en = JSON.parse(read('src/assets/i18n/en.json'));
  const ar = JSON.parse(read('src/assets/i18n/ar.json'));
  assert.equal(fr.DELETE_THIS_PLAN, 'Supprimer ce plan');
  assert.equal(en.DELETE_THIS_PLAN, 'Delete this plan');
  assert.ok(ar.DELETE_THIS_PLAN);
  for (const lang of [fr, en, ar]) assert.ok(lang.CLIENT_PROGRAMS.REMOVE_PLAN && lang.DELETE_NUTRITION_PLAN_CONFIRMATION);
});
