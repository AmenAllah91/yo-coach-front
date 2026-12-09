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
