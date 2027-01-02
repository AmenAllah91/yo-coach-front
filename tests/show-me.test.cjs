// « Montre-moi » (2026-12-28): the free guides of the coach website. A guide points at buttons by their `data-guide`
// marker and names them by their label key: when a screen changes, this test says which guide to fix.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

/** A TypeScript file of the site, with the files it imports next to it (the others are types only). */
function load(file) {
  const exports = {};
  const near = (spec) => {
    if (!spec.startsWith('.')) return {};
    const next = path.join(path.dirname(file), spec);
    return load(fs.existsSync(path.join(root, `${next}.ts`)) ? `${next}.ts` : path.join(next, 'index.ts'));
  };
  vm.runInNewContext(ts.transpileModule(read(file), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText, { exports, require: near });
  return exports;
}

// Objects made in the other context have another prototype: compared as plain data.
const plainData = (value) => JSON.parse(JSON.stringify(value));

const { SHOW_ME_GUIDES: guides, SHOW_ME_THEMES: themes } = load('src/app/components/show-me/show-me.guides.ts');
const rules = load('src/app/components/show-me/show-me.rules.ts');
const { ROUTES } = load('src/app/template/layout/sidebar/sidebar-items.ts');
const links = load('src/app/components/yomate/yomate-links.ts');
const pathOf = (url) => rules.pathOf(url);
const LANGS = ['fr', 'en', 'ar'];
const i18n = Object.fromEntries(LANGS.map((lang) => [lang, JSON.parse(read(`src/assets/i18n/${lang}.json`))]));
const textOf = (lang, key) => key.split('.').reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), i18n[lang]);

/** Every text of a guide (title, steps, note, done, Fenko's request). */
function textsOf(guide) {
  return [guide.title, ...guide.steps.map((s) => s.text), guide.note, guide.done, guide.fenko].filter(Boolean);
}

/** The `data-guide` markers of the screens (templates and inline templates), with their file. */
function screenMarkers() {
  const found = new Map();
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(html|ts)$/.test(entry.name) && !entry.name.endsWith('.spec.ts') && !full.includes(`${path.sep}show-me${path.sep}`)) {
        const text = fs.readFileSync(full, 'utf8');
        const add = (name) => found.set(name, [...(found.get(name) ?? []), path.relative(root, full)]);
        for (const m of text.matchAll(/\sdata-guide="([a-z0-9.-]+)"/g)) add(m[1]);
        // [attr.data-guide]="isWorkout ? 'client.assign-workout' : 'client.assign-nutrition'"
        for (const m of text.matchAll(/\[attr\.data-guide\]="([^"]*)"/g)) {
          // the markers in quotes (a marker has a dot); the values compared to (« 'habit' ») are left out
          for (const q of m[1].matchAll(/'([a-z0-9-]+\.[a-z0-9.-]+)'/g)) add(q[1]);
        }
      }
    }
  };
  walk(path.join(root, 'src/app'));
  return found;
}

test('each guide: one id, a theme, its texts in French, English and Arabic', () => {
  assert.equal(guides.length, 46);
  assert.equal(new Set(guides.map((g) => g.id)).size, guides.length, 'one id per guide');
  const themeIds = themes.map((t) => t.id);
  for (const theme of themes) for (const lang of LANGS) assert.ok(theme.title[lang]?.trim(), `${theme.id}: ${lang}`);
  for (const guide of guides) {
    assert.ok(themeIds.includes(guide.theme), `${guide.id}: theme`);
    assert.ok(guide.steps.length >= 1, `${guide.id}: steps`);
    assert.ok(guide.words.trim().length > 20, `${guide.id}: search words`);
    for (const text of textsOf(guide)) {
      for (const lang of LANGS) assert.ok(text[lang]?.trim(), `${guide.id}: a text without ${lang}`);
      // The same buttons named in every language.
      assert.deepEqual(rules.labelKeys(text.fr).sort(), rules.labelKeys(text.en).sort(), `${guide.id}: ${text.fr}`);
      assert.deepEqual(rules.labelKeys(text.fr).sort(), rules.labelKeys(text.ar).sort(), `${guide.id}: ${text.fr}`);
    }
  }
});

