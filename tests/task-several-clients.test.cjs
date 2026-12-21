// « Assigner à plusieurs clients » for a task or a habit (2026-12-09): one creation per client, then who did not get it.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

const dir = 'src/app/components/clients/profil-client/client-tasks-tab/';
const rules = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(dir + 'task-several-clients.rules.ts', 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText, { exports: rules });
const plain = (value) => JSON.parse(JSON.stringify(value));

const clients = [
  { id: 'me', firstName: 'Zoé', lastName: 'Durand' },
  { id: 'b', firstName: 'marc', lastName: 'Petit' },
  { id: 'a', firstName: 'Julie', lastName: 'Martin', email: 'julie@example.test' },
  { id: 'c', firstName: '', lastName: '', email: 'sans.nom@example.test' },
];

test('the other clients: not the one of the file, A to Z, searched by name or e-mail', () => {
  assert.deepEqual(plain(rules.otherClients(clients, 'me', '').map((c) => c.id)), ['a', 'b', 'c']);
  assert.deepEqual(plain(rules.otherClients(clients, 'me', 'JUL').map((c) => c.id)), ['a']);
  assert.deepEqual(plain(rules.otherClients(clients, 'me', 'sans.nom').map((c) => c.id)), ['c']);
  assert.equal(rules.clientLabel(clients[3]), 'sans.nom@example.test');
});

test('ticking twice unticks, the order is kept', () => {
  let picked = rules.togglePicked([], { id: 'a', name: 'Julie' });
  picked = rules.togglePicked(picked, { id: 'b', name: 'Marc' });
  assert.deepEqual(plain(picked.map((c) => c.id)), ['a', 'b']);
  picked = rules.togglePicked(picked, { id: 'a', name: 'Julie' });
  assert.deepEqual(plain(picked.map((c) => c.id)), ['b']);
});

test('the result says how many got it and who did not', () => {
  const all = rules.sendSummary([{ id: 'a', name: 'Julie', ok: true }, { id: 'b', name: 'Marc', ok: true }]);
  assert.deepEqual(plain(all), { total: 2, done: 2, failed: [], allOk: true });
  const partial = rules.sendSummary([{ id: 'a', name: 'Julie', ok: true }, { id: 'b', name: 'Marc', ok: false }]);
  assert.equal(partial.allOk, false);
  assert.equal(partial.done, 1);
  assert.deepEqual(plain(partial.failed), [{ id: 'b', name: 'Marc' }]);
});

test('a long list of names is cut: the first three, then the count', () => {
  const failed = ['A', 'B', 'C', 'D', 'E'].map((name, i) => ({ id: String(i), name }));
  assert.deepEqual(plain(rules.namesLine(failed)), { names: 'A, B, C', more: 2 });
  assert.deepEqual(plain(rules.namesLine(failed.slice(0, 2))), { names: 'A, B', more: 0 });
});

test('the tab sends one by one, offers to try again, and the texts exist', () => {
  const tab = fs.readFileSync(dir + 'client-tasks-tab.component.ts', 'utf8');
  assert.ok(tab.includes('concatMap((client) => create(client.id)'), 'one after the other');
  assert.equal((tab.match(/this\.alsoForOtherClients\(/g) || []).length, 3, 'tasks (general, photos/metrics) and habits');
  const html = fs.readFileSync(dir + 'client-tasks-tab.component.html', 'utf8');
  assert.equal((html.match(/<app-task-other-clients \*ngIf="!editing"/g) || []).length, 4);
  assert.ok(html.includes('(click)="retryOtherClients()"'));
  const used = [...new Set([...html.matchAll(/'(TASKS_SEVERAL_[A-Z_]+)'/g), ...tab.matchAll(/'(TASKS_SEVERAL_[A-Z_]+)'/g),
    ...fs.readFileSync(dir + 'task-other-clients.component.ts', 'utf8').matchAll(/'(TASKS_SEVERAL_[A-Z_]+)'/g)].map((m) => m[1]))];
  assert.ok(used.length >= 10);
  for (const lang of ['fr', 'en', 'ar']) {
    const t = JSON.parse(fs.readFileSync(`src/assets/i18n/${lang}.json`, 'utf8'));
    for (const key of used) assert.ok(t[key], `${lang}: ${key}`);
  }
});
