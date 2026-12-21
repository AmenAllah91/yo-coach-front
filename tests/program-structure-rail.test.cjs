// « Structure du programme » : glisser un jour quand des semaines sont repliées (avant : un autre jour bougeait).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

class EventEmitter {
  constructor() { this.sent = []; }
  emit(value) { this.sent.push(value); }
}

/** The component without Angular: decorators do nothing, `inject` gives nothing. */
function loadRail() {
  const exports = {};
  const angular = new Proxy({ EventEmitter, inject: () => null }, {
    get: (target, name) => (name in target ? target[name] : () => () => undefined),
  });
  const source = fs.readFileSync(path.join(__dirname, '..', 'src/app/shared/program-structure-rail/program-structure-rail.component.ts'), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, experimentalDecorators: true },
  }).outputText, { exports, console, require: () => angular });
  return exports.ProgramStructureRailComponent;
}

const Rail = loadRail();
const days = Array.from({ length: 21 }, (_, i) => ({ n: i + 1 }));
const week = (number, collapsed) => ({
  key: number,
  collapsed,
  days: days.slice((number - 1) * 7, number * 7).map((day) => ({ day, id: day.n })),
});

function railWith(weeks) {
  const rail = new Rail();
  rail.days = days;
  rail.weeks = weeks;
  return rail;
}

test('week 2 folded: a day of week 3 moved inside week 3 keeps its own place in the program', () => {
  const rail = railWith([week(1, false), week(2, true), week(3, false)]);
  // Shown: days 1-7 then 15-21. Day 17 (shown 9th) dropped on day 15 (shown 7th).
  rail.onDrop({ previousIndex: 9, currentIndex: 7 });
  assert.equal(rail.dayDrop.sent.length, 1);
  assert.equal(rail.dayDrop.sent[0].previousIndex, 16);
  assert.equal(rail.dayDrop.sent[0].currentIndex, 14);
});

test('every week open: the places are the same as before', () => {
  const rail = railWith([week(1, false), week(2, false), week(3, false)]);
  rail.onDrop({ previousIndex: 3, currentIndex: 10 });
  assert.equal(rail.dayDrop.sent[0].previousIndex, 3);
  assert.equal(rail.dayDrop.sent[0].currentIndex, 10);
});

test('a day of week 3 dropped on the last day of week 1 lands there', () => {
  const rail = railWith([week(1, false), week(2, true), week(3, false)]);
  rail.onDrop({ previousIndex: 8, currentIndex: 6 });
  assert.equal(rail.dayDrop.sent[0].previousIndex, 15);
  assert.equal(rail.dayDrop.sent[0].currentIndex, 6);
});

test('an unknown place sends nothing', () => {
  const rail = railWith([week(1, false)]);
  rail.onDrop({ previousIndex: 0, currentIndex: 12 });
  assert.equal(rail.dayDrop.sent.length, 0);
});
