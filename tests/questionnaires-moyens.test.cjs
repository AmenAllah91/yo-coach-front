// Questionnaires (check-ins), points n° 18 and 19 of the 2026-12-25 audit: the small rules behind the screens.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(file) {
  const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', file), 'utf8');
  const exports = {};
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText, { exports, require: () => ({}), Number, String, Math });
  return exports;
}

const languages = Object.fromEntries(['fr', 'en', 'ar'].map((lang) => [lang,
  JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'assets', 'i18n', `${lang}.json`), 'utf8'))]));
const text = (lang, key) => key.split('.').reduce((node, part) => node?.[part], languages[lang]);

// n° 19: « Archiver » asks first and says how many clients' scheduled sends stop.
const archive = load('components/forms/checkin-archive.ts');

test('archive: the sentence follows the number of clients whose scheduled sends stop', () => {
  assert.equal(archive.archiveImpactKey(null), 'CHECKIN_ARCHIVE.COUNTING');
  assert.equal(archive.archiveImpactKey(0), 'CHECKIN_ARCHIVE.STOPS_NONE');
  assert.equal(archive.archiveImpactKey(1), 'CHECKIN_ARCHIVE.STOPS_ONE');
  assert.equal(archive.archiveImpactKey(3), 'CHECKIN_ARCHIVE.STOPS_MANY');
  assert.equal(archive.archiveImpactKey(-1), 'CHECKIN_ARCHIVE.STOPS_UNKNOWN');
  // « ils reprendront » only when something stops (or may stop)
  assert.equal(archive.archiveMentionsResume(0), false);
  assert.equal(archive.archiveMentionsResume(null), false);
  assert.equal(archive.archiveMentionsResume(2), true);
  assert.equal(archive.archiveMentionsResume(-1), true);
});

test('archive: the count comes from the server (scheduledClients), an odd answer reads as unknown', () => {
  assert.equal(archive.archiveStopsFrom({ clients: 5, scheduledClients: 2, openCheckins: 3 }), 2);
  assert.equal(archive.archiveStopsFrom({ scheduledClients: 0 }), 0);
  assert.equal(archive.archiveStopsFrom({}), -1);
  assert.equal(archive.archiveStopsFrom(null), -1);
});

test('archive: every sentence exists in French, English and Arabic; French says « questionnaire »', () => {
  for (const key of ['TITLE', 'COUNTING', 'STOPS_ONE', 'STOPS_MANY', 'STOPS_NONE', 'STOPS_UNKNOWN', 'RESUME']) {
    for (const lang of ['fr', 'en', 'ar']) assert.ok(text(lang, 'CHECKIN_ARCHIVE.' + key), `${lang} ${key}`);
  }
  for (const key of ['STOPS_ONE', 'STOPS_MANY', 'STOPS_NONE', 'STOPS_UNKNOWN']) {
    assert.match(text('fr', 'CHECKIN_ARCHIVE.' + key), /questionnaire/);
    assert.doesNotMatch(text('fr', 'CHECKIN_ARCHIVE.' + key), /check-in/i);
  }
  assert.match(text('fr', 'CHECKIN_ARCHIVE.STOPS_MANY'), /\{\{count\}\}/);
});

test('archive: the list of questionnaires asks before archiving', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'components', 'forms', 'forms-list',
    'forms-list.component.html'), 'utf8');
  const component = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'components', 'forms', 'forms-list',
    'forms-list.component.ts'), 'utf8');
  assert.match(html, /\(click\)="confirmArchive\(\)"/);
  // « Archiver » in the menus only opens the question; the server is called from the confirmation.
  const archiveForm = component.slice(component.indexOf('  archiveForm(form: Form'), component.indexOf('  closeArchive()'));
  assert.doesNotMatch(archiveForm, /api\.archiveForm/);
});

// n° 18: « Une fois » on a day the questionnaire already reaches the client is refused, and said.
const when = load('components/forms/checkin-when/checkin-when.ts');
const translate = { instant: (key, params) => key + (params?.count !== undefined ? ':' + params.count : '') };

test('send: a refusal for « same day » is told to the coach, not counted as « could not be made »', () => {
  assert.equal(when.whenProblem(translate, { errors: [{ reason: 'SAME_DAY' }] }, 'Julie'), 'CIWHEN.P_DAY_ONE:1');
  assert.equal(when.whenProblem(translate, { errors: [{ reason: 'SAME_DAY' }, { reason: 'SAME_DAY' }] }, ''),
    'CIWHEN.P_DAY:2');
  assert.equal(when.whenProblem(translate, { errors: [{ reason: 'SAME_DAY' }, { reason: 'ERROR' }] }, ''),
    'CIWHEN.P_DAY:1 CIWHEN.P_OTHER:1');
  for (const lang of ['fr', 'en', 'ar']) {
    assert.ok(text(lang, 'CIWHEN.P_DAY_ONE'), lang);
    assert.ok(text(lang, 'CIWHEN.P_DAY'), lang);
  }
  assert.match(text('fr', 'CIWHEN.P_DAY_ONE'), /questionnaire/);
});
