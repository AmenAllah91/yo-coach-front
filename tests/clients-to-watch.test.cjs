// « Clients à surveiller » (2026-12-09): the list opened from the dashboard says why each client is there.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

const rules = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/app/template/clients-to-watch.ts', 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText, { exports: rules, Map, Number, Math });

const keys = (reasons) => Array.from(reasons, (reason) => reason.key + (reason.count != null ? `:${reason.count}` : ''));

test('?watch=1 turns the filter on, anything else leaves it off', () => {
  assert.equal(rules.parseWatch('1'), true);
  assert.equal(rules.parseWatch('true'), true);
  assert.equal(rules.parseWatch(null), false);
  assert.equal(rules.parseWatch('0'), false);
});

test('late check-ins first, then the program, then the activity', () => {
  assert.deepEqual(keys(rules.watchReasons({ clientId: 'a', overdueCheckIns: 2, noProgram: true, inactive: true, inactiveDays: 12 })),
    ['CLIENT_WATCH_CHECKIN_LATE_MANY:2', 'CLIENT_WATCH_NO_PROGRAM', 'CLIENT_WATCH_INACTIVE_DAYS:12']);
  assert.deepEqual(keys(rules.watchReasons({ clientId: 'b', overdueCheckIns: 1 })), ['CLIENT_WATCH_CHECKIN_LATE_ONE']);
  assert.deepEqual(keys(rules.watchReasons({ clientId: 'c', expiredProgram: true })), ['CLIENT_WATCH_PROGRAM_ENDED']);
  assert.deepEqual(keys(rules.watchReasons({ clientId: 'd', inactive: true, inactiveDays: null })), ['CLIENT_WATCH_NEVER_ACTIVE']);
});

test('no reason: not to watch, left out of the list', () => {
  const byId = rules.watchReasonsById([
    { clientId: 'a', noProgram: true },
    { clientId: 'b', overdueCheckIns: 0 },
    { clientId: '', noProgram: true },
  ]);
  assert.deepEqual([...byId.keys()], ['a']);
  const list = rules.onlyWatched([{ id: 'b' }, { id: 'a' }, {}], byId);
  assert.deepEqual(Array.from(list, (client) => client.id), ['a']);
  assert.equal(rules.watchReasonsById(null).size, 0);
});

test('every reason has its text in the three languages', () => {
  const source = fs.readFileSync('src/app/template/clients-to-watch.ts', 'utf8');
  const used = [...source.matchAll(/'(CLIENT_WATCH_[A-Z_]+)'/g)].map((match) => match[1]);
  assert.ok(used.length >= 6);
  for (const lang of ['fr', 'en', 'ar']) {
    const texts = JSON.parse(fs.readFileSync(`src/assets/i18n/${lang}.json`, 'utf8'));
    for (const key of [...used, 'CLIENT_WATCH_TITLE', 'CLIENT_WATCH_RULE', 'CLIENT_WATCH_SHOW_ALL', 'CLIENT_WATCH_NONE']) {
      assert.ok(texts[key], `${lang}: ${key}`);
    }
  }
});

test('the dashboard figure opens the list filtered', () => {
  const html = fs.readFileSync('src/app/components/coach-dashboard/coach-dashboard.component.html', 'utf8');
  assert.ok(html.includes("[queryParams]=\"{ sort: 'activity', watch: 1 }\""));
});