test('the words of the site: « vous », « Assigner », « Questionnaire », never ChatGPT or Claude', () => {
  for (const guide of guides) {
    for (const text of textsOf(guide)) {
      assert.doesNotMatch(` ${text.fr} `, /\s(tu|ton|ta|tes|toi)\s/i, `${guide.id}: « vous » — ${text.fr}`);
      assert.doesNotMatch(text.fr, /attribu|affect|check-in/i, `${guide.id}: ${text.fr}`);
      for (const lang of LANGS) assert.doesNotMatch(text[lang], /chatgpt|claude/i, `${guide.id}`);
    }
  }
});

test('each button a guide names has its label in the three languages', () => {
  for (const guide of guides) {
    for (const text of textsOf(guide)) {
      for (const lang of LANGS) {
        for (const key of rules.labelKeys(text[lang])) {
          const label = textOf(lang, key);
          assert.ok(typeof label === 'string' && label.trim(), `${guide.id}: ${key} has no text in ${lang}.json`);
        }
      }
    }
  }
});

test('each button a guide points at is marked on a screen, and each mark is used', () => {
  const markers = screenMarkers();
  const used = new Set(guides.flatMap((g) => g.steps.map((s) => s.target)));
  for (const target of used) assert.ok(markers.has(target), `« ${target} » is on no screen (data-guide)`);
  for (const [name, files] of markers) assert.ok(used.has(name), `« ${name} » (${files.join(', ')}) is used by no guide`);
});

// 2026-12-30: a step that can land on an empty list says what is missing; the empty list carries its mark.
test('each « what is missing » of a step is marked on an empty list, and each such mark is used', () => {
  const marks = new Map();
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(html|ts)$/.test(entry.name) && !entry.name.endsWith('.spec.ts') && !full.includes(`${path.sep}show-me${path.sep}`)) {
        const text = fs.readFileSync(full, 'utf8');
        for (const m of text.matchAll(/\sdata-guide-empty="([a-z0-9. -]+)"/g)) {
          for (const mark of m[1].split(' ').filter(Boolean)) marks.set(mark, path.relative(root, full));
        }
        for (const m of text.matchAll(/\[attr\.data-guide-empty\]="([^"]*)"/g)) {
          for (const q of m[1].matchAll(/'([a-z0-9. -]+)'/g)) {
            for (const mark of q[1].split(' ').filter((t) => /^[a-z0-9-]+\.[a-z0-9.-]+$/.test(t))) marks.set(mark, path.relative(root, full));
          }
        }
      }
    }
  };
  walk(path.join(root, 'src/app'));
  const byId = Object.fromEntries(guides.map((g) => [g.id, g]));
  const withEmpty = guides.flatMap((g) => g.steps.filter((s) => s.empty).map((s) => ({ guide: g, step: s })));
  assert.ok(withEmpty.length >= 12, 'the steps that can land on an empty list');
  for (const { guide, step } of withEmpty) {
    assert.ok(marks.has(step.target), `${guide.id}: no empty list marked « ${step.target} »`);
    for (const lang of LANGS) assert.ok(step.empty.text[lang]?.trim(), `${guide.id}: ${lang}`);
    if (step.empty.guide) {
      assert.ok(byId[step.empty.guide], `${guide.id}: ${step.empty.guide}`);
      assert.notEqual(step.empty.guide, guide.id, `${guide.id}: not itself`);
    }
  }
  const used = new Set(withEmpty.map(({ step }) => step.target));
  for (const [mark, file] of marks) assert.ok(used.has(mark), `« ${mark} » (${file}) is said by no step`);
  // The steps that choose a client: no client yet → the guide to invite one.
  assert.equal(byId['assign-program'].steps.find((s) => s.target === 'clients.row').empty.guide, 'invite-client');
  assert.equal(byId['assign-program'].steps.find((s) => s.target === 'assign.program').empty.guide, 'create-program');
  assert.equal(byId['assign-meal-plan'].steps.find((s) => s.target === 'assign.program').empty.guide, 'create-meal-plan');
});

test('the left menu carries the marks of its pages', () => {
  const html = read('src/app/template/layout/sidebar/sidebar.component.html');
  assert.ok(html.includes(`[attr.data-guide]="'menu:' + item.path"`));
  assert.ok(html.includes(`[attr.data-guide]="'menu:' + subItem.path"`));
  assert.ok(html.includes('[attr.data-guide]="menuGroupGuide(item)"'));
  const ts = read('src/app/template/layout/sidebar/sidebar.component.ts');
  assert.ok(ts.includes('`menu-group:${sub.path}`'));
});

