// Shared screens of the coach website (2026-12-09): menu icons, support link, trial prompts, dashboard tiles,
// conversations menu, confirmations, coach sign-up and the one « Abonnement » page.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

function load(file, context = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(read(file), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText, { exports, console, require: () => ({}), ...context });
  return exports;
}

test('coach menu: no two entries share an icon (Équipe ≠ Prospects, Check-ins ≠ Plans nutrition)', () => {
  const { items } = load('src/app/template/layout/sidebar/sidebar-items/side-bar-items.ts');
  const icons = [];
  const visit = (entries, inherited) => {
    for (const entry of entries) {
      const roles = entry.roles || inherited;
      if (roles?.includes('ROLE_COACH') && entry.icon) icons.push(`${entry.icon} (${entry.title})`);
      if (entry.submenu?.length) visit(entry.submenu, roles);
    }
  };
  visit(items, null);
  const byIcon = new Map();
  for (const line of icons) {
    const icon = line.split(' ')[0];
    byIcon.set(icon, [...(byIcon.get(icon) || []), line]);
  }
  const shared = [...byIcon.values()].filter((lines) => lines.length > 1);
  assert.deepEqual(shared, []);
});

test('help: the website opens the same support address as the phone app', () => {
  const { SUPPORT_EMAIL, SUPPORT_MAILTO } = load('src/app/shared/support-contact.ts');
  assert.equal(SUPPORT_MAILTO, `mailto:${SUPPORT_EMAIL}`);
  const settings = read('src/app/components/configuration-coachng/configuration-coachng.component.ts');
  assert.ok(settings.includes(`supportEmail: '${SUPPORT_EMAIL}'`), 'Réglages › Compte › Aide shows the same address');
  assert.ok(read('src/app/template/layout/sidebar/sidebar.component.html').includes('[href]="supportMailto"'));
});
