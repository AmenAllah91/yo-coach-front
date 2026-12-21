// « Remplacer un aliment » (2026-12-07): the new food keeps the old amount when it has the same unit
// (src/app/components/nutrition/food-servings/food-swap.ts).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.join(__dirname, '..', 'src', 'app');
const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file);
  const sandbox = {};
  cache.set(file, sandbox);
  const source = fs.readFileSync(file, 'utf8');
  const resolve = (name) => {
    if (name.startsWith('@shared/')) return path.join(root, 'shared', name.slice(8) + '.ts');
    if (name.startsWith('.')) return path.join(path.dirname(file), name + '.ts');
    return null;
  };
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText, { exports: sandbox, console, require: (name) => (resolve(name) ? load(resolve(name)) : {}) });
  return sandbox;
}

const { servingLike, swappedLine, sameFood, sameAmount } = load(path.join(root, 'components/nutrition/food-servings/food-swap.ts'));
const plain = (value) => JSON.parse(JSON.stringify(value));

const g100 = (id, energy) => ({ id, size: 100, unit: 'g', energy, protein: 20, carbohydrates: 0, fat: 2 });
const chicken = { id: 'chicken', name: 'Poulet', servings: [g100('c100', 110)], defaultServingId: 'c100' };
const turkey = { id: 'turkey', name: 'Dinde', servings: [g100('t100', 105)], defaultServingId: 't100' };
const egg = { id: 'egg', name: 'Oeuf', servings: [{ id: 'e1', size: 1, unit: 'oeuf', energy: 70 }], defaultServingId: 'e1' };
const legacyRice = { id: 'rice', name: 'Riz', servingSize: 100, energy: 130 };

const line = (food, quantity, serving = food.servings?.[0]) => ({ id: 'l-' + food.id, name: food.name, quantity, unit: serving?.unit ?? 'g', serving, servingId: serving?.id, foodRef: food });

test('same unit: the amount stays (150 g of chicken -> 150 g of turkey)', () => {
  const like = servingLike(turkey, line(chicken, 150));
  assert.equal(like.kept, true);
  assert.equal(like.serving.id, 't100');
  assert.equal(like.portions, 1.5);
});

test('"Grams" of an old catalogue food and "g" are the same unit', () => {
  const like = servingLike(legacyRice, line(chicken, 80));
  assert.equal(like.kept, true);
  assert.equal(like.portions, 0.8);
});

test('another unit: one serving of the new food', () => {
  const like = servingLike(egg, line(chicken, 150));
  assert.equal(like.kept, false);
  assert.equal(like.serving.id, 'e1');
  assert.equal(like.portions, 1);
});

test('everywhere: each line keeps its own amount, or takes the chosen one when the unit differs', () => {
  const chosen = { name: 'Dinde', quantity: 150, unit: 'g', servingId: 't100', serving: turkey.servings[0], foodRef: turkey };
  const other = swappedLine(line(chicken, 220), chosen, 'piece');
  assert.deepEqual(plain(other), plain({ name: 'Dinde', quantity: 220, unit: 'g', servingId: 't100', serving: turkey.servings[0], foodRef: turkey }));
  const eggs = { name: 'Oeuf', quantity: 2, unit: 'oeuf', servingId: 'e1', serving: egg.servings[0], foodRef: egg };
  assert.deepEqual(plain(swappedLine(line(chicken, 220), eggs, 'piece')), plain(eggs));
});

test('same food: same catalogue id, or same name without one', () => {
  assert.equal(sameFood(line(chicken, 1), line(chicken, 2)), true);
  assert.equal(sameFood(line(chicken, 1), line(turkey, 1)), false);
  assert.equal(sameFood({ name: 'Pomme ' }, { name: 'pomme' }), true);
  assert.equal(sameFood({ name: 'Pomme' }, { name: 'Pomme', foodRef: { id: 'x' } }), false);
  assert.equal(sameAmount(line(chicken, 150), { quantity: 150, unit: 'g' }), true);
  assert.equal(sameAmount(line(chicken, 150), { quantity: 1, unit: 'oeuf' }), false);
});
