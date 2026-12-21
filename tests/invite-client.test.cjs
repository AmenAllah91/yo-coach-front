// « Inviter un client » (2026-12-09): the optional first name, and a click beside the window that never loses the typing.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

const rules = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(
  'src/app/components/clients/add-client-modal/add-client-modal.rules.ts', 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText, { exports: rules });

test('first name: spaces trimmed and squeezed, empty when nothing is typed', () => {
  assert.equal(rules.normalizeFirstName('  Julie   Anne '), 'Julie Anne');
  assert.equal(rules.normalizeFirstName('   '), '');
  assert.equal(rules.normalizeFirstName(null), '');
  assert.equal(rules.normalizeFirstName(undefined), '');
});

test('first name: cut at the same length as the server', () => {
  assert.equal(rules.INVITE_FIRST_NAME_MAX, 60);
  assert.equal(rules.normalizeFirstName('x'.repeat(80)).length, 60);
});

test('a click beside the window closes it only when nothing is typed', () => {
  assert.equal(rules.hasTyping('', ''), false);
  assert.equal(rules.hasTyping('  ', null), false);
  assert.equal(rules.hasTyping('julie@', ''), true);
  assert.equal(rules.hasTyping('', 'Julie'), true);
});

const read = (file) => fs.readFileSync(file, 'utf8');
const texts = (lang) => JSON.parse(read(`src/assets/i18n/${lang}.json`));

test('the window says one client, and names the real tabs', () => {
  const html = read('src/app/components/clients/add-client-modal/add-client-modal.component.html');
  assert.ok(html.includes("'INVITE_ONE_CLIENT_EXPLANATION'"));
  assert.ok(!html.includes("'INVITE_CLIENTS_EXPLANATION'"), 'no more « un ou plusieurs clients »');
  assert.ok(html.includes('(click)="onBackdropClick()"'), 'the backdrop asks before closing');
  for (const lang of ['fr', 'en', 'ar']) {
    const t = texts(lang);
    for (const key of ['INVITE_ONE_CLIENT_EXPLANATION', 'INVITE_FIRST_NAME_LABEL', 'INVITE_FIRST_NAME_PLACEHOLDER',
      'INVITE_EMAIL_LABEL', 'INVITATION_ALREADY_PENDING_SEE_WAITING', 'INVITATION_HELLO_NAME']) {
      assert.ok(t[key], `${lang}: ${key}`);
    }
  }
  const fr = texts('fr');
  assert.ok(!/plusieurs/.test(fr.INVITE_ONE_CLIENT_EXPLANATION));
  assert.ok(fr.INVITATION_ALREADY_PENDING_SEE_WAITING.includes(fr.WAITING_TAB));
  assert.ok(fr.INVITATION_ALREADY_PENDING_SEE_WAITING.includes(fr.WAITING_FILTER_SENT));
  assert.ok(fr.JOIN.STEP_APPROVE.includes(fr.WAITING_FILTER_RECEIVED));
});

test('archive and reactivate: the list and the client file ask with the same window', () => {
  const list = read('src/app/template/clients.component.html');
  const file = read('src/app/components/clients/profil-client/client-file-actions/client-file-actions.component.ts');
  assert.ok(list.includes('<app-client-status-modal'));
  assert.ok(file.includes('<app-client-status-modal'));
  assert.ok(file.includes('<app-delete-client-modal'), 'removal: the same window as the list');
  for (const lang of ['fr', 'en', 'ar']) {
    const t = texts(lang);
    for (const key of ['CLIENT_ARCHIVED_TOAST', 'CLIENT_REACTIVATED_TOAST', 'CLIENT_FILE_MORE_ACTIONS']) assert.ok(t[key], `${lang}: ${key}`);
  }
});
