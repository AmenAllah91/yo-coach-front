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

test('trial banner: the « × » hides an information banner until the end of the day, never a warning', () => {
  const b = load('src/app/components/subscription-banner/banner-hide.ts');
  const evening = new Date(2026, 11, 9, 23, 59);
  const nextMorning = new Date(2026, 11, 10, 0, 1);
  assert.equal(b.localDay(evening), '2026-12-09');
  assert.equal(b.bannerHiddenToday('2026-12-09', evening), true);
  assert.equal(b.bannerHiddenToday('2026-12-09', nextMorning), false, 'back the next day');
  assert.equal(b.bannerHiddenToday(null, evening), false);
  assert.equal(b.bannerCanBeHidden({ tone: 'info' }), true, 'trial days left');
  assert.equal(b.bannerCanBeHidden({ tone: 'warning' }), false, 'late payment stays');
  assert.equal(b.bannerCanBeHidden({ tone: 'danger' }), false, 'blocked account stays');
  assert.equal(b.bannerCanBeHidden(null), false);
});

test('trial: the « Parrainez un coach » card is hidden while the trial runs', () => {
  const sidebar = read('src/app/template/layout/sidebar/sidebar.component.ts');
  const getter = sidebar.slice(sidebar.indexOf('get showReferralCard()'), sidebar.indexOf('get showReferralCard()') + 300);
  assert.match(getter, /this\.trialDaysLeft === null/);
});

test('conversations: the « ⋮ » of a conversation opens a menu with « Ouvrir la fiche client », never a dead button', () => {
  const html = read('src/app/components/chat/chat/chat.component.html');
  assert.doesNotMatch(html, /class="chat-item__more"[^>]*\(click\)="\$event\.stopPropagation\(\)"/, 'no button that only stops the click');
  assert.match(html, /\(click\)="toggleConversationMenu\(conv\)"/);
  assert.match(html, /\(click\)="openClientFile\(clientId\)"/);
  const component = read('src/app/components/chat/chat/chat.component.ts');
  const getter = component.slice(component.indexOf('clientFileIdOf(conv: Conversation)'), component.indexOf('toggleConversationMenu('));
  assert.match(getter, /conv\.isGroup/, 'no client file for a group');
  for (const lang of ['fr', 'en', 'ar']) {
    const texts = JSON.parse(read(`src/assets/i18n/${lang}.json`));
    assert.ok(texts.CHAT_OPEN_CLIENT_FILE && texts.CHAT_CONVERSATION_ACTIONS, lang);
  }
  assert.equal(JSON.parse(read('src/assets/i18n/fr.json')).CHAT_OPEN_CLIENT_FILE, 'Ouvrir la fiche client');
});