test('each guide starts on a page of the left menu, or says it is not in it', () => {
  for (const guide of guides) {
    const titles = rules.menuTitles(ROUTES, guide.route);
    if (guide.noMenu) {
      // « Paramètres » is in the list, but the coach's menu leaves it out (it is in the menu of the coach's name).
      const hidden = read('src/app/template/layout/sidebar/sidebar.component.ts').includes(`.filter((item) => item.path !== '${guide.route}')`);
      assert.ok(!titles.length || hidden, `${guide.id}: ${guide.route} is in the menu`);
      assert.ok(guide.ownerOnly, `${guide.id}: a page outside the menu is the owner's`);
    } else {
      assert.ok(titles.length, `${guide.id}: ${guide.route} is not in the left menu`);
      for (const key of titles) for (const lang of LANGS) assert.ok(textOf(lang, key), `${key} in ${lang}`);
    }
    if (guide.clientTab) assert.equal(guide.route, '/clients', `${guide.id}: a guide for one client starts on the clients`);
    if (guide.anywhere) assert.ok(guide.ownerOnly && guide.needs, `${guide.id}: a guide from anywhere says what it needs`);
  }
});

// 2026-12-29: a guide goes where its feature goes (the admin's switches, the coach's offer, an assistant's rights).
test('a guide is offered only where it can be done', () => {
  const byId = Object.fromEntries(guides.map((g) => [g.id, g]));
  const here = (change = {}) => ({
    teamSpace: false,
    level: () => 'EDIT',
    switchOn: () => true,
    planLocked: () => false,
    has: () => true,
    inMenu: () => true,
    ...change,
  });
  const open = (id, change) => rules.guideOpen(byId[id], here(change));
  // Everything open: every guide.
  for (const guide of guides) assert.ok(rules.guideOpen(guide, here()), guide.id);
  // The admin turns the referral off: its guide goes; the same for the payments of the clients.
  assert.equal(open('refer-coach', { switchOn: (c) => c !== 'feature.referral' }), false);
  assert.equal(open('client-payments', { switchOn: (c) => c !== 'feature.client_payments' }), false);
  // The offer leaves out the referral, the questionnaires, the tasks, the contact form.
  const locked = (code) => ({ planLocked: (c) => c === code });
  assert.equal(open('refer-coach', locked('feature.referral')), false);
  for (const id of ['create-questionnaire', 'send-questionnaire', 'review-answers']) assert.equal(open(id, locked('feature.checkins')), false, id);
  for (const id of ['client-task', 'client-habit']) assert.equal(open(id, locked('feature.tasks')), false, id);
  assert.equal(open('contact-form', locked('feature.contact_form')), false);
  assert.equal(open('create-program', locked('feature.checkins')), true);
  // The referral program closed, no place for an assistant, Fenko off, a coach invited (no subscription page).
  const without = (need) => ({ has: (n) => n !== need });
  assert.equal(open('refer-coach', without('referral')), false);
  assert.equal(open('add-team-member', without('team-seats')), false);
  assert.equal(open('ask-fenko', without('fenko')), false);
  for (const id of ['choose-plan', 'pay-invoice']) assert.equal(open(id, without('billing')), false, id);
  // A page the menu no longer shows (the switches of the website, the branding, the contact form close them).
  assert.equal(open('coach-website', { inMenu: (r) => r !== '/websites/create' }), false);
  assert.equal(open('branding', { inMenu: (r) => r !== '/theme' }), false);
  // Fenko is on every page: no menu needed.
  assert.equal(open('ask-fenko', { inMenu: () => false }), true);
  // An assistant: never the owner's pages; nutrition « None » or « Read »: no nutrition guide that changes something.
  const team = (levels) => ({ teamSpace: true, level: (m) => levels[m] ?? 'EDIT' });
  for (const id of ['choose-plan', 'pay-invoice', 'refer-coach', 'ask-fenko', 'add-team-member', 'invite-client']) {
    assert.equal(open(id, team({})), false, id);
  }
  for (const id of ['create-meal-plan', 'assign-meal-plan', 'create-meal', 'create-food']) {
    assert.equal(open(id, team({ NUTRITION: 'NONE' })), false, id);
    assert.equal(open(id, team({ NUTRITION: 'READ' })), false, id);
  }
  assert.equal(open('create-program', team({ NUTRITION: 'NONE' })), true);
  assert.equal(open('send-message', team({ CHAT: 'READ' })), false);
  assert.equal(open('client-progress', team({ TRACKING: 'READ' })), true);
  assert.equal(open('client-progress', team({ TRACKING: 'NONE' })), false);
  // Fenko's guide starts where the coach is: no menu step.
  assert.equal(rules.tourSteps(byId['ask-fenko'], { url: '/clients' })[0].target, 'fenko.open');
});

