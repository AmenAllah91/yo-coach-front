// Client file and guide (2026-12-09): « Compléter votre profil » opens Réglages › Ma présentation, the menu says
// « Calendrier client », the program tracking explains its statuses.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const read = (file) => fs.readFileSync(file, 'utf8');
const texts = (lang) => JSON.parse(read(`src/assets/i18n/${lang}.json`));

test('the guide step « Compléter votre profil » opens Réglages › Ma présentation', () => {
  const guide = read('src/app/components/coach-dashboard/first-steps/first-steps.component.ts');
  assert.ok(guide.includes("case 'PROFILE': void this.router.navigate(['/configuration'], { queryParams: { tab: 'publicProfile' } });"));
  const settings = read('src/app/components/configuration-coachng/configuration-coachng.component.ts');
  assert.ok(settings.includes("requestedSettingsTab(query.get('tab')"), 'the settings page opens the tab of the address');
  assert.ok(/type SettingsTab = [^;]*'publicProfile'/.test(settings), '« Ma présentation » is a tab the address can name');
});

test('the menu names the calendar of one client', () => {
  const menu = read('src/app/template/layout/sidebar/sidebar-items/side-bar-items.ts');
  assert.ok(menu.includes("path: '/calendar',\n    title: 'CALENDAR_CLIENT_MENU',"));
  assert.equal(texts('fr').CALENDAR_CLIENT_MENU, 'Calendrier client');
});

test('every status of the program tracking has its meaning, in the three languages', () => {
  const html = read('src/app/components/clients/profil-client/profil-client.component.html');
  const used = [...new Set([...html.matchAll(/'((?:WORKOUT|NUTRITION)_LEGEND_[A-Z_]+)'/g)].map((match) => match[1]))];
  assert.equal(used.length, 10);
  assert.equal((html.match(/ngTemplateOutlet="workoutLegend"/g) || []).length, 2, 'under the table and in « Toute l’activité »');
  assert.equal((html.match(/ngTemplateOutlet="nutritionLegend"/g) || []).length, 2);
  for (const lang of ['fr', 'en', 'ar']) {
    const t = texts(lang);
    for (const key of [...used, 'ACTIVITY_LEGEND_TOGGLE']) assert.ok(t[key], `${lang}: ${key}`);
  }
});
