// Small fixes of 2026-12-09 (afternoon): the client's « Changer », « L'assigner ? » after an import, the admin list of
// e-mails that differ between the profile and the login.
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
  }).outputText, { exports, require: () => ({}), Set, Number, String, Array });
  return exports;
}

// « Changer » on the client's day: only for a food the server lists (as in the app, _canSwap)
const swap = load('components/nutrition/food-servings/client-swap-mark.ts');

test('client « Changer »: only the foods the server lists, nothing while unknown', () => {
  const ids = swap.swappableIdsFromServer(['rice', ' pasta ', '', null, 'rice']);
  assert.deepEqual([...ids].sort(), ['pasta', 'rice']);
  assert.equal(swap.clientCanSwapFromIds({ foodRef: { id: 'rice' } }, ids), true);
  assert.equal(swap.clientCanSwapFromIds({ foodRefId: 'pasta' }, ids), true);
  assert.equal(swap.clientCanSwapFromIds({ foodRef: 'rice' }, ids), true);
  assert.equal(swap.clientCanSwapFromIds({ foodRef: { id: 'chicken' } }, ids), false);
  // typed by hand, no catalogue food, list not known yet (or failed)
  assert.equal(swap.clientCanSwapFromIds({ manual: true, foodRef: { id: 'rice' } }, ids), false);
  assert.equal(swap.clientCanSwapFromIds({ name: 'Riz' }, ids), false);
  assert.equal(swap.clientCanSwapFromIds({ foodRef: { id: 'rice' } }, null), false);
  assert.equal(swap.clientCanSwapFromIds(null, ids), false);
  assert.equal(swap.swappableIdsFromServer(null).size, 0);
  assert.equal(swap.swappableIdsFromServer({ rice: true }).size, 0);
});

// « L'assigner à des clients ? » after a nutrition file is imported
test('an imported file is offered to the watcher, even when it starts listening later', () => {
  const channel = load('shared/created-to-assign.ts');
  const seen = [];
  channel.offerToAssign({ type: 'nutrition', item: { id: 'f1', nutritionPlanMode: 'FILE' } });
  const stop = channel.listenToCreated((created) => seen.push(created.item.id));
  assert.deepEqual(seen, ['f1']);
  channel.offerToAssign({ type: 'nutrition', item: { id: 'f2' } });
  assert.deepEqual(seen, ['f1', 'f2']);
  stop();
  // after stop: kept for the next watcher, not given to the old one
  channel.offerToAssign({ type: 'nutrition', item: { id: 'f3' } });
  assert.deepEqual(seen, ['f1', 'f2']);
  const later = [];
  channel.listenToCreated((created) => later.push(created.item.id));
  assert.deepEqual(later, ['f3']);
});

test('nothing to assign: no id, a template, a client\'s own copy', () => {
  const channel = load('shared/created-to-assign.ts');
  const seen = [];
  channel.listenToCreated((created) => seen.push(created.item.id));
  channel.offerToAssign(null);
  channel.offerToAssign({ type: 'nutrition', item: null });
  channel.offerToAssign({ type: 'nutrition', item: {} });
  channel.offerToAssign({ type: 'nutrition', item: { id: 't1', isMealPlanTemplate: true } });
  channel.offerToAssign({ type: 'nutrition', item: { id: 'c1', client: { id: 'x' } } });
  assert.deepEqual(seen, []);
});

// Admin: accounts whose profile address is not their sign-in address
const mismatch = load('components/admin/email-mismatches/email-mismatch.rules.ts');

test('admin e-mails: the name shown, the address each choice gives, the choices offered', () => {
  const account = { userId: 'u1', login: 'sami', firstName: ' Sami ', lastName: 'Ben Ali', profileEmail: 'new@example.com', loginEmail: ' old@example.com ' };
  assert.equal(mismatch.accountName(account), 'Sami Ben Ali');
  assert.equal(mismatch.accountName({ userId: 'u1', login: 'sami' }), 'sami');
  assert.equal(mismatch.accountName({ userId: 'u1' }), 'u1');
  assert.equal(mismatch.repairAddress(account, 'keep-login'), 'old@example.com');
  assert.equal(mismatch.repairAddress(account, 'use-profile'), 'new@example.com');
  assert.equal(mismatch.canRepair(account, 'keep-login'), true);
  // an empty side cannot be copied to the other
  assert.equal(mismatch.canRepair({ ...account, profileEmail: null }, 'use-profile'), false);
  assert.equal(mismatch.canRepair({ ...account, loginEmail: '  ' }, 'keep-login'), false);
  assert.equal(mismatch.canRepair(null, 'keep-login'), false);
});

test('admin e-mails: each refusal of the server has its message', () => {
  assert.equal(mismatch.repairErrorKey({ error: { code: 'EMAIL_IN_USE' } }), 'ADMIN_EMAILS_ERROR_IN_USE');
  assert.equal(mismatch.repairErrorKey({ error: { code: 'EMAIL_INVALID' } }), 'ADMIN_EMAILS_ERROR_INVALID');
  assert.equal(mismatch.repairErrorKey({ error: { code: 'LOGIN_NOT_FOUND' } }), 'ADMIN_EMAILS_ERROR_NO_LOGIN');
  assert.equal(mismatch.repairErrorKey({ error: { code: 'EMAIL_CHANGE_FAILED' } }), 'ADMIN_EMAILS_ERROR_FAILED');
  assert.equal(mismatch.repairErrorKey({ status: 0 }), 'ADMIN_EMAILS_ERROR_FAILED');
  assert.equal(mismatch.repairErrorKey(null), 'ADMIN_EMAILS_ERROR_FAILED');
});

test('admin e-mails: every text exists in the three languages', () => {
  const keys = ['ADMIN_EMAILS', 'ADMIN_EMAILS_KEEP_LOGIN', 'ADMIN_EMAILS_USE_PROFILE', 'ADMIN_EMAILS_KEEP_LOGIN_TEXT',
    'ADMIN_EMAILS_USE_PROFILE_TEXT', 'ADMIN_EMAILS_DONE', 'ADMIN_EMAILS_ERROR_IN_USE', 'ADMIN_EMAILS_ERROR_INVALID',
    'ADMIN_EMAILS_ERROR_NO_LOGIN', 'ADMIN_EMAILS_ERROR_FAILED', 'ADMIN_EMAILS_ROLE_COACH', 'ADMIN_EMAILS_PARTIAL'];
  for (const lang of ['fr', 'en', 'ar']) {
    const texts = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'assets', 'i18n', `${lang}.json`), 'utf8'));
    for (const key of keys) assert.ok(texts[key], `${lang}: ${key}`);
  }
});
