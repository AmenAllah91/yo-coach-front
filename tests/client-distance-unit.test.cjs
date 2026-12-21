// 2026-12-09: the client's distance unit (km / miles) was chosen at sign-up and could not be changed afterwards. It is
// now in the client's settings, next to the weight and measurement units, saved in the same field as at sign-up.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const template = read('src/app/components/configuration-coachng/configuration-coachng.component.html');

/** The client's « Préférences » section, alone (the coach's has its own units). */
function clientPreferences() {
  const start = template.indexOf(`*ngIf="activeTab === 'preferences' && isClient"`);
  assert.ok(start > 0, 'client preferences section');
  return template.slice(start, template.indexOf('</section>', start));
}

test('the client chooses km or miles next to the other units, in the sign-up field', () => {
  const section = clientPreferences();
  const weight = section.indexOf(`config.defaults.weightUnit = 'kg'`);
  const measures = section.indexOf(`config.defaults.measurementUnit = 'cm'`);
  const km = section.indexOf(`(click)="config.defaults.distanceUnit = 'km'"`);
  const miles = section.indexOf(`(click)="config.defaults.distanceUnit = 'miles'"`);
  assert.ok(weight > 0 && measures > weight && km > measures && miles > km);
  assert.match(section, /'CLIENT_DISTANCE_UNIT' \| translate/);
  // An unknown or missing unit shows as kilometres, like the server reads it.
  assert.match(section, /\[class\.unit-segment__option--active\]="config\.defaults\.distanceUnit !== 'miles'"/);
});

test('the label exists in the three languages', () => {
  for (const lang of ['fr', 'en', 'ar']) {
    const texts = JSON.parse(read(`src/assets/i18n/${lang}.json`));
    assert.equal(typeof texts.CLIENT_DISTANCE_UNIT, 'string', lang);
    assert.ok(texts.CLIENT_DISTANCE_UNIT.length > 0, lang);
  }
});
