// Activité des coachs (2026-12-28): « il y a 3 h », the time spent, the shade of a day, and when a request of the site
// is a background one (not a visit).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function load(file, context) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText, { exports, Math, Date, Number, ...context });
  return exports;
}

// Objects made in the other context have another prototype: compared as plain data.
const plain = (fn) => (...args) => JSON.parse(JSON.stringify(fn(...args)));
const loaded = load('src/app/service/admin-activity-rules.ts');
const rules = { seenAgo: plain(loaded.seenAgo), duration: plain(loaded.duration), dayLevel: loaded.dayLevel };
const now = Date.parse('2026-12-28T12:00:00Z');
const ago = (minutes) => new Date(now - minutes * 60000).toISOString();

test('a last visit says how long ago, in words', () => {
  assert.deepEqual(rules.seenAgo(null, now), { key: 'ADMIN_ACTIVITY.NEVER' });
  assert.deepEqual(rules.seenAgo(ago(2), now), { key: 'ADMIN_ACTIVITY.NOW' });
  assert.deepEqual(rules.seenAgo(ago(42), now), { key: 'ADMIN_ACTIVITY.MINUTES', params: { n: 42 } });
  assert.deepEqual(rules.seenAgo(ago(3 * 60 + 5), now), { key: 'ADMIN_ACTIVITY.HOURS', params: { n: 3 } });
  assert.deepEqual(rules.seenAgo(ago(30 * 60), now), { key: 'ADMIN_ACTIVITY.YESTERDAY' });
  assert.deepEqual(rules.seenAgo(ago(5 * 24 * 60), now), { key: 'ADMIN_ACTIVITY.DAYS', params: { n: 5 } });
  // A clock a little ahead never shows a negative time.
  assert.deepEqual(rules.seenAgo(new Date(now + 60000).toISOString(), now), { key: 'ADMIN_ACTIVITY.NOW' });
});

test('time spent in minutes, or hours and minutes', () => {
  assert.deepEqual(rules.duration(0), { key: 'ADMIN_ACTIVITY.DURATION_M', params: { m: 0 } });
  assert.deepEqual(rules.duration(45), { key: 'ADMIN_ACTIVITY.DURATION_M', params: { m: 45 } });
  assert.deepEqual(rules.duration(80), { key: 'ADMIN_ACTIVITY.DURATION_HM', params: { h: 1, m: 20 } });
});

test('the more visits, the darker the day', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 6, 7, 20].map((n) => rules.dayLevel(n)), [0, 1, 2, 2, 3, 3, 4, 4]);
});

test('a request is a background one when the tab is hidden or nobody touched the page for 5 minutes', () => {
  const listeners = {};
  const document = { visibilityState: 'visible', addEventListener: (type, fn) => { listeners['doc:' + type] = fn; } };
  const window = { addEventListener: (type, fn) => { listeners[type] = fn; } };
  const presence = load('src/app/service/presence-activity.ts', { window, document });
  const start = Date.now();
  presence.markInteraction(start);

  assert.equal(presence.isBackgroundMoment(start + 60000), false);
  assert.equal(presence.isBackgroundMoment(start + presence.IDLE_MS + 1), true);

  listeners.pointerdown();
  assert.equal(presence.isBackgroundMoment(Date.now() + 1000), false);

  document.visibilityState = 'hidden';
  assert.equal(presence.isBackgroundMoment(Date.now()), true);
  assert.equal(presence.BACKGROUND_HEADER, 'X-Yo-Background');
});

test('every text of the activity screens exists in the three languages', () => {
  const used = new Set();
  for (const file of ['src/app/components/admin/coaches/coach-activity.component.html',
    'src/app/components/admin/coaches/admin-coaches.component.html',
    'src/app/components/admin/dashboard/admin-dashboard.component.html',
    'src/app/components/admin/coaches/coach-activity.component.ts',
    'src/app/service/admin-activity-rules.ts']) {
    for (const [, key] of fs.readFileSync(file, 'utf8').matchAll(/'ADMIN_ACTIVITY\.([A-Z0-9_]+)'/g)) used.add(key);
  }
  for (const step of ['PROFILE', 'WORKOUT_PROGRAM', 'NUTRITION_PLAN', 'INVITE', 'JOINED', 'ASSIGN', 'CHECKIN']) used.add('STEP.' + step);
  for (const channel of ['WEB', 'APP']) used.add(channel);
  for (const lang of ['fr', 'en', 'ar']) {
    const block = JSON.parse(fs.readFileSync(`src/assets/i18n/${lang}.json`, 'utf8')).ADMIN_ACTIVITY;
    for (const key of used) {
      const value = key.split('.').reduce((o, k) => o && o[k], block);
      assert.equal(typeof value, 'string', `${lang}: ADMIN_ACTIVITY.${key}`);
    }
  }
});
