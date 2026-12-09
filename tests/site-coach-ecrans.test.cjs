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

test('dashboard: requests and prospects tiles only when someone is waiting; padlocks follow the plan', () => {
  const f = load('src/app/components/coach-dashboard/shared/dashboard-features.ts');
  assert.equal(f.alertTileShown('JOIN_REQUESTS', 0), false);
  assert.equal(f.alertTileShown('JOIN_REQUESTS', 2), true);
  assert.equal(f.alertTileShown('NEW_LEADS', 0), false);
  assert.equal(f.alertTileShown('NEW_LEADS', 1), true);
  assert.equal(f.alertTileShown('NO_PROGRAM', 0), true, 'the everyday tiles keep their « 0 »');
  assert.equal(f.alertTileShown('CHECK_INS_TO_REVIEW', 0), true);
  // The padlock codes are the plan's codes used by the menu.
  const service = read('src/app/service/coach-subscription-state.service.ts');
  for (const code of Object.values(f.ALERT_FEATURES)) assert.ok(service.includes(`'${code}'`), code);
});

test('dashboard: the empty « Paiements » widget offers « Configurer les paiements » when nothing is linked', () => {
  const f = load('src/app/components/coach-dashboard/shared/dashboard-features.ts');
  assert.equal(f.paymentsWidgetMode({ stripeConnected: false, paypalConnected: false }, true), 'setup');
  assert.equal(f.paymentsWidgetMode({ stripeConnected: true, paypalConnected: false }, true), 'list', 'linked: « Personne ne doit payer »');
  assert.equal(f.paymentsWidgetMode({ stripeConnected: false, paypalConnected: true }, true), 'list');
  assert.equal(f.paymentsWidgetMode({ stripeConnected: false, paypalConnected: false }, false), 'list', 'payments to show');
  assert.equal(f.paymentsWidgetMode(null, true), 'list', 'account unknown: as before');
  const fr = JSON.parse(read('src/assets/i18n/fr.json'));
  assert.equal(fr.PAY_WIDGET_SETUP, 'Configurer les paiements');
});