test('the search finds the right guide, in the three languages, without AI', () => {
  const first = (question, lang) => rules.searchGuides(guides, question, lang, 4)[0]?.id;
  const cases = [
    ['comment inviter un client ?', 'fr', 'invite-client'],
    ['ajouter un nouveau client', 'fr', 'invite-client'],
    ['créer un programme', 'fr', 'create-program'],
    ['comment donner un programme à mon client', 'fr', 'assign-program'],
    ['assigner un plan nutrition', 'fr', 'assign-meal-plan'],
    ['faire un régime alimentaire', 'fr', 'create-meal-plan'],
    ['envoyer un message à tous mes clients', 'fr', 'message-all'],
    ['relire les réponses', 'fr', 'review-answers'],
    ['changer mes couleurs et mon logo', 'fr', 'branding'],
    ['mettre ma photo', 'fr', 'profile-photo'],
    ['how do I invite a client', 'en', 'invite-client'],
    ['create a meal plan', 'en', 'create-meal-plan'],
    ['send a check-in', 'en', 'send-questionnaire'],
    ['كيف ادعو عميل', 'ar', 'invite-client'],
    ['إنشاء برنامج تدريبي', 'ar', 'create-program'],
    ['إسناد خطة غذائية', 'ar', 'assign-meal-plan'],
    // 2026-12-29
    ['donner une tâche à mon client', 'fr', 'client-task'],
    ['changer mon abonnement', 'fr', 'choose-plan'],
    ['passer à l\'offre pro', 'fr', 'choose-plan'],
    ['payer ma facture', 'fr', 'pay-invoice'],
    ['parrainer un coach', 'fr', 'refer-coach'],
    ['inviter un coach ami', 'fr', 'refer-coach'],
    ['acheter des crédits', 'fr', 'ask-fenko'],
    ['change my plan', 'en', 'choose-plan'],
    ['pay my invoice', 'en', 'pay-invoice'],
    ['refer a coach', 'en', 'refer-coach'],
    ['ask fenko', 'en', 'ask-fenko'],
    ['دفع الفاتورة', 'ar', 'pay-invoice'],
    ['تغيير الباقة', 'ar', 'choose-plan'],
    ['ajouter une habitude boire de l\'eau', 'fr', 'client-habit'],
    ['voir les mensurations et le poids de mon client', 'fr', 'client-progress'],
    ['message de bienvenue automatique', 'fr', 'auto-messages'],
    ['planifier une séance dans le calendrier', 'fr', 'plan-session'],
    ['créer un repas', 'fr', 'create-meal'],
    ['créer un aliment', 'fr', 'create-food'],
    ['créer mon site', 'fr', 'coach-website'],
    ['ajouter un assistant', 'fr', 'add-team-member'],
    ['recevoir les paiements avec stripe', 'fr', 'client-payments'],
    ['mes horaires de travail', 'fr', 'working-hours'],
    ['add a habit', 'en', 'client-habit'],
    ['publish my website', 'en', 'coach-website'],
    ['plan a workout in the calendar', 'en', 'plan-session'],
    ['إضافة مساعد إلى فريقي', 'ar', 'add-team-member'],
    ['ساعات عملي', 'ar', 'working-hours'],
    // 2027-01-01
    ['partager mon lien d\'inscription', 'fr', 'share-join-link'],
    ['afficher mon qr code pour la salle', 'fr', 'share-join-link'],
    ['accepter une demande d\'inscription', 'fr', 'accept-join-request'],
    ['share my sign-up link', 'en', 'share-join-link'],
    ['accept a join request', 'en', 'accept-join-request'],
    ['قبول طلب تسجيل', 'ar', 'accept-join-request'],
  ];
  for (const [question, lang, id] of cases) assert.equal(first(question, lang), id, `${lang}: ${question}`);
  // Nothing for a question that is not a task, nor for « comment ».
  assert.deepEqual(plainData(rules.searchGuides(guides, 'comment', 'fr')), []);
  assert.deepEqual(plainData(rules.searchGuides(guides, 'quelle météo demain', 'fr')), []);
});

