// « Nouveau › Pour un client » on the dashboard (2026-12-09): the client picker before the existing windows.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

const rules = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(
  'src/app/components/coach-dashboard/client-picker/client-picker.rules.ts', 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText, { exports: rules });

const clients = [
  { id: 'a', name: 'Zoé Martin', email: 'zoe@mail.tn', lastActivityAt: '2026-12-01T10:00:00Z' },
  { id: 'b', name: 'Amine Ben Ali', email: 'amine@mail.tn', lastActivityAt: null },
  { id: 'c', name: 'Éloïse Durand', email: 'eloise@mail.tn', lastActivityAt: '2026-12-08T08:00:00Z' },
  { id: 'd', name: 'Karim Trabelsi', email: 'k.t@mail.tn' },
];

// Values made in the test context: compared as plain data.
const plain = (value) => JSON.parse(JSON.stringify(value));
const ids = (list) => Array.from(list, (client) => client.id);

test('recently active clients first, then the others by name', () => {
  assert.deepEqual(ids(rules.orderForPicker(clients)), ['c', 'a', 'b', 'd']);
});

test('search: accents and case ignored, every word, name or email', () => {
  assert.deepEqual(ids(rules.filterForPicker(clients, 'eloise')), ['c']);
  assert.deepEqual(ids(rules.filterForPicker(clients, '  BEN  ali ')), ['b']);
  assert.deepEqual(ids(rules.filterForPicker(clients, 'k.t@')), ['d']);
  assert.deepEqual(ids(rules.filterForPicker(clients, 'xyz')), []);
  assert.deepEqual(ids(rules.filterForPicker(clients, '   ')), ids(clients));
});

test('search: a name starting like the text comes first, else the given order is kept', () => {
  const list = [
    { id: '1', name: 'Salma Karray' },
    { id: '2', name: 'Karim Trabelsi' },
    { id: '3', name: 'Nour Bakar' },
  ];
  assert.deepEqual(ids(rules.filterForPicker(list, 'kar')), ['1', '2', '3']);
  assert.deepEqual(ids(rules.filterForPicker(list, 'ka')), ['1', '2', '3']);
  assert.deepEqual(ids(rules.filterForPicker(list, 'ar')), ['1', '2', '3']);
  assert.deepEqual(ids(rules.filterForPicker([list[2], list[0]], 'ka')), ['1', '3']);
});

test('arrows go round the list', () => {
  assert.equal(rules.moveHighlight(0, 1, 3), 1);
  assert.equal(rules.moveHighlight(2, 1, 3), 0);
  assert.equal(rules.moveHighlight(0, -1, 3), 2);
  assert.equal(rules.moveHighlight(-1, 1, 3), 0);
  assert.equal(rules.moveHighlight(-1, -1, 3), 2);
  assert.equal(rules.moveHighlight(0, 1, 0), -1);
});

test('days since the last activity, by calendar day', () => {
  const now = new Date(2026, 11, 9, 9, 0);
  assert.equal(rules.daysSinceActivity(null, now), null);
  assert.equal(rules.daysSinceActivity(new Date(2026, 11, 9, 7, 0).toISOString(), now), 0);
  assert.equal(rules.daysSinceActivity(new Date(2026, 11, 8, 23, 0).toISOString(), now), 1);
  assert.equal(rules.daysSinceActivity(new Date(2026, 11, 1, 12, 0).toISOString(), now), 8);
});

test('the flow goes on in the profile windows, or in the conversation', () => {
  assert.deepEqual(plain(rules.pickerDestination('checkin', 'c1')),
    { commands: ['/clients/profil-client', 'c1'], queryParams: { tab: 'checkins', openAssign: '1' } });
  assert.deepEqual(plain(rules.pickerDestination('workout', 'c1')),
    { commands: ['/clients/profil-client', 'c1'], queryParams: { tab: 'workouts', openAssign: 'workout' } });
  assert.deepEqual(plain(rules.pickerDestination('nutrition', 'c1')),
    { commands: ['/clients/profil-client', 'c1'], queryParams: { tab: 'nutrition', openAssign: 'nutrition' } });
  assert.deepEqual(plain(rules.pickerDestination('message', 'c1')), { commands: ['/chat'], queryParams: { clientId: 'c1' } });
});
