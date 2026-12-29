const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(file) {
  const source = fs.readFileSync(path.join(__dirname, '../', file), 'utf8');
  const exports = {};
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText,
    { exports, require: () => ({}) });
  return exports;
}

const { pageRange } = load('src/app/shared/components/pagination/page-range.ts');
// Pages are counted from 0; null is a « … ». Shown to the coach as page + 1.
const shown = (current, total) => pageRange(current, total).map((p) => (p === null ? '…' : String(p + 1))).join(' ');

test('no bar for no page, every number up to 7 pages', () => {
  assert.equal(pageRange(0, 0).length, 0);
  assert.equal(shown(0, 1), '1');
  assert.equal(shown(3, 7), '1 2 3 4 5 6 7');
});

test('many pages: the first, the last, and the pages around the one shown', () => {
  assert.equal(shown(0, 20), '1 2 3 4 … 20');
  assert.equal(shown(5, 20), '1 … 5 6 7 … 20');
  assert.equal(shown(19, 20), '1 … 17 18 19 20');
  assert.equal(shown(2, 8), '1 2 3 4 … 8');
  assert.equal(shown(5, 8), '1 … 5 6 7 8');
});

test('never more than 7 places, and the page shown is always there', () => {
  for (let total = 1; total <= 60; total++) {
    for (let current = 0; current < total; current++) {
      const pages = pageRange(current, total);
      assert.ok(pages.length <= 7, `${current}/${total}`);
      assert.ok(pages.includes(current), `${current}/${total}`);
      assert.equal(pages[0], 0);
      assert.equal(pages[pages.length - 1], total - 1);
    }
  }
});

test('a page out of bounds is brought back inside', () => {
  assert.equal(shown(99, 20), '1 … 17 18 19 20');
  assert.equal(shown(-3, 20), '1 2 3 4 … 20');
});
