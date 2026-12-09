// Client list: order (Nom, Dernière activité, Assiduité) and label filter, kept in the address (2026-12-09).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

const rules = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/app/template/client-list-order.ts', 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText, { exports: rules });

const clients = [
  { id: 'a', firstName: 'Zoé', lastName: 'Martin' },
  { id: 'b', firstName: 'amine', lastName: 'Ben Ali' },
  { id: 'c', firstName: 'Éloïse', lastName: 'Durand' },
  { id: 'd', firstName: 'Karim', lastName: 'Trabelsi' },
  { id: 'e', firstName: 'Lina', lastName: 'Saidi' },
];
const stats = {
  a: { lastActivityAt: '2026-12-08T10:00:00Z', rate: 90 },
  b: { lastActivityAt: null, rate: null },
  c: { lastActivityAt: '2026-11-20T10:00:00Z', rate: 40 },
  d: { lastActivityAt: '2026-12-01T10:00:00Z', rate: null },
  // e: columns not read
};
const statsOf = (id) => stats[id];
// Values made in the test context: compared as plain data.
const plain = (value) => JSON.parse(JSON.stringify(value));
const ids = (list) => Array.from(list, (client) => client.id);

test('the address: unknown order is the name, defaults left out', () => {
  assert.equal(rules.parseClientSort('activity'), 'activity');
  assert.equal(rules.parseClientSort('adherence'), 'adherence');
  assert.equal(rules.parseClientSort('recent'), 'name');
  assert.equal(rules.parseClientSort(null), 'name');
  assert.deepEqual({ ...rules.clientListQuery('name', '  ') }, { sort: null, tag: null });
  assert.deepEqual({ ...rules.clientListQuery('activity', ' Perte de poids ') }, { sort: 'activity', tag: 'Perte de poids' });
});

test('only the name order is paged by the server', () => {
  assert.equal(rules.needsWholeList('name', ''), false);
  assert.equal(rules.needsWholeList('name', 'VIP'), true);
  assert.equal(rules.needsWholeList('activity', ''), true);
  assert.equal(rules.needsWholeList('adherence', ''), true);
});

test('name: A to Z, accents and case ignored', () => {
  assert.deepEqual(ids(rules.sortClientList(clients, 'name', statsOf)), ['b', 'c', 'd', 'e', 'a']);
});

test('last activity: never active first, then the oldest, unknown last', () => {
  assert.deepEqual(ids(rules.sortClientList(clients, 'activity', statsOf)), ['b', 'c', 'd', 'a', 'e']);
});

test('adherence: the weakest first, then nothing planned (by name), unknown last', () => {
  assert.deepEqual(ids(rules.sortClientList(clients, 'adherence', statsOf)), ['c', 'a', 'b', 'd', 'e']);
});

test('the list given is not changed', () => {
  const copy = [...clients];
  rules.sortClientList(clients, 'activity', statsOf);
  assert.deepEqual(clients, copy);
});

test('label filter: upper / lower case and spaces ignored', () => {
  assert.equal(rules.hasTag(['Perte de poids', 'VIP'], 'vip'), true);
  assert.equal(rules.hasTag(['Perte de poids'], ' perte de poids '), true);
  assert.equal(rules.hasTag(['VIP'], 'Prise de masse'), false);
  assert.equal(rules.hasTag(undefined, 'VIP'), false);
  assert.equal(rules.hasTag(['VIP'], ''), false);
});

test('pages of a list sorted here', () => {
  const list = Array.from({ length: 23 }, (_, i) => i);
  assert.deepEqual({ ...rules.pageSlice(list, 0, 10), items: rules.pageSlice(list, 0, 10).items.length }, { items: 10, page: 0, totalPages: 3 });
  assert.deepEqual([...rules.pageSlice(list, 2, 10).items], [20, 21, 22]);
  assert.equal(rules.pageSlice(list, 9, 10).page, 2);
  assert.deepEqual({ ...rules.pageSlice([], 3, 10), items: [] }, { items: [], page: 0, totalPages: 0 });
});

test('ids sent by 100', () => {
  const list = Array.from({ length: 250 }, (_, i) => i);
  assert.deepEqual(Array.from(rules.chunk(list, 100), (part) => part.length), [100, 100, 50]);
  assert.deepEqual(plain(rules.chunk([], 100)), []);
});
