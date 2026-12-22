// Client file (2026-12-09): « Assigner un programme » opens the list directly, « + Créer un nouveau … » on top;
// a check-in is no longer a kind of task (one way to send it: the Check-ins tab).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const read = (file) => fs.readFileSync(file, 'utf8');
const dir = 'src/app/components/clients/profil-client/';

test('the client file opens the lists directly, with « + Créer un nouveau … » on top', () => {
  const ts = read(dir + 'profil-client.component.ts');
  const open = ts.slice(ts.indexOf('  openAssignProgramModal('), ts.indexOf('  createFromAssignList('));
  assert.ok(open.includes('this.onExistingFromAssignModal();'));
  assert.ok(!open.includes('this.showAssignSelectModal = true'));
  const checkin = ts.slice(ts.indexOf('  openCheckinModal() {'), ts.indexOf('  onAssignFormFromModal('));
  assert.ok(checkin.includes('this.onExistingFromAssignModal();'));
  const html = read(dir + 'profil-client.component.html');
  for (const key of ['CREATE_NEW_PROGRAM', 'CREATE_NEW_NUTRITION_PROGRAM', 'CREATE_NEW_FORM']) {
    assert.ok(html.includes(`createLabel="${key}"`), key);
  }
  assert.equal((html.match(/\(createClick\)="createFromAssignList\(\)"/g) || []).length, 3);
  const template = read(`${dir}form-selection-modal/form-selection-modal.component.html`);
  assert.ok(template.includes('class="select-create-new" *ngIf="createLabel"'), 'form-selection-modal');
  assert.ok(template.includes("(createLabel ? 'CANCEL' : 'BACK')"), 'form-selection-modal: « Annuler » closes');
  // Programs and nutrition plans (2026-12-22): the one « Assigner » window, the program chosen first in it.
  const assign = read('src/app/components/clients/modal-assign-toclient/modal-assign-toclient.component.html');
  assert.ok(assign.includes('class="am-create" *ngIf="createLabel"'));
  assert.equal((html.match(/\[chooseProgram\]="true"/g) || []).length, 2);
});

test('no « Check-in » kind of task; a link sends the check-in from its own list', () => {
  const ts = read(dir + 'client-tasks-tab/client-tasks-tab.component.ts');
  const types = ts.slice(ts.indexOf('readonly taskTypes'), ts.indexOf('readonly habitCategories'));
  assert.ok(!types.includes("kind: 'form'"));
  assert.ok(types.includes("kind: 'habit'"));
  const html = read(dir + 'client-tasks-tab/client-tasks-tab.component.html');
  assert.ok(html.includes('(click)="sendCheckinFromTasks()"'));
  assert.ok(read(dir + 'profil-client.component.html').includes('(sendCheckin)="openCheckinModal()"'));
  for (const lang of ['fr', 'en', 'ar']) {
    const t = JSON.parse(read(`src/assets/i18n/${lang}.json`));
    assert.ok(t.TASKS_CHECKIN_ELSEWHERE && t.TASKS_SEND_CHECKIN, lang);
  }
});