test('confirmations: the browser\'s grey window is only left in pages other work is changing (to convert next)', () => {
  // 2026-12-09: 28 browser windows (confirm / alert) before, 13 after. The ones below are in the client file, the
  // « Inviter » window, Réglages and the Paiements page, changed by other work the same day.
  const allowed = new Map(Object.entries({
    'src/app/components/clients/profil-client/profil-client.component.ts': 2,
    'src/app/components/clients/profil-client/client-payments-tab/client-payments-tab.component.ts': 1,
    'src/app/components/clients/profil-client/nutrition-client-tab/nutrition-client-tab.component.ts': 1,
    'src/app/components/clients/profil-client/workouts-client-tab/workouts-client-tab.component.ts': 1,
    'src/app/components/body-measurements/body-measurements.component.ts': 1,
    'src/app/components/clients/add-client-modal/add-client-modal.component.ts': 1,
    'src/app/components/configuration-coachng/configuration-coachng.component.ts': 2,
    'src/app/components/payments/coach-payments/coach-payments.component.ts': 4,
  }));
  const found = new Map();
  const walk = (dir) => {
    for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const file = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(file);
      else if (file.endsWith('.ts') && !file.endsWith('.spec.ts')) {
        const calls = read(file).split('\n').filter((line) =>
          /(window\.(confirm|alert)\(|(^|[^.\w"(])(confirm|alert)\()/.test(line)
          && !/^\s*(protected |private |public |async )*(confirm|alert)\([^)]*\)\s*(:|\{)/.test(line)
          && !/\(click\)=|\(confirm\)=/.test(line));
        if (calls.length) found.set(file, calls.length);
      }
    }
  };
  walk('src/app');
  for (const [file, count] of found) {
    assert.ok(count <= (allowed.get(file) ?? 0), `${file}: ${count} browser window(s), use ConfirmDialogService (or a toast)`);
  }
});

test('confirmations: the converted questions have their texts in the three languages', () => {
  const keys = ['KEEP', 'DECLINE_REQUEST_TITLE', 'CANCEL_INVITATION_TITLE', 'KEEP_MY_REQUEST', 'REMOVE_QUESTION_TITLE',
    'REMOVE_PART_TITLE', 'REMOVE_OPTION_TITLE', 'REPLACE_FILE_TITLE', 'REPLACE_FILE_CONFIRM', 'REMOVE_TEAM_MEMBER_TITLE',
    'SHORTEN_PLAN_TITLE', 'SHORTEN_PLAN_CONFIRM'];
  for (const lang of ['fr', 'en', 'ar']) {
    const texts = JSON.parse(read(`src/assets/i18n/${lang}.json`)).CONFIRM_ACTION;
    for (const key of keys) assert.ok(texts[key], `${lang}: CONFIRM_ACTION.${key}`);
  }
  // The client's request page is outside the main layout: it holds its own question window.
  assert.match(read('src/app/components/clients/join/join-pending.component.html'), /<app-confirm-dialog><\/app-confirm-dialog>/);
});

test('coach sign-up: the seven business questions are optional and nothing claims an automatic save', () => {
  const component = read('src/app/components/coach-onboarding/coach-onboarding.component.ts');
  const business = component.slice(component.indexOf('this.businessForm = this.fb.group('), component.indexOf('this.locationForm ='));
  assert.doesNotMatch(business, /Validators\.required/, 'no business question is required');
  assert.doesNotMatch(component, /managementRequired|goalsRequired/);
  const html = read('src/app/components/coach-onboarding/coach-onboarding.component.html');
  assert.doesNotMatch(html, /COACH_ONBOARDING\.AUTOSAVE/, '« Votre progression est enregistrée automatiquement » was not true');
  assert.doesNotMatch(html, / of 3</, 'the step counter is translated');
  assert.match(html, /skipsBusinessQuestions \? 'COACH_ONBOARDING\.SKIP'/);
  const fr = JSON.parse(read('src/assets/i18n/fr.json')).COACH_ONBOARDING;
  assert.equal(fr.SKIP, 'Passer');
  assert.equal(fr.STEP_OF.replace('{{step}}', '1').replace('{{total}}', '3'), 'Étape 1 sur 3');
  for (const lang of ['en', 'ar']) {
    const texts = JSON.parse(read(`src/assets/i18n/${lang}.json`)).COACH_ONBOARDING;
    for (const key of ['SKIP', 'STEP_OF', 'OPTIONAL', 'BUSINESS_OPTIONAL']) assert.ok(texts[key], `${lang}: ${key}`);
  }
});

test('one « Abonnement » page: old addresses open Réglages › Abonnement with the same query', () => {
  const page = load('src/app/components/my-subscription/subscription-page.ts');
  assert.equal(page.SUBSCRIPTION_PAGE_PATH, '/configuration');
  const plain = (value) => JSON.parse(JSON.stringify(value)); // objects made in the test sandbox
  assert.deepEqual(plain(page.subscriptionPageQuery({ card: 'saved' })), { card: 'saved', tab: 'plan' });
  assert.deepEqual(plain(page.subscriptionPageQuery({ planId: '4' })), { planId: '4', tab: 'plan' });
  assert.deepEqual(plain(page.subscriptionPageQuery(undefined)), { tab: 'plan' });
  assert.equal(page.requestedSettingsTab('plan', ['account', 'plan']), 'plan');
  assert.equal(page.requestedSettingsTab('plan', ['account', 'preferences']), null, 'a client has no subscription tab');
  assert.equal(page.requestedSettingsTab(null, ['plan']), null);
  // The plans listed directly: payment for a first paid plan or a reactivation, change for a paying coach.
  assert.equal(page.plansBlock({ canUpgradeToPaid: true, isReadOnly: false, canChangePlan: false }), 'checkout');
  assert.equal(page.plansBlock({ canUpgradeToPaid: false, isReadOnly: true, canChangePlan: false }), 'checkout');
  assert.equal(page.plansBlock({ canUpgradeToPaid: false, isReadOnly: false, canChangePlan: true }), 'change');
  assert.equal(page.plansBlock({ canUpgradeToPaid: false, isReadOnly: false, canChangePlan: false }), null);

  const routes = read('src/app/app.routes.ts');
  for (const path of ['subscription', 'subscription/change-plan', 'subscription/checkout']) {
    const block = routes.slice(routes.indexOf(`path: '${path}',`), routes.indexOf('}', routes.indexOf(`path: '${path}',`)));
    assert.match(block, /canActivate: \[toSubscriptionPage\]/, `${path} opens the one page`);
    assert.doesNotMatch(block, /loadComponent/, `${path} is no separate page any more`);
  }
  const tab = read('src/app/components/configuration-coachng/plan-billing-tab/plan-billing-tab.component.html');
  assert.match(tab, /<app-subscription-checkout \*ngIf="block === 'checkout'" \[embedded\]="true">/);
  assert.match(tab, /<app-change-plan \*ngIf="block === 'change'" \[embedded\]="true"/);
  assert.match(read('src/app/components/configuration-coachng/configuration-coachng.component.ts'), /requestedSettingsTab\(query\.get\('tab'\)/);
  assert.match(read('src/app/template/layout/sidebar/sidebar.component.html'), /\(click\)="openSubscription\(\)"/);
  for (const lang of ['fr', 'en', 'ar']) {
    const texts = JSON.parse(read(`src/assets/i18n/${lang}.json`));
    assert.ok(texts.MY_SUB_OTHER_PLANS && texts.MY_SUB_MENU, lang);
  }
});