test('the steps: through the menu from elsewhere, straight on the page, the client\'s page for one client', () => {
  const guide = (id) => guides.find((g) => g.id === id);
  const program = plainData(rules.tourSteps(guide('create-program'), { url: '/coach-dashboard' }));
  assert.equal(program[0].menu, true);
  assert.equal(program[0].target, 'menu:/workout/program-library');
  assert.equal(program[0].waitFor, '/workout/program-library');
  assert.equal(program.length, guide('create-program').steps.length + 1);
  // Already on the page (its query does not matter).
  assert.equal(rules.tourSteps(guide('create-program'), { url: '/workout/program-library?tab=mine' })[0].menu, undefined);
  // Not in the menu: the page opens directly.
  assert.equal(rules.tourSteps(guide('profile-photo'), { url: '/coach-dashboard' })[0].target, 'profile.photo');
  // For one client: no menu, no choosing the client nor the tab.
  const assign = plainData(rules.tourSteps(guide('assign-program'), { url: '/chat', clientId: '42' }));
  assert.equal(assign[0].target, 'client.assign-workout');
  assert.ok(!assign.some((s) => s.pickClient || s.menu));
  // A guide that is not about one client ignores the client.
  assert.equal(rules.tourSteps(guide('create-exercise'), { url: '/chat', clientId: '42' })[0].menu, true);
});

// 2026-12-30 « Sur cette page »: the guides of the page the coach is on, first in the list, numbered like the dots.
test('the guides of the page: those that start here, then those that help here; on a client\'s page, the client\'s', () => {
  const ids = (url) => plainData(rules.guidesOfPage(guides, url).map((g) => g.id));
  assert.deepEqual(ids('/forms'), [
    'create-questionnaire', 'assign-questionnaire', 'edit-questionnaire', 'archive-questionnaire', 'send-questionnaire', 'review-answers',
  ]);
  assert.deepEqual(ids('/forms/manage-checkins?x=1'), ['review-answers', 'send-questionnaire']);
  assert.deepEqual(ids('/workout/program-library'), ['create-program', 'duplicate-program', 'import-program-file', 'assign-program']);
  assert.deepEqual(ids('/nutrition/plans'), ['create-meal-plan', 'assign-meal-plan']);
  assert.deepEqual(ids('/nutrition/food-replacement-groups'), ['create-replacement']);
  assert.deepEqual(ids('/websites/leads'), ['invite-lead']);
  assert.deepEqual(ids('/payments'), ['client-payments', 'create-offer']);
  assert.ok(ids('/coach-dashboard').includes('invite-client'));
  // « Paramètres »: the guides of the open tab, all of them without a tab.
  assert.deepEqual(ids('/configuration?tab=plan'), ['choose-plan', 'pay-invoice']);
  assert.ok(ids('/configuration').length >= 5);
  // A client's page: the guides for one client, the open tab's first; none needs to choose the client.
  const client = ids('/clients/profil-client/42?tab=checkins');
  assert.equal(client[0], 'send-questionnaire');
  assert.ok(client.includes('assign-program') && client.includes('client-task') && !client.includes('invite-client'));
  assert.equal(rules.clientOfPage('/clients/profil-client/a%2Fb?tab=x'), 'a/b');
  assert.equal(rules.clientOfPage('/clients'), null);
  assert.equal(rules.tabOfPage('/configuration?x=1&tab=plan#top'), 'plan');
  for (const url of ['/forms', '/clients/profil-client/42']) {
    for (const guide of rules.guidesOfPage(guides, url)) {
      const steps = plainData(rules.tourSteps(guide, { url, clientId: rules.clientOfPage(url) }));
      if (pathOf(guide.route) === pathOf(url) || rules.clientOfPage(url)) assert.ok(!steps.some((s) => s.menu || s.pickClient), `${guide.id} on ${url}`);
    }
  }
  // Each page named in `pages` is a page of the left menu.
  for (const guide of guides) for (const page of guide.pages ?? []) assert.ok(rules.menuTitles(ROUTES, page).length, `${guide.id}: ${page}`);
});

test('a step waits for its page', () => {
  assert.equal(rules.reached('/workout/create-workout?returnUrl=%2F', '/workout/create-workout'), true);
  assert.equal(rules.reached('/workout/create-workout-x', '/workout/create-workout'), false);
  assert.equal(rules.reached('/clients/profil-client/42?tab=workouts', '/clients/profil-client/'), true);
  assert.equal(rules.reached('/clients', '/clients/profil-client/'), false);
  assert.equal(rules.reached('/clients', undefined), false);
});

test('the buttons are named in bold, as the screen shows them', () => {
  const labels = { ADD_CLIENT: 'Inviter un client', 'ASSIGN_FLOW.ASSIGN': 'Assigner' };
  assert.equal(rules.fillLabels('Cliquez sur {ADD_CLIENT}.', (k) => labels[k]), 'Cliquez sur **Inviter un client**.');
  assert.equal(rules.fillLabels('{ASSIGN_FLOW.ASSIGN}', (k) => labels[k]), '**Assigner**');
  assert.equal(rules.fillLabels('{UNKNOWN}', () => ''), '**UNKNOWN**');
  assert.equal(rules.showMeLang('ar-TN'), 'ar');
  assert.equal(rules.showMeLang('de'), 'en');
});

test('Fenko\'s « Montre-moi » buttons: the guides of the site only', () => {
  assert.deepEqual(plainData(links.FENKO_GUIDES).sort(), plainData(guides.map((g) => g.id)).sort(), 'the list of yomate-links.ts');
  const line = plainData(links.fenkoLine('Voici comment : [Montre-moi](yocoach:guide/invite-client) ou [ici](yocoach:clients).'));
  assert.deepEqual(line[1], { text: 'Montre-moi', guide: { id: 'invite-client' } });
  assert.deepEqual(line[3], { text: 'ici', link: { path: ['/clients'] } });
  assert.deepEqual(plainData(links.fenkoGuide('yocoach:guide/assign-program/abc-42')), { id: 'assign-program', clientId: 'abc-42' });
  assert.equal(links.fenkoGuide('yocoach:guide/delete-everything'), null);
  assert.equal(links.fenkoGuide('yocoach:guide/assign-program/a/b'), null);
  assert.equal(links.fenkoGuide('yocoach:guide/assign-program/<x>'), null);
  // An unknown guide stays plain text.
  assert.deepEqual(plainData(links.fenkoLine('[Montre-moi](yocoach:guide/nope)')), [{ text: 'Montre-moi' }]);
});

test('the texts of the guides window and bubble, in the three languages', () => {
  const files = [
    'src/app/components/show-me/show-me-panel.component.html',
    'src/app/components/show-me/show-me-tour.component.html',
    'src/app/components/show-me/show-me-spots.component.ts',
    'src/app/components/show-me/show-me.service.ts',
    'src/app/components/yomate/yomate-chat.component.html',
    'src/app/components/coach-dashboard/first-steps/first-steps.component.html',
    'src/app/template/layout/header/header.component.html',
  ];
  const keys = new Set(files.flatMap((f) => [...read(f).matchAll(/'(SHOW_ME\.[A-Z_]+)'/g)].map((m) => m[1])));
  assert.ok(keys.size >= 25);
  for (const key of keys) for (const lang of LANGS) assert.ok(textOf(lang, key), `${key} in ${lang}.json`);
  for (const lang of LANGS) {
    assert.ok(textOf(lang, 'SHOW_ME.MENU_TWO').includes('**{{group}}**') && textOf(lang, 'SHOW_ME.MENU_TWO').includes('**{{page}}**'));
    assert.ok(textOf(lang, 'SHOW_ME.MENU_ONE').includes('**{{page}}**'));
    assert.doesNotMatch(JSON.stringify(textOf(lang, 'SHOW_ME')), /chatgpt|claude/i);
  }
});

test('the guides are mounted for coaches, and reached from « ? », Fenko and Premiers pas', () => {
  const layout = read('src/app/template/layout/app-layout/main-layout/main-layout.component.html');
  assert.match(layout, /@if \(isCoach\) \{\s*<app-show-me-panel><\/app-show-me-panel>\s*<app-show-me-tour><\/app-show-me-tour>/);
  assert.ok(read('src/app/template/layout/header/header.component.html').includes('(click)="openGuides()"'));
  const chat = read('src/app/components/yomate/yomate-chat.component.html');
  assert.ok(chat.includes('(click)="showGuide(part.guide)"'));
  assert.ok(chat.includes('*ngFor="let g of guideHints"'));
  const steps = read('src/app/components/coach-dashboard/first-steps/first-steps.component.ts');
  for (const id of ['profile-photo', 'create-program', 'create-meal-plan', 'invite-client', 'assign-meal-plan', 'assign-program', 'send-questionnaire']) {
    assert.ok(steps.includes(`'${id}'`), id);
    assert.ok(guides.some((g) => g.id === id), id);
  }
});
